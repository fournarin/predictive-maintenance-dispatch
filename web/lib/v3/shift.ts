/** The shift as bars on its own clock (ADR-158): arithmetic only, tested on its own. */
import type { Stretch } from "@/lib/control";

export type Bar = Pick<Stretch, "ref" | "machine_id" | "title" | "state"> & { from: number; until: number };

const MINUTE = 60_000;

/**
 * Where each stretch is drawn. Finished and running work sits where it happened,
 * a running one to its estimate or to now, whichever is later. Work not started
 * is laid after it in order, because nobody starts a second job while on a
 * first; that is where it would go, not when somebody promised it.
 */
export function lay(stretches: readonly Stretch[], start: number, end: number, now: number): Bar[] {
  const bars: Bar[] = [];
  let next = now;
  for (const one of stretches) {
    const cost = one.estimated_minutes * MINUTE;
    let from: number;
    let until: number;
    if (one.started_at) {
      from = Date.parse(one.started_at);
      until = one.ended_at ? Date.parse(one.ended_at) : Math.max(from + cost, now);
      if (!one.ended_at) next = Math.max(next, until);
    } else {
      from = next;
      until = next + cost;
      next = until;
    }
    from = Math.max(from, start);
    until = Math.min(until, end);
    if (until > from) bars.push({ ref: one.ref, machine_id: one.machine_id, title: one.title, state: one.state, from, until });
  }
  return bars;
}

/** The part of the shift worth drawing: the hour behind now and five ahead, inside the shift, and never less than those six hours of it. */
export function spell(start: number, end: number, now: number): { start: number; end: number } {
  const hours = 6 * 60 * MINUTE;
  if (end - start <= hours) return { start, end };
  const from = Math.min(Math.max(start, now - 60 * MINUTE), end - hours);
  return { start: from, end: from + hours };
}

/** Every second hour of the shift, its end left out so the last label stays inside. */
export function ticks(start: number, end: number): number[] {
  const out: number[] = [];
  for (let one = start; one < end; one += 120 * MINUTE) out.push(one);
  return out;
}

/** When somebody's hands are free, said as an estimate; past it, the estimate was wrong and no new one is made up. */
export function freeAt(until: number, now: number, timezone: string): string {
  return until <= now ? "เกินเวลาประเมิน" : `ว่างราว ${clock(until, timezone)}`;
}

export function clock(ms: number, timezone: string): string {
  return new Intl.DateTimeFormat("th-TH", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(ms);
}
