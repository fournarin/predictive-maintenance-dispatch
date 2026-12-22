import assert from "node:assert/strict";
import { test } from "node:test";

import { chart } from "./spark.ts";

test("an unbroken series is one run", () => {
  const c = chart(
    [
      { t: 0, v: 1 },
      { t: 1, v: 2 },
      { t: 2, v: 3 },
    ],
    102,
    22,
  );
  assert.equal(c.runs.length, 1);
  assert.equal(c.runs[0], "M2 20 L51 11 L100 2");
});

test("a missing reading breaks the line instead of bridging it", () => {
  const c = chart(
    [
      { t: 0, v: 1 },
      { t: 1, v: null },
      { t: 2, v: 3 },
      { t: 3, v: 2 },
    ],
    100,
    20,
  );
  assert.equal(c.runs.length, 2);
  assert.ok(c.runs[0]!.startsWith("M") && !c.runs[0]!.includes("L"));
});

test("a reading alone between two gaps is a dot, since a bare move draws nothing", () => {
  const c = chart(
    [
      { t: 0, v: 1 },
      { t: 1, v: null },
      { t: 2, v: 3 },
      { t: 3, v: 2 },
    ],
    100,
    20,
  );
  assert.equal(c.dots.length, 1);
  assert.deepEqual(c.dots[0], [2, 18]);
});

test("a line of two readings or more has no dot", () => {
  assert.deepEqual(chart([{ t: 0, v: 1 }, { t: 1, v: 2 }], 100, 20).dots, []);
});

test("a long silence breaks the line too", () => {
  const c = chart(
    [
      { t: 0, v: 1 },
      { t: 60, v: 1 },
      { t: 600, v: 2 },
    ],
    100,
    20,
    { maxGap: 120 },
  );
  assert.equal(c.runs.length, 2);
});

test("the scale includes the threshold, so its line is on the chart", () => {
  const c = chart(
    [
      { t: 0, v: 10 },
      { t: 1, v: 12 },
    ],
    100,
    20,
    { threshold: 20 },
  );
  assert.equal(c.max, 20);
  assert.equal(c.thresholdY, 2);
});

test("nothing to draw draws nothing", () => {
  assert.deepEqual(chart([], 100, 20).runs, []);
  assert.deepEqual(chart([{ t: 0, v: null }], 100, 20).runs, []);
});

test("a forecast band widens the axis to its far end and sits where its times fall", () => {
  const c = chart(
    [
      { t: 0, v: 1 },
      { t: 100, v: 2 },
    ],
    204,
    20,
    { threshold: 3, band: { from: 150, to: 200 } },
  );
  // Without the band the last reading is at the right edge; with it, halfway.
  assert.equal(c.runs[0], "M2 18 L102 10");
  assert.deepEqual(c.bandX, [152, 202]);
});

test("no band asked for is no band drawn", () => {
  const c = chart([{ t: 0, v: 1 }, { t: 1, v: 2 }], 100, 20);
  assert.equal(c.bandX, null);
});
