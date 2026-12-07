import assert from "node:assert/strict";
import { test } from "node:test";

import { mapLimit } from "./limit.ts";

test("keeps order and never runs more than the limit at once", async () => {
  let running = 0;
  let most = 0;
  const out = await mapLimit([5, 1, 4, 2, 3, 0], 2, async (n) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((done) => setTimeout(done, n));
    running -= 1;
    return n * 10;
  });
  assert.deepEqual(out, [50, 10, 40, 20, 30, 0]);
  assert.equal(most, 2);
});

test("an empty list is an empty answer", async () => {
  assert.deepEqual(await mapLimit([], 4, async () => 1), []);
});
