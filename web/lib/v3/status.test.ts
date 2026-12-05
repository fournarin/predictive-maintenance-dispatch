import assert from "node:assert/strict";
import { test } from "node:test";

import { priorityPill, statusPill } from "./status.ts";

test("each order state has one fixed tone", () => {
  assert.deepEqual(statusPill("in_progress"), { label: "กำลังทำ", tone: "primary" });
  assert.deepEqual(statusPill("closed"), { label: "เสร็จ", tone: "ok" });
  assert.equal(statusPill("handed_over").tone, "warn");
});

test("an unknown state shows its code rather than a guess", () => {
  assert.deepEqual(statusPill("frozen"), { label: "frozen", tone: "neutral" });
});

test("a predicted job is amber whatever its severity (ADR-020)", () => {
  assert.equal(priorityPill({ severity: "critical", finding_kind: "predicted" }).tone, "warn");
  assert.equal(priorityPill({ severity: "high", finding_kind: "detected" }).tone, "danger");
  assert.equal(priorityPill({ severity: "low", origin: "condition" }).tone, "neutral");
});

test("scheduled work is PM blue", () => {
  assert.deepEqual(priorityPill({ severity: "low", origin: "scheduled" }), { label: "PM", tone: "pm" });
});
