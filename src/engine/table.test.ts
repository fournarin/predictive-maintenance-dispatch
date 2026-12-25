import { expect, test } from "vitest";
import { quantile } from "./forecast.ts";
import { beatOf, falls, forecastAny, readTable } from "./table.ts";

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

const rows = (n: number, f: (i: number) => string, head = "") => (head ? [head] : []).concat(Array.from({ length: n }, (_, i) => f(i))).join("\n");
const two = (v: number) => String(v).padStart(2, "0");

test("quotes, commas inside them and a line break", () => {
  const t = readTable(rows(30, (i) => `"a, ""b""\nc",${i},"1,${200 + i}.5"`, 'note,hour,"speed, rpm"'))!;
  expect(t.names).toEqual(["hour", "speed, rpm"]);
  expect(t.columns[1]![0]).toBe(1200.5);
});

test("decimal commas and thousands", () => {
  expect(readTable(rows(30, (i) => `${i};3,${10 + i}`))!.columns[0]![1]).toBeCloseTo(3.11);
  expect(readTable(rows(30, (i) => `${i};1.234,${10 + i}`))!.columns[0]![1]).toBeCloseTo(1234.11);
  expect(readTable(rows(30, (i) => `${i}\t12.${10 + i} mm/s`))!.columns[0]![1]).toBeCloseTo(12.11);
});

test("the day comes first when that is the only way the time makes sense", () => {
  const thai = readTable(rows(40, (i) => `${two(1 + (i % 28))}/${two(1 + Math.floor(i / 28))}/2569,${i}`, "วันที่,ค่า"))!;
  expect(beatOf(thai.time!)).toBe(1440);
  expect(thai.time![0]).toBe(Date.UTC(2026, 0, 1) / 60000);
  const us = readTable(rows(40, (i) => `${1 + Math.floor(i / 28)}/${1 + (i % 28)}/2026 1:05 PM,${i}`))!;
  expect(us.time![0]).toBe(Date.UTC(2026, 0, 1, 13, 5) / 60000);
});

test("date and clock side by side, newest first", () => {
  const t = readTable(rows(40, (i) => `2026-03-01,${two(12 - Math.floor(i / 6))}:${two(50 - (i % 6) * 10)},${i}`, "date,time,g"))!;
  expect(t.names).toEqual(["g"]);
  expect(beatOf(t.time!)).toBe(10);
  expect(t.columns[0]![0]).toBe(39);
});

test("a clock that runs past midnight and stamps that repeat", () => {
  const t = readTable(rows(60, (i) => `${two((23 + Math.floor(i / 20)) % 24)}:${two(Math.floor(i / 2) % 10)},${i}`))!;
  expect(t.time!.every((v, i) => i === 0 || v > t.time![i - 1]!)).toBe(true);
});

test("seconds since 1970, and a bare count it is not sure about", () => {
  const epoch = readTable(rows(30, (i) => `${1767225600 + i * 60},${i}`))!;
  expect(beatOf(epoch.time!)).toBeCloseTo(1);
  expect(epoch.unsure).toBe(false);
  expect(readTable(rows(30, (i) => `${i * 5},${i % 9}`))!.unsure).toBe(true);
  expect(beatOf(readTable(rows(30, (i) => `${i * 2},${i % 9}`, "t (h),g"))!.time!)).toBe(120);
});

test("lines a machine writes about itself before the table", () => {
  const t = readTable("Logger 7\nSerial;12\n\n" + rows(30, (i) => `${i};${i % 9};2`, "min;a;b"))!;
  expect(t.names).toEqual(["a", "b"]);
});

test("a long file, and a reading that falls", () => {
  const n = 200_000;
  const t = Array.from({ length: n }, (_, i) => i / 60);
  const y = t.map((x, i) => 9 - (x / t.at(-1)!) * 4 + Math.sin(i * 12.9) * 0.05);
  expect(falls(y, 3)).toBe(true);
  const got = forecastAny(t, y, 3);
  expect(got.warned).toBe(true);
  // 9 to 5 over the file, so 3 comes after one and a half of it.
  expect(quantile(got.forecast!, 0.5) / t.at(-1)!).toBeGreaterThan(1.35);
  expect(quantile(got.forecast!, 0.5) / t.at(-1)!).toBeLessThan(1.65);
});
