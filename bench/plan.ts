/** What is planning worth? The same plant, run by five different rules. `npm run bench:plan` */
import { forecast, isWarning } from "../src/engine/forecast.ts";
import { CREW, FAULTS, PLANT, PREPARE, RESPOND, inOneShift, pauses, repairMinutes } from "../src/engine/plant.ts";
import { lost, plan, type Halt, type Need, type Visit } from "../src/engine/plan.ts";
import { reading, tripsAt, wearBetween, type Wear } from "../src/engine/wear.ts";

const DAYS = Number(process.argv[2] ?? 30);
const SEED = Number(process.argv[3] ?? 2027);
const SUDDEN = Number(process.argv[4] ?? 0.2);
const RULES = ["wait", "alarm", "warning", "plan", "perfect"] as const;
type Rule = (typeof RULES)[number];

/** One day under one rule: running minutes the line stood still, and how many robots tripped. */
function day(all: Wear[], rule: Rule, end: number) {
  const visits: Visit[] = [];
  const stops: Halt[] = [];
  const done = new Set<string>();
  const busyUntil = new Map(CREW.map((c) => [c.id, -Infinity]));
  const seen = new Map<string, { t: number[]; y: number[] }>();
  const high = new Map<string, number>();
  let trips = 0;
  for (let now = 0; now < end + 900; now += 10) {
    // Started visits are finished business.
    for (const v of visits) if (!done.has(v.id) && v.start <= now) {
      const w = all.find((x) => x.id === v.id)!;
      if (tripsAt(w) > v.start) (done.add(v.id), stops.push([v.start, v.start + v.minutes, PLANT[v.machine]!.line]), busyUntil.set(v.who, v.start + v.minutes));
    }
    const worn = all.filter((w) => w.from <= now && !done.has(w.id));
    for (const w of worn) {
      if (tripsAt(w) <= now) {
        const at = tripsAt(w);
        const mine = visits.findIndex((v) => v.id === w.id);
        if (mine >= 0) visits.splice(mine, 1);
        const who = CREW.map((c) => ({ c, end: Math.max(at + RESPOND, busyUntil.get(c.id)!) + repairMinutes(w.kind, c, true) })).sort((a, b) => a.end - b.end)[0]!;
        stops.push([at, who.end, PLANT[w.machine]!.line]);
        busyUntil.set(who.c.id, who.end);
        done.add(w.id);
        trips++;
        // Anyone booked for something else is now late for it.
        for (const v of visits) if (v.who === who.c.id && !done.has(v.id) && v.start < who.end + PREPARE) v.start = who.end + PREPARE;
      }
    }
    if (rule === "wait") continue;
    // Knowing the future means every breakdown of the next ten hours, worn yet or not.
    const open = all.filter((w) => (rule === "perfect" ? tripsAt(w) - 600 <= now : w.from <= now) && tripsAt(w) > now && !done.has(w.id));
    const needs: Need[] = [];
    for (const w of open) {
      if (rule !== "plan" && visits.some((v) => v.id === w.id)) continue;
      const limit = FAULTS[w.kind].limit;
      let s = seen.get(w.id);
      if (!s) {
        s = { t: [], y: [] };
        for (let m = Math.ceil((w.from - 240) / 2) * 2; m <= now; m += 2) (s.t.push(m), s.y.push(reading(w, m)));
        seen.set(w.id, s);
      } else for (let m = s.t.at(-1)! + 2; m <= now; m += 2) (s.t.push(m), s.y.push(reading(w, m)));
      if (rule === "alarm") {
        // Three readings running past 85% of the way to the limit.
        const mark = w.normal + 0.85 * (limit - w.normal);
        high.set(w.id, s.y.slice(-3).every((v) => v > mark) ? 1 : 0);
        if (!high.get(w.id)) continue;
        needs.push({ id: w.id, machine: w.machine, kind: w.kind, forecast: null! });
      } else if (rule === "perfect") {
        needs.push({ id: w.id, machine: w.machine, kind: w.kind, forecast: { now: 0, sure: 1, draws: Array(240).fill(tripsAt(w)), at: () => [0, 0, 0] } });
      } else {
        const f = forecast(s, limit, now);
        if (isWarning(f, now)) needs.push({ id: w.id, machine: w.machine, kind: w.kind, forecast: f });
      }
    }
    const fixed = [...busyUntil].filter(([, t]) => t > now).map(([who, t]) => ({ id: `busy-${who}`, machine: 0, kind: "motor" as const, who, start: now, minutes: t - now }));
    if (rule === "plan" || rule === "perfect") {
      // Agreed again at every look; a visit is only final once the person has set off.
      const gone = visits.filter((v) => !done.has(v.id) && v.start - PREPARE <= now);
      const next = plan(needs.filter((n) => !gone.some((v) => v.id === n.id)), now, [...fixed, ...gone], CREW, rule === "plan" ? visits.filter((v) => !done.has(v.id) && v.start - PREPARE > now) : []);
      visits.splice(0, visits.length, ...visits.filter((v) => done.has(v.id)), ...gone, ...next);
    } else
      for (const n of needs) {
        const c = CREW.map((c) => {
          const taken = Math.max(now, busyUntil.get(c.id)!, ...visits.filter((v) => v.who === c.id && !done.has(v.id)).map((v) => v.start + v.minutes));
          const minutes = repairMinutes(n.kind, c);
          let start = Math.ceil(taken + PREPARE);
          while (!inOneShift(start, minutes)) start++;
          return { who: c.id, start, minutes };
        }).sort((a, b) => a.start + a.minutes - b.start - b.minutes)[0]!;
        visits.push({ id: n.id, machine: n.machine, kind: n.kind, ...c });
      }
  }
  return { cars: lost(stops, pauses(-600, end + 2400)), trips };
}

const rows: Record<Rule, { cars: number[]; trips: number }> = Object.fromEntries(RULES.map((r) => [r, { cars: [], trips: 0 }])) as never;
let parts = 0;
for (let d = 0; d < DAYS; d++) {
  const taken = new Map<number, number>();
  const all = wearBetween(SEED * 1000 + d, 0, 1440, 13, SUDDEN).filter((w) => {
    if ((taken.get(w.machine) ?? -1) > w.from) return false;
    taken.set(w.machine, tripsAt(w) + 200);
    return true;
  });
  parts += all.length;
  for (const r of RULES) {
    const x = day(all, r, 1440);
    rows[r].cars.push(x.cars);
    rows[r].trips += x.trips;
  }
}
console.log(JSON.stringify({ days: DAYS, seed: SEED, sudden: SUDDEN, parts, rules: rows }));
