import assert from "node:assert/strict";
import { test } from "node:test";

import { TABS } from "../screens.ts";
import { isCurrent, navFor, offers } from "./nav.ts";

test("every route a role's tabs offer is in its sidebar too", () => {
  for (const [role, tabs] of Object.entries(TABS)) {
    for (const tab of tabs) {
      assert.ok(offers(role as keyof typeof TABS, tab.href), `${role} is missing ${tab.href}`);
    }
  }
});

test("a technician never sees the engineer's or the shift lead's screens", () => {
  const hrefs = navFor("technician").flatMap((g) => g.items.map((i) => i.href));
  for (const desk of ["/board", "/review", "/gaps", "/loops", "/notes", "/overview"]) {
    assert.ok(!hrefs.includes(desk), desk);
  }
});

test("an operator sees only the report (PLAN section 7)", () => {
  assert.deepEqual(
    navFor("operator").flatMap((g) => g.items.map((i) => i.href)),
    ["/report"],
  );
});

test("a page under a route marks that route current", () => {
  assert.ok(isCurrent("/review", "/review/12"));
  assert.ok(isCurrent("/machines", "/machines/MC-001"));
  assert.ok(!isCurrent("/work", "/workers"));
});
