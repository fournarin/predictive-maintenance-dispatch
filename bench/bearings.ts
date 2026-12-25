/** The same forecaster on seventeen real bearings run until they failed. `npm run bench:bearings` */
import { readFileSync } from "node:fs";
import { forecast, isWarning, quantile } from "../src/engine/forecast.ts";

const LIMIT = Number(process.argv[2] ?? 1.6);
const all = JSON.parse(readFileSync(new URL("../data/bearings.json", import.meta.url), "utf8")) as { name: string; every: number; rms: number[] }[];
for (const b of all) {
  const t = b.rms.map((_, i) => i * b.every);
  const at = t[b.rms.findIndex((_, i) => b.rms.slice(i, i + 3).length === 3 && b.rms.slice(i, i + 3).every((v) => v > LIMIT))];
  if (at === undefined) { console.log(b.name, "never reaches the limit"); continue; }
  const warn: [number, number, boolean][] = [];
  for (let now = 40; now < at; now += 2) {
    const k = Math.floor(now / b.every);
    const f = forecast({ t: t.slice(0, k), y: b.rms.slice(0, k) }, LIMIT, now);
    if (isWarning(f, now)) warn.push([at - now, quantile(f, 0.5) - at, quantile(f, 0.1) <= at && quantile(f, 0.9) >= at]);
  }
  const steady = [...warn].reverse();
  let last = 0;
  for (const [left] of steady) { if (left - last > 6) break; last = left; }
  const near = warn.filter(([l]) => l <= 60).map(([, e]) => Math.abs(e));
  console.log(b.name.padEnd(5), "limit at", at, "| warned from", last, "min before | looks warned", warn.length, "of", Math.ceil((at - 40) / 2), "| last hour err", near.length ? (near.reduce((a, c) => a + c, 0) / near.length).toFixed(1) : "-", "n", near.length, "inside", warn.filter((w) => w[2]).length);
}
