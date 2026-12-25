import { expect, test } from "vitest";
import { quantile } from "./forecast.ts";
import { forecastAny, readTable } from "./table.ts";

test("reads a table with a header, dates and a gap", () => {
  const rows = Array.from({ length: 40 }, (_, i) => `2026-01-02 ${String(8 + Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")},${i === 5 ? "" : 2 + i / 10},x`);
  const t = readTable(["time,vibration,note", ...rows].join("\r\n"))!;
  expect(t.names).toEqual(["vibration"]);
  expect(t.time![1]! - t.time![0]!).toBe(1);
  expect(t.columns[0]![5]).toBeNaN();
});

test("reads one bare column and semicolons", () => {
  expect(readTable(Array.from({ length: 30 }, (_, i) => `${i % 7}`).join("\n"))!.time).toBeNull();
  expect(readTable(Array.from({ length: 30 }, (_, i) => `${i};${i % 7};3`).join("\n"))!.columns).toHaveLength(2);
});

test("says no to something that is not a table", () => {
  expect(readTable("hello")).toBeNull();
  expect(readTable(Array(40).fill("a,b").join("\n"))).toBeNull();
});

test("a straight climb is met on time whatever the beat of the readings", () => {
  for (const every of [0.5, 60]) {
    const t = Array.from({ length: 200 }, (_, i) => i * every);
    const y = t.map((x, i) => 1 + (x / (200 * every)) * 2 + Math.sin(i * 12.9) * 0.02);
    const got = forecastAny(t, y, 5);
    expect(got.warned).toBe(true);
    // 1 to 3 over 200 readings, so 5 comes after 400.
    expect(Math.abs(quantile(got.forecast!, 0.5) / every - 400)).toBeLessThan(45);
  }
});
