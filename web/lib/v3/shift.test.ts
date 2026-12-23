import assert from "node:assert/strict";
import { test } from "node:test";

import { lay, ticks } from "./shift.ts";

const T = Date.parse("2026-12-23T15:00:00Z");
const MIN = 60_000;
const END = T + 480 * MIN;
const NOW = T + 60 * MIN;
const job = (state: "done" | "now" | "held" | "offered", minutes: number, from?: number, to?: number) => ({
  ref: `${state}-${minutes}`,
  machine_id: "MC-1",
  title: "x",
  state,
  started_at: from === undefined ? null : new Date(T + from * MIN).toISOString(),
  ended_at: to === undefined ? null : new Date(T + to * MIN).toISOString(),
  estimated_minutes: minutes,
});
const spans = (bars: { from: number; until: number }[]) => bars.map((one) => [(one.from - T) / MIN, (one.until - T) / MIN]);

test("a job offered to somebody mid-job starts when that job is due to end", () => {
  assert.deepEqual(spans(lay([job("now", 45, 30), job("offered", 90)], T, END, NOW)), [[30, 75], [75, 165]]);
});

test("a job past its estimate runs to now, never into the past", () => {
  assert.deepEqual(spans(lay([job("now", 20, 10), job("offered", 30)], T, END, NOW)), [[10, 60], [60, 90]]);
});

test("a free person's next job starts now, and nothing is drawn outside the shift", () => {
  assert.deepEqual(spans(lay([job("done", 20, -15, 25), job("offered", 30)], T, END, NOW)), [[0, 25], [60, 90]]);
  assert.deepEqual(spans(lay([job("offered", 900)], T, END, NOW)), [[60, 480]]);
});

test("a tick every two hours", () => {
  assert.equal(ticks(T, END).length, 4);
});
