import assert from "node:assert/strict";
import { test } from "node:test";

import { crewState, intervalText } from "./crew.ts";

test("working is an open stretch of work, not just holding a job", () => {
  assert.equal(crewState({ on_shift: true, holding: [{ working_since: "2026-12-05T07:00:00Z" }] }), "working");
  assert.equal(crewState({ on_shift: true, holding: [{ working_since: null }] }), "holding");
  assert.equal(crewState({ on_shift: true, holding: [] }), "free");
  assert.equal(crewState({ on_shift: false, holding: [] }), "off");
});

test("PM intervals read in the unit a person would say", () => {
  assert.equal(intervalText(8), "ทุก 8 ชม.");
  assert.equal(intervalText(24 * 30), "ทุก 30 วัน");
  assert.equal(intervalText(8000), "ทุก 47.6 สัปดาห์");
});
