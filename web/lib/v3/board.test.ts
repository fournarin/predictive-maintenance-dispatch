import assert from "node:assert/strict";
import { test } from "node:test";

import { dueLabel, matches, paginate, readTab, stateOf } from "./board.ts";

const detected = { severity: "high", finding_kind: "detected", origin: "condition" } as const;
const predicted = { severity: "critical", finding_kind: "predicted", origin: "condition" } as const;
const pm = { severity: "low", finding_kind: null, origin: "scheduled" } as const;

test("priority chips: a forecast is never 'urgent', PM is its own pile", () => {
  assert.ok(matches("urgent", detected));
  assert.ok(!matches("urgent", predicted));
  assert.ok(matches("predicted", predicted));
  assert.ok(matches("pm", pm) && !matches("urgent", pm));
  assert.ok(matches("all", null) && !matches("urgent", null));
});

test("a long list pages at 50 and says where it is", () => {
  const rows = Array.from({ length: 123 }, (_, i) => i);
  const second = paginate(rows, 2);
  assert.deepEqual([second.from, second.to, second.total, second.pages], [51, 100, 123, 3]);
  assert.equal(second.rows.length, 50);
  assert.equal(paginate(rows, 99).page, 1, "a page that is not there falls back to the first");
  assert.deepEqual([paginate([], 1).from, paginate([], 1).to], [0, 0]);
});

test("every pile has a state, and says who moves it on when the lead cannot", () => {
  assert.equal(stateOf("proposal").note, null, "the buttons beside it say what the lead can do");
  assert.equal(stateOf("active", "in_progress").label, "กำลังซ่อม");
  assert.equal(stateOf("active", "handed_over").label, "ส่งต่อ รอคนรับ");
  for (const status of ["assigned", "in_progress", "handed_over"]) assert.match(stateOf("active", status).note!, /มือถือ/);
});

test("due: over the limit for a fault, how far off for a forecast", () => {
  const now = new Date("2026-12-05T07:41:00Z");
  assert.equal(dueLabel(detected, now), "เกินเกณฑ์แล้ว");
  assert.equal(dueLabel({ ...predicted, eta: "2026-12-05T09:20:00Z" }, now), "อีกราว 99 นาที");
  assert.equal(dueLabel({ ...predicted, eta: "2026-12-05T20:41:00Z" }, now), "อีกราว 13 ชม.");
  assert.equal(dueLabel({ ...predicted, eta: "2026-12-05T07:00:00Z" }, now), "เลยเวลาที่คาด");
  assert.equal(dueLabel(pm, now), null);
});

test("an unknown tab is the to-do pile", () => {
  assert.equal(readTab("nope"), "todo");
  assert.equal(readTab("done"), "done");
});
