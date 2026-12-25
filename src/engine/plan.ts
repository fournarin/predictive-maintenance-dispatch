import { chanceBefore, type Forecast } from "./forecast.ts";
import { CREW, FAULTS, PREPARE, RESPOND, pauses, repairMinutes, runningMinutes, type FaultKind, type Pause, type Technician } from "./plant.ts";

/** A robot that needs somebody, as far as the plan is concerned. */
export type Need = { id: string; robot: number; kind: FaultKind; forecast: Forecast };
/** One person sent to one robot. `start` is when the robot stops; they set off `PREPARE` minutes before. */
export type Visit = { id: string; robot: number; kind: FaultKind; who: string; start: number; minutes: number };
export type Choice = Visit & { cost: number; chance: number };

const STEP = 5;
export const AHEAD = 600;
const LOOKS = 48;
/** Cars a breakdown is worth on top of the ones it loses: nobody has their tools laid out. */
const SURPRISE = 6;
/** Cars a new plan has to save before it replaces the one already on the screen. */
const STEADY = 3;

export const tech = (id: string) => CREW.find((c) => c.id === id)!;

/** Running minutes lost to a set of stops, counting a minute once however many robots are down in it. */
export function lost(stops: [number, number][], idle: Pause[]) {
  const s = stops.filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  let sum = 0, from = -Infinity, to = -Infinity;
  for (const [a, b] of s) {
    if (a > to) {
      if (to > from) sum += runningMinutes(from, to, idle);
      from = a;
      to = b;
    } else to = Math.max(to, b);
  }
  return to > from ? sum + runningMinutes(from, to, idle) : sum;
}

/** Cars lost, on average, if this robot is left until it trips. */
export function costOfWaiting(n: Need, idle: Pause[], until = Infinity) {
  const f = n.forecast.draws;
  const down = RESPOND + FAULTS[n.kind].broken;
  let sum = 0;
  for (let i = 0; i < LOOKS; i++) {
    const at = f[Math.floor(((i + 0.5) / LOOKS) * f.length)]!;
    if (at < until) sum += runningMinutes(at, at + down, idle);
  }
  return sum / LOOKS;
}

/**
 * Cars this visit is expected to cost on top of the visits already agreed:
 * the robot may trip before anyone gets there, and if it does not, the line
 * stands still for the repair, less whatever falls in a pause or in another
 * robot's repair.
 */
function price(n: Need, start: number, minutes: number, others: Visit[], idle: Pause[], waiting: (t: number) => number) {
  const p = chanceBefore(n.forecast, start);
  const near = others.filter((o) => o.start < start + minutes && o.start + o.minutes > start).map((o) => [o.start, o.start + o.minutes] as [number, number]);
  const alone = near.length ? lost(near, idle) : 0;
  const stop = lost([...near, [start, start + minutes]], idle) - alone;
  return { cost: waiting(start) + (1 - p) * stop, chance: p };
}

const free = (who: string, start: number, minutes: number, others: Visit[]) =>
  others.every((o) => o.who !== who || o.start - PREPARE >= start + minutes || o.start + o.minutes <= start - PREPARE);

/** Every start time for one person, with what each would cost: the curve on the screen. */
export function curve(n: Need, who: Technician, now: number, others: Visit[], ahead = AHEAD): Choice[] {
  const idle = pauses(now - 60, now + ahead + 400);
  const minutes = repairMinutes(n.kind, who);
  const from = Math.ceil((now + PREPARE) / STEP) * STEP;
  // Average cost of a trip before each start time, built once as the start moves later.
  const f = n.forecast.draws;
  const down = RESPOND + FAULTS[n.kind].broken;
  const trips = Array.from({ length: LOOKS }, (_, i) => f[Math.floor(((i + 0.5) / LOOKS) * f.length)]!).map((at) => [at, at === Infinity ? 0 : runningMinutes(at, at + down, idle)] as const);
  const waiting = (t: number) => trips.reduce((s, [at, c]) => (at < t ? s + c : s), 0) / LOOKS;
  const out: Choice[] = [];
  for (let start = from; start <= now + ahead; start += STEP) {
    if (!free(who.id, start, minutes, others)) continue;
    out.push({ id: n.id, robot: n.robot, kind: n.kind, who: who.id, start, minutes, ...price(n, start, minutes, others, idle, waiting) });
  }
  return out;
}

