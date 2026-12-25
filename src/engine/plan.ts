import { chanceBefore, type Forecast } from "./forecast.ts";
import { CREW, FAULTS, LINES, PLANT, PREPARE, RESPOND, felt, inOneShift, pauses, repairMinutes, runningMinutes, type FaultKind, type Pause, type Technician } from "./plant.ts";

/** A robot that needs somebody, as far as the plan is concerned. */
export type Need = { id: string; machine: number; kind: FaultKind; forecast: Forecast };
/** One person sent to one robot. `start` is when the robot stops; they set off `PREPARE` minutes before. */
export type Visit = { id: string; machine: number; kind: FaultKind; who: string; start: number; minutes: number };
export type Choice = Visit & { cost: number; chance: number };

const STEP = 5;
export const AHEAD = 600;
const LOOKS = 48;
/** Cars a breakdown is worth on top of the ones it loses: nobody has their tools laid out. */
const SURPRISE = 6;
/** Cars a new plan has to save before it replaces the one already on the screen. */
const STEADY = 3;

export const tech = (id: string) => CREW.find((c) => c.id === id)!;

/** A machine standing still from one time to another. */
export type Halt = [from: number, to: number, line: number];

/**
 * Cars lost to a set of stops. Machines of one line that are down together stop
 * it once, a line that is down costs nothing until the cars standing after it
 * are used up, and a minute counts once however many lines are short in it.
 */
export function lost(stops: Halt[], idle: Pause[]) {
  const short: [number, number][] = [];
  for (let line = 0; line < LINES.length; line++) {
    const mine = stops.filter((s) => s[2] === line && s[1] > s[0]).sort((p, q) => p[0] - q[0]);
    for (let i = 0; i < mine.length; ) {
      const from = mine[i]![0];
      let to = mine[i]![1];
      for (i++; i < mine.length && mine[i]![0] <= to; i++) to = Math.max(to, mine[i]![1]);
      const at = felt(from, LINES[line]!.slack, idle);
      if (at < to) short.push([at, to]);
    }
  }
  short.sort((p, q) => p[0] - q[0]);
  let sum = 0, from = -Infinity, to = -Infinity;
  for (const [a, b] of short) {
    if (a > to) {
      if (to > from) sum += runningMinutes(from, to, idle);
      from = a;
      to = b;
    } else to = Math.max(to, b);
  }
  return to > from ? sum + runningMinutes(from, to, idle) : sum;
}

/** Cars lost to one machine alone. */
const stopped = (machine: number, from: number, to: number, idle: Pause[]) => {
  const at = felt(from, LINES[PLANT[machine]!.line]!.slack, idle);
  return at < to ? runningMinutes(at, to, idle) : 0;
};

/** Cars lost, on average, if this robot is left until it trips. */
export function costOfWaiting(n: Need, idle: Pause[], until = Infinity) {
  const f = n.forecast.draws;
  const down = RESPOND + FAULTS[n.kind].broken;
  let sum = 0;
  for (let i = 0; i < LOOKS; i++) {
    const at = f[Math.floor(((i + 0.5) / LOOKS) * f.length)]!;
    if (at < until) sum += stopped(n.machine, at, at + down, idle);
  }
  return sum / LOOKS;
}

const free = (who: string, start: number, minutes: number, others: Visit[]) =>
  others.every((o) => o.who !== who || o.start - PREPARE >= start + minutes || o.start + o.minutes <= start - PREPARE);

/**
 * What each start would cost for a job of a given length, on top of the visits
 * already agreed: the machine may trip before anyone gets there, and if it does
 * not, it stands still for the repair, less whatever falls in a pause or in a
 * stop the line has anyway.
 */
function prices(n: Need, now: number, others: Visit[], ahead: number) {
  const idle = pauses(now - 60, now + ahead + 400);
  const f = n.forecast.draws;
  const down = RESPOND + FAULTS[n.kind].broken;
  const trips = Array.from({ length: LOOKS }, (_, i) => f[Math.floor(((i + 0.5) / LOOKS) * f.length)]!).map((at) => [at, at === Infinity ? 0 : stopped(n.machine, at, at + down, idle)] as const);
  const line = PLANT[n.machine]!.line;
  const halts = others.map((o): Halt => [o.start, o.start + o.minutes, PLANT[o.machine]!.line]);
  const known = new Map<number, { cost: number; chance: number }>();
  return (start: number, minutes: number) => {
    const key = start * 512 + minutes;
    let got = known.get(key);
    if (!got) {
      let waiting = 0;
      for (const [at, c] of trips) if (at < start) waiting += c;
      const chance = chanceBefore(n.forecast, start);
      // Stops close enough to matter: overlapping, or feeding the same shortage further down.
      const near = halts.filter((h) => h[0] < start + minutes + 60 && h[1] > start - 60);
      const stop = near.length ? lost([...near, [start, start + minutes, line]], idle) - lost(near, idle) : stopped(n.machine, start, start + minutes, idle);
      known.set(key, (got = { cost: waiting / LOOKS + (1 - chance) * stop, chance }));
    }
    return got;
  };
}

