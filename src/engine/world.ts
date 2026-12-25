import { forecast, isWarning, quantile, WINDOW, type Forecast } from "./forecast.ts";
import { CREW, FAULTS, LINES, PREPARE, RESPOND, MACHINES, PLANT, felt, pauses, repairMinutes, runningMinutes, shiftStart, type FaultKind } from "./plant.ts";
import { costOfWaiting, lost, plan, total, type Choice, type Halt, type Need, type Visit } from "./plan.ts";
import { mix, rng } from "./rng.ts";
import { LOOK, secondary, type Errand, type Report, type Work } from "./work.ts";
import { level, newWear, reading, tripsAt, wearBetween, type Series, type Wear } from "./wear.ts";

/** The plant everybody sees. */
const SEED = 1512;

/** What the shift lead has done, and when they sat down. All that needs to be remembered. */
export type Log = { opened: number; visits: Agreed[]; reports: Report[]; /** Errands that have begun. */ done: Errand[] };

/** A visit and when it was agreed. One that is called back stays on record: people had already planned around it. */
export type Agreed = Visit & { made: number; undone?: number };
export const standing = (visits: Agreed[]) => visits.filter((v) => v.undone === undefined);

export type Stop = { id: string; machine: number; kind: FaultKind; who: string; from: number; to: number; tripped: boolean };

export type Risk = {
  id: string;
  machine: number;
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
  /** 0 to 1 per machine: how far the reading has climbed from normal to its limit. */
  heat: number[];
  down: Stop[];
  /** Everybody's time that is already spoken for: agreed visits and breakdowns being repaired. */
  booked: Visit[];
  /** Everything else the crew does. */
  work: Work;
  lines: LineState[];
  /** Cars out of the plant since the shift lead sat down, minute by minute, and how it goes on: as planned and with nobody sent. */
  output: { t: number; made: number; planned: number; nobody: number }[];
};

export type LineState = {
  /** Machines standing still now. */
  down: Stop[];
  /** Cars lost at the end of the plant because of this line since the shift lead sat down. */
  cars: number;
  /** When the end of the plant runs short because of what is down here, if it does. */
  shortAt: number | null;
  /** The machine here that will stop first. */
  next: Risk | null;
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
      const seed = mix(SEED, hour, i, k);
      const r = rng(mix(seed, 3));
      const machine = Math.floor(r.next() * MACHINES);
      const w = newWear(seed, machine, 0, 0);
      if (w.kind !== kind || out.some((x) => x.machine === machine)) continue;
      const from = opened + r.between(soon, late) - w.life;
      if (from > opened - 60) continue;
      const placed = { ...w, from, id: `${machine}-${hour}` };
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
  const taken = new Map(first.map((w) => [w.machine, tripsAt(w) + 240]));
  const later = wearBetween(SEED, opened + 20, now + 90).filter((w) => {
    if ((taken.get(w.machine) ?? -Infinity) > w.from) return false;
    taken.set(w.machine, tripsAt(w) + 240);
    return true;
  });
  const out = [...first, ...later];
  active.clear();
  active.set(key, out);
  return out;
}

