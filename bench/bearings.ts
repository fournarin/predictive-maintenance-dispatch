/** The same forecaster on seventeen real bearings run until they failed. `npm run bench:bearings` */
import { readFileSync } from "node:fs";
import { forecast, isWarning, quantile } from "../src/engine/forecast.ts";
import { firstOver } from "../src/engine/bearing.ts";

const LIMIT = Number(process.argv[2] ?? 1.6);
const all = JSON.parse(readFileSync(new URL("../data/bearings.json", import.meta.url), "utf8")) as { name: string; every: number; rms: number[] }[];
const out = all.map((b) => {
  const t = b.rms.map((_, i) => i * b.every);
  const at = firstOver(t, b.rms, LIMIT);
  if (at === null) return { name: b.name, at, warned: 0, error: null };
  const warn: { left: number; error: number }[] = [];
  for (let now = 40; now < at; now += 2) {
    const k = Math.floor(now / b.every) + 1;
    const f = forecast({ t: t.slice(0, k), y: b.rms.slice(0, k) }, LIMIT, now);
    if (isWarning(f, now)) warn.push({ left: at - now, error: quantile(f, 0.5) - at });
  }
  // How long before the limit the warning came on for good.
  let warned = 0;
  for (const { left } of [...warn].reverse()) {
    if (left - warned > 6) break;
    warned = left;
  }
  const near = warn.filter((w) => w.left <= 60).map((w) => Math.abs(w.error));
  return { name: b.name, at, warned, error: near.length ? +(near.reduce((a, c) => a + c, 0) / near.length).toFixed(1) : null };
});
console.log(JSON.stringify({ limit: LIMIT, bearings: out }));
