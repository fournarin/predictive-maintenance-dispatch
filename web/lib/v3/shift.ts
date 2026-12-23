/** The shift as bars on its own clock (ADR-158): arithmetic only, tested on its own. */
import type { Stretch } from "@/lib/control";

export type Bar = Pick<Stretch, "ref" | "machine_id" | "title" | "state"> & {
  from: number;
  until: number;
  /** Running past its estimate: which step it is on, and what the steps not reached are priced at. */
  late?: { step: number; steps: number; more: number };
};

const MINUTE = 60_000;

/**
 * Where each stretch is drawn. Finished and running work sits where it happened,
 * a running one to its estimate or to now, whichever is later. Work not started
 * is laid after it in order, because nobody starts a second job while on a
 * first; that is where it would go, not when somebody promised it. A job past
 * its estimate on step two of ten is not about to end: what comes next is laid
 * after the share of the estimate its remaining steps are priced at.
 */
export function lay(stretches: readonly Stretch[], start: number, end: number, now: number): Bar[] {
  const bars: Bar[] = [];
  let next = now;
  for (const one of stretches) {
    const cost = one.estimated_minutes * MINUTE;
    let from: number;
    let until: number;
    let late: Bar["late"];
    if (one.started_at) {
      from = Date.parse(one.started_at);
      until = one.ended_at ? Date.parse(one.ended_at) : Math.max(from + cost, now);
      if (!one.ended_at && from + cost <= now && one.steps) {
        const step = Math.min(Math.max(one.step ?? 1, 1), one.steps);
        late = { step, steps: one.steps, more: (cost * (one.steps - step + 1)) / one.steps };
      }
      if (!one.ended_at) next = Math.max(next, until + (late?.more ?? 0));
    } else {
      from = next;
      until = next + cost;
      next = until;
    }
    from = Math.max(from, start);
    until = Math.min(until, end);
    if (until > from) bars.push({ ref: one.ref, machine_id: one.machine_id, title: one.title, state: one.state, from, until, ...(late ? { late } : {}) });
  }
  return bars;
}

/**
 * The part of the shift worth drawing: from half an hour behind now, or from
 * where running work began, to the end of what is laid out, and never less than
 * three hours of it, so a short job is not drawn as a long one. Inside the shift.
 */
export function spell(start: number, end: number, now: number, began = now, last = now): { start: number; end: number } {
  const from = Math.max(start, Math.min(began, now - 30 * MINUTE));
  const to = Math.min(end, Math.max(last + 15 * MINUTE, from + 180 * MINUTE));
  return { start: Math.max(start, Math.min(from, to - 180 * MINUTE)), end: to };
}

/** Whole hours inside the part drawn, counted from the shift's start; every second one where there are many. */
export function ticks(start: number, end: number, origin = start): number[] {
  const step = end - start > 6 * 60 * MINUTE ? 120 * MINUTE : 60 * MINUTE;
  const out: number[] = [];
  for (let one = origin + Math.ceil((start - origin) / step) * step; one < end; one += step) out.push(one);
  return out;
}

/** When somebody's hands are free, said as an estimate; past it, the estimate was wrong and no new one is made up. */
export function freeAt(until: number, now: number, timezone: string): string {
  return until <= now ? "เกินเวลาที่ประเมินไว้" : `ว่างราว ${clock(until, timezone)}`;
}

export function clock(ms: number, timezone: string): string {
  return new Intl.DateTimeFormat("th-TH", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(ms);
}