/** What became of each part, given who was sent. Nothing agreed later changes a breakdown that has already been seen to. */
export function history(all: Wear[], visits: Agreed[], now: number, reports: Report[] = []): Stop[] {
  const life = new Map(all.map((w) => [w.id, tripsAt(w)]));
  const out: Stop[] = [];
  type Event = { id: string; machine: number; kind: FaultKind; at: number; minutes: (c: (typeof CREW)[number]) => number };
  const called: { who: string; from: number; to: number }[] = [];
  const events: Event[] = [
    ...all.map((w) => ({ id: w.id, machine: w.machine, kind: w.kind, at: tripsAt(w), minutes: (c: (typeof CREW)[number]) => repairMinutes(w.kind, c, true) })),
    ...reports.filter((r) => r.stopped).map((r) => ({ id: `see-${r.id}`, machine: r.machine, kind: "bearing" as const, at: r.at, minutes: () => LOOK })),
  ];
  for (const w of events.sort((a, b) => a.at - b.at)) {
    const at = w.at;
    const v = visits.find((x) => x.id === w.id && x.undone === undefined);
    if (v && v.start < at) {
      if (v.start <= now) out.push({ id: w.id, machine: w.machine, kind: w.kind, who: v.who, from: v.start, to: v.start + v.minutes, tripped: false });
      continue;
    }
    if (at > now) continue;
    // What everybody had on when it tripped, leaving out visits to robots that had tripped before anyone got there.
    const known = visits.filter((x) => x.made <= at && (x.undone === undefined || x.undone > at) && x.start < (life.get(x.id) ?? Infinity));
    const best = CREW.map((c) => {
      const minutes = w.minutes(c);
      const taken = [...known.filter((x) => x.who === c.id).map((x) => [x.start - PREPARE, x.start + x.minutes]), ...called.filter((x) => x.who === c.id).map((x) => [x.from, x.to])].sort((p, q) => p[0]! - q[0]!);
      let from = at + RESPOND;
      for (const [a, b] of taken) if (a! < from + minutes && b! > from) from = b! + 5;
      return { c, from, to: from + minutes };
    }).sort((a, b) => a.to - b.to)[0]!;
    called.push({ who: best.c.id, from: best.from, to: best.to });
    out.push({ id: w.id, machine: w.machine, kind: w.kind, who: best.c.id, from: at, to: best.to, tripped: true });
  }
  return out;
}

export function seriesOf(w: Wear, now: number, back = WINDOW): Series {
  const t: number[] = [], y: number[] = [];
  for (let m = Math.ceil((now - back) / 2) * 2; m <= now; m += 2) (t.push(m), y.push(reading(w, m)));
  return { t, y };
}

/** Readings of a robot with nothing wrong, for anyone who looks. */
export function calmSeries(machine: number, kind: FaultKind, now: number, back = WINDOW): Series {
  const r = rng(mix(SEED, machine, kind.length));
  const f = FAULTS[kind];
  const w: Wear = { id: "", machine, axis: 1, kind, from: 1e12, normal: r.between(...f.normal), life: 1e6, bend: 0, power: false, seed: mix(machine, kind.length) };
  return seriesOf(w, now, back);
}

// Forecasts are made anew every five minutes. Between two of them only the clock moves.
const BEAT = 5;
const made = new Map<string, Forecast | null>();
function outlook(w: Wear, now: number): Forecast | null {
  const at = Math.floor(now / BEAT) * BEAT;
  const key = `${w.id}/${at}`;
  let f = made.get(key);
  if (f === undefined) {
    if (made.size > 400) made.clear();
    made.set(key, (f = forecast(seriesOf(w, at), FAULTS[w.kind].limit, at)));
  }
  return f && f.draws[0]! < now ? { ...f, draws: f.draws.map((d) => Math.max(d, now)) } : f;
}

