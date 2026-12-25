import { CREW, MACHINES, OUT_OF_TRADE, PREPARE, pauses, shiftStart, type Skill, type Technician } from "./plant.ts";
import type { Visit } from "./plan.ts";
import { mix, rng } from "./rng.ts";

/** What somebody at a machine has told the shift lead. */
export type Report = { id: string; machine: number; at: number; stopped: boolean; urgent: boolean; sees: Sign[] };
export const SIGNS = ["noise", "smell", "leak", "heat", "damage", "slow"] as const;
export type Sign = (typeof SIGNS)[number];

/** Work that can wait: the round that comes up every few weeks, and what people have reported. None of it stops a machine. */
export type Chore = { id: string; machine: number; what: "grease" | "wear" | "filter" | "hoses" | "cable" | "look"; minutes: number; skill: Skill; /** Last shift it should be done in. */ due: number; report?: Report };
export type Errand = { id: string; machine: number; who: string; start: number; minutes: number; chore: Chore };

export type Load = "light" | "normal" | "heavy";
export type Work = {
  /** Share of the crew's time left in this shift that repairs already take. */
  share: number;
  load: Load;
  given: Errand[];
  held: Chore[];
};

const ROUND: Pick<Chore, "what" | "minutes" | "skill">[] = [
  { what: "grease", minutes: 20, skill: "mechanical" },
  { what: "wear", minutes: 15, skill: "mechanical" },
  { what: "filter", minutes: 15, skill: "electrical" },
  { what: "hoses", minutes: 20, skill: "mechanical" },
  { what: "cable", minutes: 25, skill: "electrical" },
];

const SHIFT = 480;

/** The round for one shift, the same for everyone. Some of it may wait for the next. */
export function round(start: number): Chore[] {
  const r = rng(mix(77, Math.round(start / SHIFT)));
  const seen = new Set<number>();
  const out: Chore[] = [];
  while (out.length < 8) {
    const machine = Math.floor(r.next() * MACHINES);
    if (seen.has(machine)) continue;
    seen.add(machine);
    out.push({ id: `pm-${start}-${out.length}`, machine, ...r.pick(ROUND), due: start + (r.next() < 0.5 ? 1 : 2) * SHIFT });
  }
  return out;
}

const looking = (r: Report): Chore => ({ id: `see-${r.id}`, machine: r.machine, what: "look", minutes: 15, skill: r.sees.includes("heat") || r.sees.includes("smell") ? "electrical" : "mechanical", due: r.urgent ? r.at : shiftStart(r.at) + SHIFT, report: r });

/**
 * What the crew does when it is not repairing. A busy shift keeps everybody on
 * the machines that will stop the line; a quiet one works off the round.
 */
export function secondary(repairs: Visit[], reports: Report[], done: Errand[], now: number, crew: Technician[] = CREW): Work {
  const start = shiftStart(now);
  const end = start + SHIFT;
  const rests = pauses(now, end);
  const busy = repairs.reduce((s, v) => s + Math.max(0, Math.min(end, v.start + v.minutes) - Math.max(now, v.start - PREPARE)), 0);
  const free = crew.length * Math.max(30, end - now - rests.reduce((s, p) => s + Math.max(0, Math.min(end, p.to) - Math.max(now, p.from)), 0));
  const share = Math.min(1, busy / free);
  const load: Load = share > 0.5 ? "heavy" : share > 0.2 ? "normal" : "light";

  const over = new Set(done.map((e) => e.id));
  const open = [...reports.filter((r) => !r.stopped).map(looking), ...round(start)].filter((c) => !over.has(c.id));
  const rank = (c: Chore) => (c.report?.urgent ? 0 : c.report ? 1 : c.due <= end ? 2 : 3);
  // Light: everything. Normal: what is reported or due this shift. Heavy: only what somebody has called urgent.
  const limit = load === "light" ? 3 : load === "normal" ? 2 : 0;
  const given: Errand[] = done.filter((e) => e.start + e.minutes > now);
  const held: Chore[] = [];
  const taken = new Map(crew.map((c) => [c.id, [
    ...repairs.filter((v) => v.who === c.id).map((v) => [v.start - PREPARE, v.start + v.minutes + 5] as const),
    ...given.filter((e) => e.who === c.id).map((e) => [e.start, e.start + e.minutes + 5] as const),
    ...rests.map((p) => [p.from, p.to] as const),
  ]]));
  for (const chore of open.sort((a, b) => rank(a) - rank(b) || a.due - b.due || (a.id < b.id ? -1 : 1))) {
    if (rank(chore) > limit) { held.push(chore); continue; }
    let best: Errand | null = null;
    for (const c of crew) {
      const minutes = Math.round(chore.minutes * (c.skills.includes(chore.skill) ? 1 : OUT_OF_TRADE));
      let at = Math.ceil(now / 5) * 5 + 5;
      for (const [a, b] of [...taken.get(c.id)!].sort((p, q) => p[0] - q[0])) if (a < at + minutes && b > at) at = Math.ceil(b / 5) * 5;
      if (at + minutes <= end && (!best || at + minutes < best.start + best.minutes)) best = { id: chore.id, machine: chore.machine, who: c.id, start: at, minutes, chore };
    }
    if (best) (given.push(best), taken.get(best.who)!.push([best.start, best.start + best.minutes + 5]));
    else held.push(chore);
  }
  return { share, load, given: given.sort((a, b) => a.start - b.start), held };
}

/** Minutes a reported stop takes once somebody is there. */
export const LOOK = 25;
