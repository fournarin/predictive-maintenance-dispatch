import assert from "node:assert/strict";
import { test } from "node:test";

import { frame, near, path, stretches } from "./signal.ts";

const T = Date.parse("2026-12-23T12:00:00Z");
const HOUR = 3_600_000;
const trend = (values: (number | null)[], eta: number | null = null, give = 60) => ({
  metric_name: "m",
  metric_title: null,
  unit: null,
  comparison: "above",
  threshold: 85,
  points: values.map((v, i) => ({ t: new Date(T + i * HOUR).toISOString(), v })),
  eta: null,
  eta_on_chart: eta === null ? null : new Date(T + eta * HOUR).toISOString(),
  eta_confidence_minutes: eta === null ? null : give,
});

test("the limit is on the chart even when every reading is under it", () => {
  const view = frame(trend([60, 61, 62]), 24 * HOUR);
  assert.ok(view.limit > 0 && view.limit < 100);
  assert.ok(view.y(62) > view.limit, "a lower value is drawn lower");
  assert.equal(view.band, null);
});

test("a silent stretch is a gap, not a line across it", () => {
  assert.equal(path(frame(trend([60, null, 62]), 24 * HOUR)).match(/M/g)?.length, 2);
});

test("a forecast is a band after the last reading, clipped to the chart", () => {
  const view = frame(trend([70, 75, 80], 4, 120), 24 * HOUR);
  assert.ok(view.band);
  assert.ok(view.band!.x >= view.x(T + 2 * HOUR));
  assert.ok(view.band!.x + view.band!.width <= 1000.001);
});

test("pointing between two readings gives the nearer one", () => {
  const view = frame(trend([60, null, 62]), 24 * HOUR);
  assert.equal(near(view.points, T + 1.6 * HOUR)?.v, 62);
});

test("a yes/no signal is held until the next reading, and a gap ends it", () => {
  const got = stretches(frame(trend([1, 1, 0, null, 1]), 24 * HOUR), (v) => v < 1);
  assert.deepEqual(got.map((one) => [(one.from - T) / HOUR, (one.to - T) / HOUR, one.bad]), [[0, 2, false], [2, 3, true], [4, 4, false]]);
});

test("a change known to the reading is drawn there and not at its bucket's start", () => {
  const got = stretches(frame({ ...trend([1, 1, 0]), unit: "bool" }, 24 * HOUR), (v) => v < 1, T + 2.4 * HOUR);
  assert.deepEqual(got.map((one) => [(one.from - T) / HOUR, (one.to - T) / HOUR]), [[0, 2.4], [2.4, 3]]);
});

test("the hours marked are the plant's own", () => {
  const readings = trend(Array.from({ length: 25 }, () => 60));
  const hours = frame(readings, 24 * HOUR, 7 * HOUR).ticks.map((t) => new Date(t + 7 * HOUR).getUTCHours());
  assert.ok(hours.includes(0), "midnight in Bangkok is one of them");
  assert.ok(hours.every((one) => one % 4 === 0));
});
