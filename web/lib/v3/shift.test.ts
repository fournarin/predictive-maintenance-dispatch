import assert from "node:assert/strict";
import { test } from "node:test";

import { freeAt, lay, spell, ticks } from "./shift.ts";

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

test("a job past its estimate runs to now, and with nothing to say what is left the next waits its whole estimate", () => {
  assert.deepEqual(spans(lay([job("now", 20, 10), job("offered", 30)], T, END, NOW)), [[10, 60], [80, 110]]);
});

test("a job past its estimate and on an early step leaves room for the steps it has not done", () => {
  const late = { ...job("now", 20, 10), step: 2, steps: 10, left_minutes: 18 };
  const [running, next] = lay([late, job("offered", 30)], T, END, NOW);
  assert.deepEqual(spans([running!, next!]), [[10, 60], [78, 108]]);
  assert.deepEqual(running!.late, { more: 18 * MIN, step: 2, steps: 10 });
  // Inside its estimate it is drawn to what the round counts as left.
  const [slow] = lay([{ ...job("now", 60, 10), step: 2, steps: 10, left_minutes: 54 }], T, END, NOW);
  assert.equal(slow!.late, undefined);
  assert.deepEqual(spans([slow!]), [[10, 114]]);
});

test("a free person's next job starts now, and nothing is drawn outside the shift", () => {
  assert.deepEqual(spans(lay([job("done", 20, -15, 25), job("offered", 30)], T, END, NOW)), [[0, 25], [60, 90]]);
  assert.deepEqual(spans(lay([job("offered", 900)], T, END, NOW)), [[60, 480]]);
});

const HOUR = 60 * MIN;

test("a tick on the shift's own hours, every second one over a long stretch", () => {
  assert.deepEqual(ticks(T, END), [0, 2, 4, 6].map((one) => T + one * HOUR));
  assert.deepEqual(ticks(T + 30 * MIN, T + 210 * MIN, T), [1, 2, 3].map((one) => T + one * HOUR));
});

test("the chart shows what is under way to what is laid out, three hours at least, inside the shift", () => {
  assert.deepEqual(spell(T, END, T + 10 * MIN), { start: T, end: T + 3 * HOUR });
  assert.deepEqual(spell(T, END, T + 90 * MIN), { start: T + 60 * MIN, end: T + 240 * MIN });
  // A job that began earlier, and one laid out late, are both in it.
  assert.deepEqual(spell(T, END, T + 90 * MIN, T + 20 * MIN, T + 300 * MIN), { start: T + 20 * MIN, end: T + 315 * MIN });
  // Near the shift's end it looks further back instead of past it.
  assert.deepEqual(spell(T, END, T + 460 * MIN), { start: T + 300 * MIN, end: END });
  assert.deepEqual(spell(T, T + 2 * HOUR, T), { start: T, end: T + 2 * HOUR });
});

test("a job past its estimate gives no new time", () => {
  assert.equal(freeAt(NOW, NOW, "Asia/Bangkok"), "เกินเวลาที่ประเมินไว้");
  assert.match(freeAt(NOW + 5 * MIN, NOW, "Asia/Bangkok"), /^ว่างราว \d\d:\d\d$/);
});
