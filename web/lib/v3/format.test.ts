import assert from "node:assert/strict";
import { test } from "node:test";

import { ago, initials, when } from "./format.ts";

test("initials take one letter of each of the first two words", () => {
  assert.equal(initials("Somchai Jaidee"), "SJ");
  assert.equal(initials("  anan  "), "an");
  assert.equal(initials(""), "?");
});

test("Thai initials skip vowels and tone marks", () => {
  assert.equal(initials("สมชาย ใจดี"), "สจ");
  assert.equal(initials("พิมพ์ชนก ศรีสุข"), "พศ");
  assert.equal(initials("เอก"), "อก");
});

const TZ = "Asia/Bangkok";
const NOW = new Date("2026-12-05T07:41:00Z"); // 14:41 in Bangkok

test("a time today is the clock alone; another day carries its date", () => {
  assert.equal(when("2026-12-05T07:32:00Z", TZ, NOW), "14:32");
  assert.equal(when("2026-12-04T07:32:00Z", TZ, NOW), "4 ธ.ค. 14:32");
});

test("the plant's day decides 'today', not UTC's", () => {
  // 23:30 UTC on the 4th is 06:30 on the 5th in Bangkok: today.
  assert.equal(when("2026-12-04T23:30:00Z", TZ, NOW), "06:30");
});

test("relative times for activity lists", () => {
  assert.equal(ago("2026-12-05T07:41:00Z", NOW), "เมื่อสักครู่");
  assert.equal(ago("2026-12-05T07:29:00Z", NOW), "12 นาทีที่แล้ว");
  assert.equal(ago("2026-12-05T04:41:00Z", NOW), "3 ชม.ที่แล้ว");
  assert.equal(ago("2026-12-03T07:41:00Z", NOW), "2 วันที่แล้ว");
});
