/** How far off are the forecasts, on wear nobody tuned them for? `npm run bench:forecast` */
import { forecast, isWarning, quantile } from "../src/engine/forecast.ts";
import { FAULTS } from "../src/engine/plant.ts";
import { mix, rng } from "../src/engine/rng.ts";
import { newWear, reading, readings, tripsAt } from "../src/engine/wear.ts";

const PARTS = Number(process.argv[2] ?? 400);
const SEED = Number(process.argv[3] ?? 2027);
const BANDS = [[0, 60], [60, 180], [180, 360]] as const;
type Row = { n: number; err: number[]; inside: number; two: number[]; line: number[]; early: number };
const rows: Row[] = BANDS.map(() => ({ n: 0, err: [], inside: 0, two: [], line: [], early: 0 }));
const lead: number[] = [];
let never = 0;

/** The method of the first version: a straight line over the last two hours. */
function straight(t: number[], y: number[], limit: number, now: number) {
  const i = t.findIndex((x) => x >= now - 120);
  const T = t.slice(i), Y = y.slice(i);
  const mt = T.reduce((a, b) => a + b) / T.length, my = Y.reduce((a, b) => a + b) / Y.length;
  let a = 0, b = 0;
  T.forEach((x, k) => ((a += (x - mt) * (Y[k]! - my)), (b += (x - mt) ** 2)));
  return mt + (limit - my) / (a / b);
}
for (let p = 0; p < PARTS; p++) {
  const w = newWear(mix(SEED, p), 0, 600, 0);
  const limit = FAULTS[w.kind].limit;
  const s = readings(w, 300, tripsAt(w));
  let warned = 0;
  for (let now = w.from + 20; now < tripsAt(w); now += 10) {
    const i = s.t.findIndex((t) => t > now);
    const cut = { t: s.t.slice(0, i < 0 ? undefined : i), y: s.y.slice(0, i < 0 ? undefined : i) };
    const f = forecast(cut, limit, now);
    if (!isWarning(f, now)) continue;
    warned ||= now;
    const left = tripsAt(w) - now;
    const row = rows[BANDS.findIndex(([a, b]) => left > a && left <= b)];
    if (!row) continue;
    row.n++;
    row.err.push(quantile(f, 0.5) - tripsAt(w));
    if (quantile(f, 0.1) <= tripsAt(w) && quantile(f, 0.9) >= tripsAt(w)) row.inside++;
    const j = cut.t.findIndex((t) => t >= now - 120);
    const slope = (cut.y.at(-1)! - cut.y[j]!) / (cut.t.at(-1)! - cut.t[j]!);
    row.two.push(Math.min(1440, Math.abs(slope > 0 ? cut.t.at(-1)! + (limit - cut.y.at(-1)!) / slope - tripsAt(w) : 1440)));
    const l = straight(cut.t, cut.y, limit, now);
    row.line.push(Math.min(1440, l > now ? Math.abs(l - tripsAt(w)) : 1440));
  }
  if (warned) lead.push(tripsAt(w) - warned);
  else never++;
}
// Healthy parts: how often is somebody told about nothing?
let calm = 0, alarms = 0;
for (let p = 0; p < PARTS; p++) {
  const w = { ...newWear(mix(SEED, p, 9), 0, 1e9), from: 1e9 };
  const t: number[] = [], y: number[] = [];
  for (let m = 0; m < 1440; m += 2) (t.push(m), y.push(reading(w, m)));
  for (let now = 240; now < 1440; now += 30) {
    calm++;
    const k = now / 2;
    if (isWarning(forecast({ t: t.slice(0, k), y: y.slice(0, k) }, FAULTS[w.kind].limit, now), now)) alarms++;
  }
}
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const q = (x: number[], p: number) => [...x].sort((a, b) => a - b)[Math.floor(p * x.length)]!;
const out = {
  parts: PARTS, seed: SEED,
  horizon: BANDS.map(([a, b], i) => {
    const r = rows[i]!;
    const abs = r.err.map(Math.abs);
    return { from: a, to: b, n: r.n, meanAbs: +mean(abs).toFixed(1), median: +q(abs, 0.5).toFixed(1), p90: +q(abs, 0.9).toFixed(1), bias: +mean(r.err).toFixed(1), inside80: +(r.inside / r.n).toFixed(3), straightLine: +mean(r.line).toFixed(1), twoPoints: +mean(r.two).toFixed(1) };
  }),
  firstWarning: { median: q(lead, 0.5), p10: q(lead, 0.1), never },
  healthy: { looks: calm, falseAlarms: alarms },
};
console.log(JSON.stringify(out, null, 1));
void rng;