/** Every start time for one person, with what each would cost: the curve on the screen. */
export function curve(n: Need, who: Technician, now: number, others: Visit[], ahead = AHEAD, price = prices(n, now, others, ahead)): Choice[] {
  const minutes = repairMinutes(n.kind, who);
  const from = Math.ceil((now + PREPARE) / STEP) * STEP;
  const busy = others.filter((o) => o.who === who.id);
  const out: Choice[] = [];
  for (let start = from; start <= now + ahead; start += STEP) {
    if (!inOneShift(start, minutes) || !free(who.id, start, minutes, busy)) continue;
    out.push({ id: n.id, machine: n.machine, kind: n.kind, who: who.id, start, minutes, ...price(start, minutes) });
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

export const bestVisit = (n: Need, now: number, others: Visit[], crew: Technician[] = CREW) => {
  const price = prices(n, now, others, AHEAD);
  return cheapest(crew.flatMap((who) => curve(n, who, now, others, AHEAD, price)));
};

/** Whether sending anybody is better than having them stand by for the breakdown. */
const worthGoing = (c: Choice, n: Need, idle: Pause[]) => c.cost + SURPRISE * c.chance < costOfWaiting(n, idle) + SURPRISE;

/**
 * Who goes where and when, for everything that needs somebody at once.
 * Robots are placed one at a time, in several orders and with several ways of
 * sharing out the crew, then each visit is moved for as long as a move saves
 * something. The advice given a minute ago (`before`) stands unless a new one
 * is clearly better: people act on it. A robot that is past helping gets none.
 */
export function plan(needs: Need[], now: number, fixed: Visit[], crew: Technician[] = CREW, before: Visit[] = []): Choice[] {
  if (!needs.length) return [];
  const idle = pauses(now - 60, now + AHEAD + 400);
  const urgent = [...needs].sort((a, b) => a.forecast.draws[60]! - b.forecast.draws[60]!);
  // The same question comes up again and again while plans are compared.
  const answers = new Map<string, Choice | null>();
  const pick = (n: Need, others: Visit[], who = crew) => {
    const key = `${n.id}|${who.length}${who[0]!.id}|${others.map((o) => `${o.id}${o.who}${o.start}`).sort().join()}`;
    let c = answers.get(key);
    if (c === undefined) {
      c = bestVisit(n, now, others, who);
      answers.set(key, (c = c && worthGoing(c, n, idle) ? c : null));
    }
    return c;
  };
  // Between two plans that lose the same, the one less likely to be overtaken by a breakdown.
  const score = (set: Choice[]) => total(set, needs, now, fixed) + SURPRISE * (set.reduce((s, v) => s + v.chance, 0) + needs.length - set.length);

  const starts: { order: Need[]; who: Map<string, Technician> }[] = [urgent, [...urgent].reverse(), ...urgent.slice(1, 4).map((n) => [n, ...urgent.filter((x) => x !== n)])].map((order) => ({ order, who: new Map() }));
  if (needs.length > 1)
    for (const a of crew) for (const b of crew) if (a !== b) {
      const c = crew.find((x) => x !== a && x !== b);
      starts.push({ order: urgent, who: new Map([[urgent[0]!.id, a], [urgent[1]!.id, b], ...(c && urgent[2] ? [[urgent[2].id, c] as const] : [])]) });
    }
  let best: Choice[] = [];
  let bestCost = Infinity;
  const tried = new Set<string>();
  for (const { order, who } of starts) {
    let set: Choice[] = [];
    for (const n of order) {
      const c = pick(n, [...fixed, ...set], who.has(n.id) ? [who.get(n.id)!] : crew);
      if (c) set.push(c);
    }
    const key = set.map((v) => `${v.id}${v.who}${v.start}`).sort().join();
    if (tried.has(key)) continue;
    tried.add(key);
    for (let round = 0, moved = true; moved && round < 4; round++) {
      moved = false;
      for (const n of order) {
        const rest = set.filter((v) => v.id !== n.id);
        const was = set.find((v) => v.id === n.id);
        const c = pick(n, [...fixed, ...rest]);
        if (c?.who !== was?.who || c?.start !== was?.start) moved = true;
        set = c ? [...rest, c] : rest;
      }
    }
    const cost = score(set);
    if (cost < bestCost - 1e-6) (best = set), (bestCost = cost);
  }
  const kept: Choice[] = [];
  for (const n of urgent) {
    const was = before.find((v) => v.id === n.id);
    const rest = [...fixed, ...kept, ...before.filter((v) => v.id !== n.id && needs.some((x) => x.id === v.id) && !kept.some((k) => k.id === v.id))];
    const again = was ? curve(n, tech(was.who), now, rest).find((c) => c.start === was.start) : pick(n, rest);
    if (again) kept.push(again);
    else if (was) return best.sort((a, b) => a.start - b.start);
  }
  if (before.length && score(kept) < bestCost + STEADY) best = kept;
  return best.sort((a, b) => a.start - b.start);
}

const JOINT = 60;

/**
 * Cars lost, on average, for a whole set of visits. Every robot's future is
 * drawn at once, so two robots down in the same minute cost that minute once.
 */
export function total(set: Visit[], needs: Need[], now: number, fixed: Visit[]) {
  const idle = pauses(now - 60, now + AHEAD + 400);
  const until = now + AHEAD + 300;
  const agreed = fixed.filter((v) => v.start + v.minutes > now).map((v): Halt => [v.start, v.start + v.minutes, PLANT[v.machine]!.line]);
  let sum = 0;
  for (let k = 0; k < JOINT; k++) {
    const stops = [...agreed];
    needs.forEach((n, i) => {
      const d = n.forecast.draws;
      // A different stride for each machine, so that their fates are not tied together.
      const at = d[Math.floor((((k * STRIDES[i % STRIDES.length]! + i * 7) % JOINT) + 0.5) / JOINT * d.length)]!;
      const v = set.find((x) => x.id === n.id);
      if (v && v.start <= at) stops.push([v.start, v.start + v.minutes, PLANT[n.machine]!.line]);
      else if (at < until) stops.push([at, at + RESPOND + FAULTS[n.kind].broken, PLANT[n.machine]!.line]);
    });
    sum += lost(stops, idle);
  }
  return sum / JOINT;
}
// Whole numbers without a common factor with JOINT: each robot still meets every one of its futures once.
const STRIDES = [1, 7, 11, 13, 17, 19, 23, 29];
