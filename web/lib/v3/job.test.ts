import assert from "node:assert/strict";
import { test } from "node:test";

import { readJobTab, stepState } from "./job.ts";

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
  assert.equal(readJobTab("talk"), "talk");
});
