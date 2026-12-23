import assert from "node:assert/strict";
import { test } from "node:test";

import { PLAN, plan, twoLines, unitWidth } from "./plan.ts";

const line = (...buffers: number[]) => buffers.map((buffer_units, index) => ({ seq: index + 1, buffer_units, machines: [1, 2, 3] }));

test("one scale for every line, and the longest still fits", () => {
  const lines = [line(12, 6, 0, 4, 12), line(40, 10, 5)];
  const unit = unitWidth(lines);
  const { lines: placed } = plan(lines);
  assert.ok(unit > 0);
  for (const one of placed) assert.ok(one.x + one.width <= PLAN.width);
  const [first, second] = [placed[0]!.stations[0]!.buffer!, placed[1]!.stations[1]!.buffer!];
  assert.ok(Math.abs(first.width / 12 - unit) < 1e-9);
  assert.ok(Math.abs(second.width / 10 - unit) < 1e-9);
});

test("no buffer means the next station touches", () => {
  const [placed] = plan([line(12, 0, 4)]).lines;
  assert.equal(placed!.stations[1]!.buffer!.width, 0);
  assert.equal(placed!.stations[2]!.x, placed!.stations[1]!.x + PLAN.station);
});

test("machines stand on both sides, the first half above", () => {
  const [placed] = plan([line(1, 1)]).lines;
  assert.deepEqual(placed!.stations[0]!.spots.map((one) => one.side), ["top", "top", "bottom"]);
});

test("a name breaks between words and never into three lines", () => {
  assert.deepEqual(twoLines(["ติดตั้ง", "หลังคา"], 66), ["ติดตั้ง", "หลังคา"]);
  assert.deepEqual(twoLines(["ติดตั้ง", "หลังคา"], 200), ["ติดตั้งหลังคา"]);
  // Two lines of like length, never one word alone, and never a hyphen at the start of a line.
  assert.deepEqual(twoLines(["ส่ง", "ตัวถัง", "เข้า", "ห้อง", "สี"], 100), ["ส่งตัวถัง", "เข้าห้องสี"]);
  assert.deepEqual(twoLines(["ประกบ", "พื้น", "หน้า", "-", "หลัง"], 90), ["ประกบพื้น", "หน้า-หลัง"]);
  assert.equal(twoLines(["เชื่อม", "เสริม", "ความ", "แข็งแรง"], 60).length, 2);
  assert.match(twoLines(["สถานี", "ที่", "ชื่อยาว", "มาก", "จน", "ไม่", "พอดี", "สองบรรทัด"], 66)[1]!, /…$/);
});

test("a station with six robots is wide enough for three on a side", () => {
  const [placed] = plan([[{ seq: 1, buffer_units: 4, machines: [1, 2, 3, 4, 5, 6] }, { seq: 2, buffer_units: 0, machines: [1] }]]).lines;
  const [wide] = placed!.stations;
  for (const spot of wide!.spots) assert.ok(spot.x - 16 >= wide!.x && spot.x + 16 <= wide!.x + wide!.width);
});
