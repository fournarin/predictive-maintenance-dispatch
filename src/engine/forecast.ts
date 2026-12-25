import { mix, rng } from "./rng.ts";
import type { Series } from "./wear.ts";

/**
 * When will this reading reach its limit?
 *
 * The curve is taken to be  level + rise * shape(t),  where shape runs from a
 * straight line to a steep bend. Every bend on a short list is fitted by least
 * squares, weighed by how well it explains the readings, and futures are drawn
 * from all of them. What comes out is a spread of times, not one time.
 */
export type Forecast = {
  /** The reading now, smoothed. */
  now: number;
  /** Chance that the climb is real and not noise. */
  sure: number;
  /** Sorted draws of the crossing time; Infinity when a draw never gets there. */
  draws: number[];
  /** The curve itself, for drawing: low, middle and high at a later time. */
  at: (t: number) => [number, number, number];
};

const BENDS = [0, 0.5, 1, 1.5, 2, 3, 4, 5.5, 7.5];
const DRAWS = 240;
// Set on seed 1 so that about 8 in 10 crossings land inside the 80% band, then checked on other seeds (bench/forecast.ts).
const TEMPER = 0.6;
const WIDEN = 1.7;
export const WINDOW = 240;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Drops readings far from their neighbours: a spike is not a trend. */
function clean({ t, y }: Series): Series {
  const out: Series = { t: [], y: [] };
  for (let i = 0; i < y.length; i++) {
    const near = y.slice(Math.max(0, i - 4), i + 5);
    const mid = median(near);
    const spread = 1.4826 * median(near.map((v) => Math.abs(v - mid)));
    if (Math.abs(y[i]! - mid) <= 3.5 * spread + 1e-9) (out.t.push(t[i]!), out.y.push(y[i]!));
  }
  return out;
}

export function forecast(raw: Series, limit: number, now: number): Forecast | null {
  const from = now - WINDOW;
  const first = raw.t.findIndex((t) => t >= from);
  if (first < 0) return null;
  const s = clean({ t: raw.t.slice(first), y: raw.y.slice(first) });
  const n = s.t.length;
  const span = n ? now - s.t[0]! : 0;
  if (n < 20 || span < 40) return null;
  const up = limit >= median(s.y) ? 1 : -1;

  type Fit = { bend: number; a: number; b: number; va: number; vb: number; cab: number; mean: number; weight: number; knee: number; sd: number };
  const fits: Fit[] = [];
  // Wear may have started inside the window, so each bend is also tried with a flat stretch first.
  for (const kneeAt of [0, 0.15, 0.3, 0.45, 0.6, 0.75])
    for (const bend of BENDS) {
      const knee = s.t[0]! + span * kneeAt;
      const long = now - knee;
      const f = (t: number) => {
        const u = Math.max(0, (t - knee) / long);
        return bend === 0 ? u : Math.expm1(bend * u) / Math.expm1(bend);
      };
      let sx = 0, sy = 0;
      const xs = s.t.map(f);
      for (let i = 0; i < n; i++) (sx += xs[i]!, sy += s.y[i]!);
      const mx = sx / n, my = sy / n;
      let sxx = 0, sxy = 0;
      for (let i = 0; i < n; i++) (sxx += (xs[i]! - mx) ** 2, sxy += (xs[i]! - mx) * (s.y[i]! - my));
      const b = sxy / sxx;
      const a = my - b * mx;
      let rss = 0;
      for (let i = 0; i < n; i++) rss += (s.y[i]! - a - b * xs[i]!) ** 2;
      const v = rss / (n - 3);
      fits.push({ bend, a, b, va: v / n, vb: v / sxx, cab: 0, mean: mx, weight: -0.5 * n * Math.log(rss / n), knee, sd: Math.sqrt(v) });
    }
  const best = Math.max(...fits.map((f) => f.weight));
  let total = 0;
  for (const f of fits) total += f.weight = Math.exp(Math.max(-60, (f.weight - best) * TEMPER));

  const r = rng(mix(Math.round(now), n, Math.round(raw.y[raw.y.length - 1]! * 1000)));
  const shape = (f: Fit, t: number) => {
    const u = Math.max(0, (t - f.knee) / (now - f.knee));
    return f.bend === 0 ? u : Math.expm1(Math.min(40, f.bend * u)) / Math.expm1(f.bend);
  };
  const paths: { f: Fit; a: number; b: number }[] = [];
  const draws: number[] = [];
  let rising = 0;
  for (let k = 0; k < DRAWS; k++) {
    let pick = ((k + r.next()) / DRAWS) * total;
    let f = fits[0]!;
    for (const x of fits) if ((pick -= x.weight) <= 0) { f = x; break; }
    const b = f.b + r.normal() * Math.sqrt(f.vb) * WIDEN;
    const a = f.a + f.b * f.mean - b * f.mean + r.normal() * Math.sqrt(f.va);
    paths.push({ f, a, b });
    if (b * up > 0) rising++;
    const need = (limit - a) / b;
    if (!(b * up > 0)) draws.push(Infinity);
    else {
      const u = f.bend === 0 ? need : Math.log1p(need * Math.expm1(f.bend)) / f.bend;
      draws.push(Math.max(now, f.knee + u * (now - f.knee)));
    }
  }
  draws.sort((p, q) => p - q);
  const top = fits.reduce((p, q) => (q.weight > p.weight ? q : p));
  const strength = (top.b * up) / Math.sqrt(top.vb);
  // A climb has to stand well clear of the noise before anyone is told about it.
  const sure = (rising / DRAWS) * (1 / (1 + Math.exp(-(strength - 7)))) * (Math.abs(top.b) > 1.2 * top.sd ? 1 : 0.3);
  const q = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;
  return {
    now: paths.reduce((m, p) => m + p.a + p.b, 0) / DRAWS,
    sure,
    draws,
    at: (t) => {
      const ys = paths.map((p) => p.a + p.b * shape(p.f, t)).sort((x, y) => x - y);
      return [q(ys, 0.1), q(ys, 0.5), q(ys, 0.9)];
    },
  };
}

export const quantile = (f: Forecast, p: number) => f.draws[Math.min(f.draws.length - 1, Math.floor(p * f.draws.length))]!;

/** Chance that the limit is reached before `t`. */
export function chanceBefore(f: Forecast, t: number) {
  let lo = 0, hi = f.draws.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (f.draws[m]! < t) lo = m + 1;
    else hi = m;
  }
  return lo / f.draws.length;
}

/** Worth telling somebody about. */
export const isWarning = (f: Forecast | null, now: number): f is Forecast => !!f && f.sure > 0.5 && quantile(f, 0.5) - now < 720;
