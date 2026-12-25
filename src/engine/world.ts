import { forecast, isWarning, WINDOW, type Forecast } from "./forecast.ts";
import { CREW, FAULTS, PREPARE, RESPOND, ROBOTS, pauses, repairMinutes, type FaultKind } from "./plant.ts";
import { costOfWaiting, lost, plan, total, type Choice, type Need, type Visit } from "./plan.ts";
import { mix, rng } from "./rng.ts";
import { level, newWear, reading, tripsAt, wearBetween, type Series, type Wear } from "./wear.ts";

/** The plant everybody sees. */
const PLANT = 1512;

/** What the shift lead has done, and when they sat down. All that needs to be remembered. */
export type Log = { opened: number; visits: Visit[] };

export type Stop = { id: string; robot: number; kind: FaultKind; who: string; from: number; to: number; tripped: boolean };

export type Risk = {
  id: string;
  robot: number;
  axis: number;
  kind: FaultKind;
  forecast: Forecast;
  /** What the plan would do, unless somebody is already on their way. */
  advice: Choice | null;
  visit: Visit | null;
  /** Cars lost, on average, if nobody goes. */
  alone: number;
};

export type World = {
  now: number;
  risks: Risk[];
  /** Every robot stopped at some time since the shift lead sat down, planned or not. */
  stops: Stop[];
  /** Cars lost since then, and what it would have been had nobody planned anything. */
  cars: number;
  carsUnplanned: number;
  /** Cars still expected to be lost: with everybody sent as agreed and advised, and with nobody sent at all. */
  ahead: { planned: number; nobody: number };
  /** 0 to 1 per robot: how far the reading has climbed from normal to its limit. */
  heat: number[];
  down: Stop[];
};

const active = new Map<string, Wear[]>();

// What the last shift leaves behind: the kind of part, and roughly when it would trip.
const LEFT_BEHIND: [FaultKind, number, number][] = [
  ["bearing", 125, 170],
  ["motor", 190, 250],
  ["bearing", 290, 360],
  ["grease", 400, 520],
];

/** The robots already on their way down when the shift lead sits down, the same for everyone in that hour. */
function opening(opened: number): Wear[] {
  const hour = Math.floor(opened / 60);
  const out: Wear[] = [];
  LEFT_BEHIND.forEach(([kind, soon, late], i) => {
    for (let k = 0; k < 400; k++) {
      const seed = mix(PLANT, hour, i, k);
      const r = rng(mix(seed, 3));
      const robot = Math.floor(r.next() * ROBOTS);
      const w = newWear(seed, robot, 0, 0);
      if (w.kind !== kind || out.some((x) => x.robot === robot)) continue;
      const from = opened + r.between(soon, late) - w.life;
      if (from > opened - 60) continue;
      const placed = { ...w, from, id: `${robot}-${hour}` };
      if (!isWarning(forecast(seriesOf(placed, opened), FAULTS[kind].limit, opened), opened)) continue;
      out.push(placed);
      break;
    }
  });
  return out;
}

/** Parts in play: whatever is wearing now or will be soon, one part to a robot at a time. */
export function wears(opened: number, now: number): Wear[] {
  const key = `${opened}/${Math.floor(now / 60)}`;
  const known = active.get(key);
  if (known) return known;
  const first = opening(opened);
  const taken = new Map(first.map((w) => [w.robot, tripsAt(w) + 240]));
  const later = wearBetween(PLANT, opened + 20, now + 90).filter((w) => {
    if ((taken.get(w.robot) ?? -Infinity) > w.from) return false;
    taken.set(w.robot, tripsAt(w) + 240);
    return true;
  });
  const out = [...first, ...later];
  active.clear();
  active.set(key, out);
  return out;
}

