import { expect, test } from "vitest";
import { CHAIN, cars } from "../scene/layout.ts";
import { firstOver } from "./bearing.ts";
import { lost, type Visit } from "./plan.ts";
import { CREW, LINES, PLANT, PREPARE, pauses, shiftStart } from "./plant.ts";
import { LOOK, round, secondary, type Errand, type Report } from "./work.ts";
import { world, type Agreed, type Log } from "./world.ts";

const DAYS = 3 * 1440;
/** A shift lead who says yes to everything, looked at every 20 minutes. */
function run(opened: number, minutes: number, reports: Report[] = []) {
  const log: Log = { opened, visits: [], reports: [], done: [] };
  const seen: { now: number; w: ReturnType<typeof world>; log: Log }[] = [];
  for (let now = opened; now <= opened + minutes; now += 20) {
    log.reports = reports.filter((r) => r.at <= now);
    const w = world(log, now);
    for (const r of w.risks) if (!r.visit && r.advice) log.visits.push({ ...(r.advice as Visit), made: now } as Agreed);
    for (const e of w.work.given) if (e.start <= now + 10 && !log.done.some((d) => d.id === e.id)) log.done.push(e);
    seen.push({ now, w: world(log, now), log: structuredClone(log) });
  }
  return seen;
}
const day = run(DAYS + 600, 700, [
  { id: "r1", machine: 10, at: DAYS + 640, stopped: false, urgent: true, sees: ["noise"] },
  { id: "r2", machine: 20, at: DAYS + 700, stopped: true, urgent: true, sees: ["leak"] },
]);

test("nobody is in two places at once", () => {
  for (const { now, w } of day)
    for (const c of CREW) {
      const mine = [
        ...w.booked.filter((v) => v.who === c.id && !v.id.startsWith("down-")).map((v) => [Math.max(now, v.start - PREPARE), v.start + v.minutes, v.id] as const),
        ...w.down.filter((d) => d.who === c.id && d.tripped).map((d) => [now, d.to, d.id] as const),
      ].sort((a, b) => a[0] - b[0]);
      // Somebody pulled to a breakdown is late for what was booked; what is booked never overlaps itself.
      const booked = mine.filter((m) => w.booked.some((v) => v.id === m[2]));
      for (let i = 1; i < booked.length; i++) expect(booked[i]![0], `${now} ${c.id} ${booked[i - 1]![2]} ${booked[i]![2]}`).toBeGreaterThanOrEqual(booked[i - 1]![1] - PREPARE);
    }
});

test("what has happened stays as it was", () => {
  const past = new Map<string, string>();
  for (const { now, w } of day)
    for (const s of w.stops.filter((x) => x.to < now - 1)) {
      const is = `${s.machine} ${s.from} ${s.to} ${s.who}`;
      expect(past.get(s.id) ?? is).toBe(is);
      past.set(s.id, is);
    }
  expect(past.size).toBeGreaterThan(3);
});

test("the same shift and the same decisions give the same plant", () => {
  const { log, now } = day[12]!;
  expect(JSON.stringify(world(log, now).risks.map((r) => r.advice))).toBe(JSON.stringify(world(structuredClone(log), now).risks.map((r) => r.advice)));
});

test("a stopped machine somebody reports is a stop, and gets somebody", () => {
  const w = day.find((x) => x.now === DAYS + 720)!.w;
  const s = w.stops.find((x) => x.id === "see-r2")!;
  expect(s.machine).toBe(20);
  expect(s.to - s.from).toBeGreaterThanOrEqual(LOOK);
  expect(CREW.some((c) => c.id === s.who)).toBe(true);
});

test("waiting cars take the first minutes of a stop, never more than the stop is long", () => {
  for (let line = 0; line < LINES.length; line++)
    for (const long of [3, 20, 90]) {
      const at = DAYS + 680;
      const cost = lost([[at, at + long, line]], pauses(at - 10, at + 1500));
      expect(cost).toBeLessThanOrEqual(long);
      if (long <= LINES[line]!.slack) expect(cost).toBe(0);
    }
});

test("a busy shift keeps to what matters, a quiet one works off the round", () => {
  const now = shiftStart(DAYS + 700) + 60;
  const calm = secondary([], [], [], now);
  expect(calm.load).toBe("light");
  expect(calm.held).toHaveLength(0);
  expect(calm.given).toHaveLength(8);
  const busy = CREW.flatMap((c, i): Visit[] => [{ id: `a${i}`, machine: i, kind: "bearing", who: c.id, start: now + 20, minutes: 260 }]);
  const reports: Report[] = [
    { id: "u", machine: 9, at: now - 5, stopped: false, urgent: true, sees: ["smell"] },
    { id: "w", machine: 8, at: now - 5, stopped: false, urgent: false, sees: ["leak"] },
  ];
  const full = secondary(busy, reports, [], now);
  expect(full.load).toBe("heavy");
  expect(full.given.map((e) => e.id)).toEqual(["see-u"]);
  expect(full.held).toHaveLength(9);
});

test("small jobs stay out of repairs, breaks and each other", () => {
  for (const { now, w } of day)
    for (const e of w.work.given.filter((x) => x.start > now)) {
      const clash = (a: number, b: number) => a < e.start + e.minutes && b > e.start;
      expect(pauses(now, now + 600).some((p) => clash(p.from, p.to))).toBe(false);
      expect(w.booked.some((v) => v.who === e.who && clash(v.start - PREPARE, v.start + v.minutes))).toBe(false);
      expect(w.work.given.some((o: Errand) => o !== e && o.who === e.who && clash(o.start, o.start + o.minutes))).toBe(false);
    }
  expect(new Set(round(DAYS + 840).map((c) => c.machine)).size).toBe(8);
});

test("cars move one place at a time and never share one", () => {
  const always = (_line: number, _m: number) => true;
  const stuck = (line: number, m: number) => !(line === 2 && m > 480);
  for (const running of [always, stuck])
    for (let m = 470; m < 520; m++) {
      const c = cars(m, running);
      expect(new Set(c.map((x) => x.slot)).size).toBe(c.length);
      for (const x of c) expect(x.slot - x.from).toBeLessThanOrEqual(1);
    }
  // With the body line standing, what comes after it empties while what comes before it fills up.
  const after = (r: typeof always) => cars(519, r).filter((c) => CHAIN[c.slot]!.line === 2 && CHAIN[c.slot]!.station >= 0).length;
  expect(after(stuck)).toBeGreaterThan(0);
  expect(cars(519, stuck).filter((c) => CHAIN[c.slot]!.line === 4).length).toBeLessThan(cars(519, always).filter((c) => CHAIN[c.slot]!.line === 4).length);
});

test("one jump over the limit is not the end of a bearing", () => {
  expect(firstOver([0, 1, 2, 3, 4, 5, 6, 7], [1, 9, 1, 1, 1, 1, 1, 1], 2)).not.toBe(1);
  expect(PLANT).toHaveLength(38);
});