/**
 * The cheapest start. Two starts that cost the same are not equal: a free one is
 * taken early, while the robot is still well, and one that stops the line is
 * left as late as is safe, because by then a pause may have come within reach.
 */
export function cheapest(choices: Choice[]): Choice | null {
  let low = Infinity;
  for (const c of choices) low = Math.min(low, c.cost);
  if (low === Infinity) return null;
  const close = choices.filter((c) => c.cost <= low + 1);
  const free = low < 3;
  return close.reduce((a, b) => {
    if (free) return b.chance < a.chance - 0.005 || (b.chance <= a.chance + 0.005 && (b.cost < a.cost - 0.25 || (b.cost < a.cost + 0.25 && (b.minutes < a.minutes || (b.minutes === a.minutes && b.start < a.start))))) ? b : a;
    return b.minutes < a.minutes || (b.minutes === a.minutes && b.start > a.start) ? b : a;
  });
}

export const bestVisit = (n: Need, now: number, others: Visit[], crew: Technician[] = CREW) => cheapest(crew.flatMap((who) => curve(n, who, now, others)));

/**
 * Who goes where and when, for everything that needs somebody at once.
 * Robots are placed one at a time in several orders, then each visit is moved
 * for as long as a move saves something. The advice given a minute ago
 * (`before`) stands unless a new one is clearly better: people act on it.
 */
export function plan(needs: Need[], now: number, fixed: Visit[], crew: Technician[] = CREW, before: Visit[] = []): Choice[] {
  if (!needs.length) return [];
  const urgent = [...needs].sort((a, b) => a.forecast.draws[60]! - b.forecast.draws[60]!);
  const orders = needs.length < 2 ? [urgent] : [urgent, [...urgent].reverse(), ...urgent.slice(1).map((n) => [n, ...urgent.filter((x) => x !== n)])];
  // Between two plans that lose the same, the one less likely to be overtaken by a breakdown.
  const score = (set: Choice[]) => total(set, needs, now, fixed) + SURPRISE * set.reduce((s, v) => s + v.chance, 0);
  let best: Choice[] = [];
  let bestCost = Infinity;
  for (const order of orders.slice(0, 6)) {
    let set: Choice[] = [];
    for (const n of order) {
      const c = bestVisit(n, now, [...fixed, ...set], crew);
      if (c) set.push(c);
    }
    for (let round = 0, moved = true; moved && round < 4; round++) {
      moved = false;
      for (const n of order) {
        const rest = set.filter((v) => v.id !== n.id);
        const was = set.find((v) => v.id === n.id);
        const c = bestVisit(n, now, [...fixed, ...rest], crew);
        if (c && (!was || c.who !== was.who || c.start !== was.start)) moved = true;
        if (c) set = [...rest, c];
      }
    }
    const cost = score(set);
    if (cost < bestCost - 1e-6) (best = set), (bestCost = cost);
  }
  const kept: Choice[] = [];
  for (const n of urgent) {
    const was = before.find((v) => v.id === n.id);
    const rest = [...fixed, ...kept, ...before.filter((v) => v.id !== n.id && needs.some((x) => x.id === v.id) && !kept.some((k) => k.id === v.id))];
    const again = was ? curve(n, tech(was.who), now, rest).find((c) => c.start === was.start) : bestVisit(n, now, rest, crew);
    if (!again) return best.sort((a, b) => a.start - b.start);
    kept.push(again);
  }
  if (before.length && score(kept) < bestCost + STEADY) best = kept;
  return best.sort((a, b) => a.start - b.start);
}

/** Expected cars lost for a whole set of visits. */
export function total(set: Visit[], needs: Need[], now: number, fixed: Visit[]) {
  const idle = pauses(now - 60, now + AHEAD + 400);
  let sum = 0;
  let stops: [number, number][] = fixed.map((v) => [v.start, v.start + v.minutes]);
  for (const n of needs) {
    const v = set.find((x) => x.id === n.id);
    sum += costOfWaiting(n, idle, v?.start);
    if (v) stops.push([v.start, v.start + v.minutes]);
  }
  stops = stops.filter(([, b]) => b > now);
  return sum + lost(stops, idle);
}