/** What became of each part, given who was sent. */
export function history(all: Wear[], visits: Visit[], now: number): Stop[] {
  const busy = new Map(CREW.map((c) => [c.id, visits.map((v) => [v.start - PREPARE, v.start + v.minutes, v.id] as const).filter((_, i) => visits[i]!.who === c.id)]));
  const out: Stop[] = [];
  for (const w of [...all].sort((a, b) => tripsAt(a) - tripsAt(b))) {
    const v = visits.find((x) => x.id === w.id);
    if (v && v.start < tripsAt(w)) {
      if (v.start <= now) out.push({ id: w.id, robot: w.robot, kind: w.kind, who: v.who, from: v.start, to: v.start + v.minutes, tripped: false });
      continue;
    }
    const at = tripsAt(w);
    if (at > now) continue;
    // Whoever can have it running soonest, around what they are already doing.
    const best = CREW.map((c) => {
      const minutes = repairMinutes(w.kind, c, true);
      let from = at + RESPOND;
      for (const [a, b, id] of [...busy.get(c.id)!].sort((p, q) => p[0] - q[0])) if (id !== w.id && a < from + 5 && b > from) from = b + 5;
      return { c, from, to: from + minutes };
    }).sort((a, b) => a.to - b.to)[0]!;
    busy.get(best.c.id)!.push([best.from, best.to, w.id]);
    out.push({ id: w.id, robot: w.robot, kind: w.kind, who: best.c.id, from: at, to: best.to, tripped: true });
  }
  return out;
}

export function seriesOf(w: Wear, now: number, back = WINDOW): Series {
  const t: number[] = [], y: number[] = [];
  for (let m = Math.ceil((now - back) / 2) * 2; m <= now; m += 2) (t.push(m), y.push(reading(w, m)));
  return { t, y };
}

/** Readings of a robot with nothing wrong, for anyone who looks. */
export function calmSeries(robot: number, kind: FaultKind, now: number, back = WINDOW): Series {
  const r = rng(mix(PLANT, robot, kind.length));
  const f = FAULTS[kind];
  const w: Wear = { id: "", robot, axis: 1, kind, from: 1e12, normal: r.between(...f.normal), life: 1e6, bend: 0, power: false, seed: mix(robot, kind.length) };
  return seriesOf(w, now, back);
}

export function world(log: Log, now: number, before: Visit[] = []): World {
  const all = wears(log.opened, now);
  const stops = history(all, log.visits, now);
  const settled = new Set(stops.map((s) => s.id));
  const idle = pauses(log.opened - 60, now + 60);
  const upTo = (s: Stop) => [Math.max(s.from, log.opened), Math.min(s.to, now)] as [number, number];

  const heat = new Array<number>(ROBOTS).fill(0);
  const risks: Risk[] = [];
  for (const w of all) {
    if (w.from > now || settled.has(w.id)) continue;
    const f = forecast(seriesOf(w, now), FAULTS[w.kind].limit, now);
    heat[w.robot] = Math.max(heat[w.robot]!, (level(w, now) - w.normal) / (FAULTS[w.kind].limit - w.normal));
    if (isWarning(f, now)) risks.push({ id: w.id, robot: w.robot, axis: w.axis, kind: w.kind, forecast: f, advice: null, visit: log.visits.find((v) => v.id === w.id) ?? null, alone: 0 });
  }
  const down = stops.filter((s) => s.from <= now && s.to > now);
  for (const s of down) heat[s.robot] = s.tripped ? 1 : 0.5;

  const fixed: Visit[] = [...log.visits.filter((v) => v.start + v.minutes > now && !stops.some((s) => s.id === v.id && s.tripped)), ...down.filter((s) => s.tripped).map((s) => ({ id: `down-${s.id}`, robot: s.robot, kind: s.kind, who: s.who, start: Math.floor(now), minutes: s.to - Math.floor(now) }))];
  const needs: Need[] = risks.filter((r) => !r.visit);
  const advice = plan(needs, now, fixed, CREW, before);
  for (const r of risks) r.advice = advice.find((a) => a.id === r.id) ?? null;
  const idleAhead = pauses(now - 60, now + 1000);
  for (const r of risks) r.alone = costOfWaiting(r, idleAhead);
  const agreed = [...log.visits.filter((v) => risks.some((r) => r.id === v.id)), ...advice];
  const ahead = { planned: total(agreed, risks, now, []), nobody: total([], risks, now, []) };
  risks.sort((a, b) => a.forecast.draws[120]! - b.forecast.draws[120]!);

  return {
    now, risks, stops, ahead, heat, down,
    cars: Math.round(lost(stops.map(upTo), idle)),
    carsUnplanned: Math.round(lost(history(all, [], now).map(upTo), idle)),
  };
}
