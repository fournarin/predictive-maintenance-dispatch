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
  /**
   * The x, y of each run that is a single reading. Its path is a bare move and
   * draws nothing, so the chart marks it with a dot instead.
   */
  dots: [number, number][];
  /** The threshold's y, or null when there is none. */
  thresholdY: number | null;
  /** Left and right x of `band`, when one was asked for (ADR-152: an ETA is a range). */
  bandX: [number, number] | null;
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
  options: {
    threshold?: number | null;
    maxGap?: number;
    pad?: number;
    /** A time range to mark, such as a forecast crossing give or take its error. The axis widens to include it. */
    band?: { from: number; to: number } | null;
  } = {},
): Chart {
  const pad = options.pad ?? 2;
  const values = points.flatMap((p) => (p.v === null ? [] : [p.v]));
  const threshold = options.threshold ?? null;
  if (threshold !== null) values.push(threshold);
  if (values.length === 0 || points.length === 0) return { runs: [], dots: [], thresholdY: null, bandX: null, min: 0, max: 0 };
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const band = options.band ?? null;
  const t0 = points[0]!.t;
  const t1 = Math.max(points[points.length - 1]!.t, band ? band.to : -Infinity);
  const span = t1 === t0 ? 1 : t1 - t0;
  const x = (t: number) => pad + ((t - t0) / span) * (width - 2 * pad);
  const y = (v: number) => pad + (1 - (v - min) / (max - min)) * (height - 2 * pad);
  const f = (n: number) => Math.round(n * 10) / 10;

  const runs: string[] = [];
  const dots: [number, number][] = [];
  let current: string[] = [];
  let lone: [number, number] | null = null;
  let last: number | null = null;
  const close = () => {
    if (!current.length) return;
    runs.push(current.join(" "));
    if (current.length === 1 && lone) dots.push(lone);
    current = [];
  };
  for (const p of points) {
    const broken = p.v === null || (last !== null && options.maxGap !== undefined && p.t - last > options.maxGap);
    if (broken) close();
    if (p.v !== null) {
      lone = [f(x(p.t)), f(y(p.v))];
      current.push(`${current.length ? "L" : "M"}${lone[0]} ${lone[1]}`);
      last = p.t;
    } else {
      last = null;
    }
  }
  close();
  const bandX: [number, number] | null = band ? [f(x(Math.max(t0, band.from))), f(x(band.to))] : null;
  return { runs, dots, thresholdY: threshold === null ? null : f(y(threshold)), bandX, min, max };
}
