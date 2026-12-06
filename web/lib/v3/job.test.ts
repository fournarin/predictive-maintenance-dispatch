import assert from "node:assert/strict";
import { test } from "node:test";

import { jobSlots, readJobTab, stepState } from "./job.ts";

test("before starting: open is lit, start is the one press, the rest say why not", () => {
  const slots = jobSlots("assigned");
  assert.deepEqual(slots.filter((s) => s.current).map((s) => s.key), ["open"]);
  assert.equal(slots.find((s) => s.key === "work")!.does, "start");
  assert.ok(slots.find((s) => s.key === "done")!.disabledReason);
  assert.ok(slots.find((s) => s.key === "hand")!.disabledReason);
});

test("under way: working is lit, hand over and close open their screens", () => {
  const slots = jobSlots("in_progress");
  assert.deepEqual(slots.filter((s) => s.current).map((s) => s.key), ["work"]);
  assert.equal(slots.find((s) => s.key === "hand")!.does, "handover");
  assert.equal(slots.find((s) => s.key === "done")!.does, "close");
  for (const slot of slots) assert.ok(slot.current || slot.does || slot.disabledReason, slot.key);
});

test("steps: behind the bookmark is done, at it is current", () => {
  assert.equal(stepState(1, 3, true), "done");
  assert.equal(stepState(3, 3, true), "current");
  assert.equal(stepState(4, 3, true), "todo");
  assert.equal(stepState(1, null, false), "current");
  assert.equal(stepState(2, 5, false), "todo", "nothing is done before the job starts");
});

test("an unknown tab is the details", () => {
  assert.equal(readJobTab("x"), "details");
  assert.equal(readJobTab("history"), "history");
});
