/** Runs every measurement the site and the docs quote and writes data/results.json. `npm run bench` */
import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { promisify } from "node:util";

const run = async (file: string, ...args: (string | number)[]) =>
  JSON.parse((await promisify(execFile)("node", [new URL(file, import.meta.url).pathname, ...args.map(String)], { maxBuffer: 1e8 })).stdout);

const SEEDS = [2027, 31, 32]; // none of them used while the settings were chosen (that was seed 1 and seed 7)
const SHARES = [0, 0.2, 0.5];
const [bearings, forecast, ...plans] = await Promise.all([
  run("./bearings.ts"),
  run("./forecast.ts", 400, 2027),
  ...SHARES.flatMap((share) => SEEDS.map((seed) => run("./plan.ts", 20, seed, share))),
]);
type Rules = Record<string, { cars: number[]; trips: number }>;
const plan = SHARES.map((share, i) => {
  const mine = plans.slice(i * SEEDS.length, (i + 1) * SEEDS.length) as { parts: number; rules: Rules }[];
  const days = mine.flatMap((m) => m.rules.wait!.cars).length;
  const rules = Object.fromEntries(
    Object.keys(mine[0]!.rules).map((r) => {
      const cars = mine.flatMap((m) => m.rules[r]!.cars);
      return [r, { perDay: Math.round(cars.reduce((a, b) => a + b, 0) / days), trips: mine.reduce((a, m) => a + m.rules[r]!.trips, 0) }];
    }),
  );
  const p = mine.flatMap((m) => m.rules.plan!.cars), q = mine.flatMap((m) => m.rules.warning!.cars);
  return { sudden: share, days, parts: mine.reduce((a, m) => a + m.parts, 0), rules, daysPlanBeatsWarning: p.filter((v, k) => v < q[k]! - 0.5).length, daysPlanLoses: p.filter((v, k) => v > q[k]! + 0.5).length };
});
writeFileSync(new URL("../data/results.json", import.meta.url), JSON.stringify({ bearings, forecast, plan }, null, 1) + "\n");
console.log("wrote data/results.json");
