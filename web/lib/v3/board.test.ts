import assert from "node:assert/strict";
import { test } from "node:test";

import { dueLabel, matches, paginate, readTab, slots } from "./board.ts";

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

test("one status is lit; the lead cannot press the technician's buttons", () => {
  const proposal = slots("proposal");
  assert.deepEqual(proposal.filter((s) => s.current).map((s) => s.key), ["open"]);
  assert.equal(proposal.find((s) => s.key === "hold")!.action, "aside");
  for (const kind of ["proposal", "held", "aside", "unassigned"] as const) {
    const work = slots(kind).find((s) => s.key === "work")!;
    assert.ok(work.disabledReason, `${kind}: starting is the technician's`);
  }
  assert.equal(slots("active", "in_progress").find((s) => s.current)!.key, "work");
  assert.equal(slots("active", "handed_over").find((s) => s.current)!.label, "ส่งต่อรอคนรับ");
  assert.equal(slots("finished").find((s) => s.current)!.key, "done");
  for (const kind of ["proposal", "unassigned", "held", "aside", "active", "finished"] as const) {
    for (const slot of slots(kind)) assert.ok(slot.current || slot.disabledReason || slot.action, `${kind}/${slot.key} is neither lit, pressable nor explained`);
  }
});

test("due: now for a fault, before the ETA for a forecast", () => {
  const now = new Date("2026-12-05T07:41:00Z");
  assert.equal(dueLabel(detected, "Asia/Bangkok", now), "ตอนนี้");
  assert.equal(dueLabel({ ...predicted, eta: "2026-12-05T09:20:00Z" }, "Asia/Bangkok", now), "ก่อน 16:20");
  assert.equal(dueLabel({ ...predicted, eta: "2026-12-05T07:00:00Z" }, "Asia/Bangkok", now), "เลยเวลาที่คาด");
  assert.equal(dueLabel(pm, "Asia/Bangkok", now), null);
});

test("an unknown tab is the to-do pile", () => {
  assert.equal(readTab("nope"), "todo");
  assert.equal(readTab("done"), "done");
});
