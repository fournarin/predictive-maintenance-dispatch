/** Where a machine's readings fall on the chart (ADR-158): arithmetic only, tested on its own. */
import type { Trend } from "@/lib/floor";

export type Point = { t: number; v: number | null };
export type View = {
  from: number;
  to: number;
  /** The end of the readings; what is right of it has not happened. */
  now: number;
  points: Point[];
  x: (t: number) => number;
  y: (v: number) => number;
  limit: number;
  /** Where the forecast says the limit is reached, clipped to the chart. */
  band: { x: number; width: number } | null;
  ticks: number[];
};

const MIN = 60_000;
const HOUR = 60 * MIN;

/** The last `span` of readings, and as much of the future as a forecast needs. `offset` is the plant's clock ahead of UTC. */
export function frame(trend: Trend, span: number, offset = 0, clock: number | null = null): View {
  const all = trend.points.map((one) => ({ t: Date.parse(one.t), v: one.v }));
  // A yes/no answer stands for one reading's width after it was given.
  const held = trend.unit === "bool" && all.length > 1 ? all[1]!.t - all[0]!.t : 0;
  const read = (all.at(-1)?.t ?? 0) + held;
  // To the plant's own clock, so "now" is drawn where now is; a feed that stopped long ago ends where it stopped.
  const end = clock !== null && clock > read && clock - read < HOUR ? clock : read;
  const from = end - span;
  const points = all.filter((one) => one.t >= from);
  // What a switch said before the chart begins is what it says where the chart begins.
  const before = trend.unit === "bool" ? all.findLast((one) => one.t < from) : undefined;
  if (before && points.length > 0 && points[0]!.t > from) points.unshift({ t: from, v: before.v });
  const eta = trend.eta_on_chart ? Date.parse(trend.eta_on_chart) : null;
  const give = (trend.eta_confidence_minutes ?? 0) * MIN;
  // Not past the forecast's own middle by more than its give-or-take, nor by
  // more than the past shown: a band twice as wide as the line says nothing.
  // A switch has no forecast: a little room after its last answer says where now is.
  const to = eta === null ? end + (trend.unit === "bool" ? span * 0.11 : 0) : Math.min(Math.max(end, eta + give), end + span);
  const values = points.flatMap((one) => (one.v === null ? [] : [one.v]));
  const low = Math.min(trend.threshold, ...values);
  const high = Math.max(trend.threshold, ...values);
  const pad = (high - low || Math.abs(high) || 1) * 0.12;
  // Room on the readings' own side of the limit, so a quiet machine's line is not drawn along the frame.
  const under = trend.comparison === "below" ? pad : 2.5 * pad;
  const over = trend.comparison === "below" ? 2.5 * pad : pad;
  const x = (t: number) => ((t - from) / (to - from || 1)) * 1000;
  const y = (v: number) => 100 - ((v - (low - under)) / (high - low + under + over)) * 100;
  let band: View["band"] = null;
  if (eta !== null && eta - give < to) {
    const left = Math.max(end, eta - give);
    const right = Math.min(to, eta + give);
    if (right > left) band = { x: x(left), width: x(right) - x(left) };
  }
  return { from, to, now: end, points, x, y, limit: y(trend.threshold), band, ticks: ticks(from, to, offset) };
}

/** The line, broken where nothing was read: a gap is not a value. */
export function path(view: View): string {
  let d = "";
  let pen = false;
  for (const one of view.points) {
    if (one.v === null) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${view.x(one.t).toFixed(1)} ${view.y(one.v).toFixed(2)}`;
    pen = true;
  }
  return d;
}

/** A yes/no signal as stretches of one answer, each held until the next reading. */
export function stretches(view: View, bad: (v: number) => boolean, since: number | null = null): { from: number; to: number; bad: boolean }[] {
  const out: { from: number; to: number; bad: boolean }[] = [];
  let open = false;
  for (const one of view.points) {
    const last = out.at(-1);
    if (last && open) last.to = one.t;
    if (one.v === null) {
      open = false;
      continue;
    }
    const now = bad(one.v);
    if (!last || !open || last.bad !== now) out.push({ from: one.t, to: one.t, bad: now });
    open = true;
  }
  // The newest answer stands until the next reading says otherwise, which is up to now.
  const last = out.at(-1);
  const step = view.points.length > 1 ? view.points[1]!.t - view.points[0]!.t : 0;
  if (last && open) last.to = view.now - last.to < HOUR ? view.now : last.to + step;
  // A point carries its bucket's start; when the last change is known to the reading, it is drawn there.
  const before = out.at(-2);
  if (since !== null && last?.bad && since > last.from && since < last.to) {
    if (before && before.to === last.from) before.to = since;
    last.from = since;
  }
  return out;
}

/** The reading nearest a moment. */
export function near(points: readonly Point[], t: number): Point | null {
  let best: Point | null = null;
  for (const one of points) {
    if (one.v !== null && (best === null || Math.abs(one.t - t) < Math.abs(best.t - t))) best = one;
  }
  return best;
}

/** Whole hours on the plant's own clock, four to seven of them, none against the edge. */
function ticks(from: number, to: number, offset: number): number[] {
  const step = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12].map((one) => one * HOUR).find((one) => (to - from) / one <= 7) ?? 24 * HOUR;
  const out: number[] = [];
  const edge = (to - from) * 0.04;
  for (let t = Math.ceil((from + offset) / step) * step - offset; t <= to; t += step) if (t - from > edge && to - t > edge) out.push(t);
  return out;
}