export function world(log: Log, now: number, before: Visit[] = []): World {
  const all = wears(log.opened, now);
  const visits = standing(log.visits);
  const stops = history(all, log.visits, now, log.reports);
  const settled = new Set(stops.map((s) => s.id));
  const idle = pauses(log.opened - 60, now + 60);
  const upTo = (s: Stop) => [Math.max(s.from, log.opened), Math.min(s.to, now), PLANT[s.machine]!.line] as Halt;

  const heat = new Array<number>(MACHINES).fill(0);
  const risks: Risk[] = [];
  for (const w of all) {
    if (w.from > now || settled.has(w.id)) continue;
    const f = outlook(w, now);
    heat[w.machine] = Math.max(heat[w.machine]!, (level(w, now) - w.normal) / (FAULTS[w.kind].limit - w.normal));
    const visit = visits.find((v) => v.id === w.id) ?? null;
    // Once somebody is booked the robot stays on the list, even if its reading calms down for a while.
    if (f && (visit || isWarning(f, now))) risks.push({ id: w.id, machine: w.machine, axis: w.axis, kind: w.kind, forecast: f, advice: null, visit, alone: 0 });
  }
  const down = stops.filter((s) => s.from <= now && s.to > now);
  for (const s of down) heat[s.machine] = s.tripped ? 1 : 0.5;

  const booked: Visit[] = [
    ...visits.filter((v) => v.start + v.minutes > now && !stops.some((s) => s.id === v.id && s.tripped)),
    ...down.filter((s) => s.tripped).map((s) => ({ id: `down-${s.id}`, machine: s.machine, kind: s.kind, who: s.who, start: Math.floor(now), minutes: Math.ceil(s.to) - Math.floor(now) })),
  ];
  const advice = plan(risks.filter((r) => !r.visit), now, booked, CREW, before);
  for (const r of risks) r.advice = advice.find((a) => a.id === r.id) ?? null;
  const idleAhead = pauses(now - 60, now + 1000);
  for (const r of risks) r.alone = costOfWaiting(r, idleAhead);
  const broken = booked.filter((v) => v.id.startsWith("down-"));
  const agreed = [...visits.filter((v) => risks.some((r) => r.id === v.id)), ...advice];
  const nobody = total([], risks, now, broken);
  const ahead = { planned: Math.min(nobody, total(agreed, risks, now, broken)), nobody };
  risks.sort((a, b) => a.forecast.draws[120]! - b.forecast.draws[120]!);

  const lines = LINES.map((l, k): LineState => {
    const here = down.filter((d) => PLANT[d.machine]!.line === k);
    const from = Math.min(...here.map((d) => d.from)), to = Math.max(...here.map((d) => d.to));
    const at = here.length ? felt(from, l.slack, idleAhead.concat(idle).sort((a, b) => a.from - b.from)) : Infinity;
    return {
      down: here,
      cars: Math.round(lost(stops.filter((s) => PLANT[s.machine]!.line === k).map(upTo), idle)),
      shortAt: at < to ? at : null,
      next: risks.find((r) => PLANT[r.machine]!.line === k && !settled.has(r.id)) ?? null,
    };
  });

  return {
    now, risks, stops, ahead, heat, down, booked, lines,
    work: secondary([...booked, ...advice], log.reports, log.done, now),
    output: output(log, stops, [...booked, ...advice], risks, now),
    cars: Math.round(lost(stops.map(upTo), idle)),
    carsUnplanned: Math.round(lost(history(all, [], now, log.reports).map(upTo), idle)),
  };
}

/** Cars out since the start, and two ways on to the end of the shift. */
function output(log: Log, stops: Stop[], planned: Visit[], risks: Risk[], now: number): World["output"] {
  const from = shiftStart(now), end = from + 480;
  const rests = pauses(from, end);
  const line = (m: number) => PLANT[m]!.line;
  const past = stops.map((s): Halt => [s.from, Math.min(s.to, now), line(s.machine)]);
  const going = stops.filter((s) => s.to > now).map((s): Halt => [s.from, s.to, line(s.machine)]);
  const gone = past.filter((p) => !going.some((g) => g[0] === p[0] && g[2] === p[2]));
  const agreed = [...gone, ...going, ...planned.filter((v) => !v.id.startsWith("down-") && v.start > now).map((v): Halt => [v.start, v.start + v.minutes, line(v.machine)])];
  const left = [...gone, ...going, ...risks.map((r): Halt => { const at = quantile(r.forecast, 0.5); return [at, at + 12 + FAULTS[r.kind].broken, line(r.machine)]; })];
  const upTo = (h: Halt[], t: number) => lost(h.map(([a, b, l]): Halt => [Math.max(a, log.opened), Math.min(b, t), l]), rests);
  const out: World["output"] = [];
  for (let t = from; t <= end; t += 10) {
    const run = runningMinutes(from, t, rests);
    const planned = Math.round(run - upTo(agreed, t));
    out.push({ t, made: t <= now ? planned : NaN, planned, nobody: Math.round(run - upTo(t <= now ? agreed : left, t)) });
  }
  return out;
}
