/**
 * The geometry of a sparkline or trend chart (DESIGN-SYSTEM 5), kept apart
 * from the SVG so it can be tested: a gap in the readings is never drawn as a
 * line (PHASE-2 item 5), and the scale always includes the threshold, so the
 * line a reading is compared against is on the chart.
 */
export type Point = { t: number; v: number | null };

export type Chart = {
  /** One SVG path `d` per unbroken run of readings. */
  runs: string[];
  /** The threshold's y, or null when there is none. */
  thresholdY: number | null;
  min: number;
  max: number;
};

/**
 * `maxGap` is the longest time between two readings that is still drawn as
 * joined; a missing value (`v: null`) always breaks the line.
 */
export function chart(
  points: Point[],
  width: number,
  height: number,
  options: { threshold?: number | null; maxGap?: number; pad?: number } = {},
): Chart {
  const pad = options.pad ?? 2;
  const values = points.flatMap((p) => (p.v === null ? [] : [p.v]));
  const threshold = options.threshold ?? null;
  if (threshold !== null) values.push(threshold);
  if (values.length === 0 || points.length === 0) return { runs: [], thresholdY: null, min: 0, max: 0 };
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const t0 = points[0]!.t;
  const t1 = points[points.length - 1]!.t;
  const span = t1 === t0 ? 1 : t1 - t0;
  const x = (t: number) => pad + ((t - t0) / span) * (width - 2 * pad);
  const y = (v: number) => pad + (1 - (v - min) / (max - min)) * (height - 2 * pad);
  const f = (n: number) => Math.round(n * 10) / 10;

  const runs: string[] = [];
  let current: string[] = [];
  let last: number | null = null;
  for (const p of points) {
    const broken = p.v === null || (last !== null && options.maxGap !== undefined && p.t - last > options.maxGap);
    if (broken && current.length) {
      runs.push(current.join(" "));
      current = [];
    }
    if (p.v !== null) {
      current.push(`${current.length ? "L" : "M"}${f(x(p.t))} ${f(y(p.v))}`);
      last = p.t;
    } else {
      last = null;
    }
  }
  if (current.length) runs.push(current.join(" "));
  return { runs, thresholdY: threshold === null ? null : f(y(threshold)), min, max };
}
