import { mkdirSync, writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { MACHINE, type Scan, as, axe, fileDraft, workingJob } from "./world";

/**
 * An axe-core scan of every screen of the second frontend (ADR-144), first in
 * the run so it sees the world before the flows change it. Serious and
 * critical violations fail the test; the rest are recorded in
 * test-results/axe.json for docs/results/e2e.md. axe tests what a machine can:
 * keyboard order, zoom, greyscale and screen-reader sense are not claimed.
 */

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1280, height: 800 };
const found: Record<string, Scan> = {};

async function scan(name: string, page: import("@playwright/test").Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  const scanned = await axe(page);
  found[name] = scanned;
  expect(scanned.passed, `${name}: axe ran no rules`).toBeGreaterThan(0);
  const bad = scanned.violations.filter((one) => one.impact === "serious" || one.impact === "critical");
  expect.soft(bad, `${name}: ${bad.map((one) => `${one.id} (${one.nodes})`).join(", ")}`).toEqual([]);
}

test.afterAll(() => {
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/axe.json", JSON.stringify(found, null, 1));
});

test("sign-in", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: PHONE })).newPage();
  await page.goto("/sign-in");
  await scan("sign-in@390", page);
});

test("component catalogue", async ({ browser }) => {
  // The third-generation tokens and components outside any screen (ADR-147).
  const page = await (await browser.newContext({ viewport: DESK })).newPage();
  await page.goto("/ui");
  await scan("ui@1280", page);
});

test("operator report", async ({ browser }) => {
  const { context, page } = await as(browser, "op-1", PHONE);
  await page.goto("/report");
  await scan("report-stations@390", page);
  await page.goto(`/report?machine=${MACHINE}`);
  await scan("report-form@390", page);
  await context.close();
});

test("shift lead board", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", DESK);
  await page.goto("/board");
  await scan("board@1280", page);
  await page.goto("/board?pane=playbook");
  await scan("board-playbook@1280", page);
  await page.goto("/board?view=crew");
  await scan("board-crew@1280", page);
  await context.close();
  const phone = await as(browser, "sup-1", PHONE);
  await phone.page.goto("/board");
  await scan("board@390", phone.page);
  await phone.context.close();
});

test("the control room, light and dark", async ({ browser }) => {
  for (const [name, viewport] of [["overview@1280", DESK], ["overview@390", PHONE]] as const) {
    const { context, page } = await as(browser, "sup-1", viewport);
    await page.goto("/overview");
    await scan(name, page);
    // A phone keeps the switch in the account's own panel: the clock needs the bar.
    if (viewport === PHONE) await page.locator(".v3-top-me > summary").click();
    await page.getByRole("button", { name: "สลับโหมดมืดและสว่าง" }).filter({ visible: true }).click();
    await scan(`${name}-dark`, page);
    await context.close();
  }
});

test("engineer review", async ({ browser }) => {
  const { context, page } = await as(browser, "eng-1", DESK);
  await page.goto("/review");
  await scan("review-queue@1280", page);
  await page.goto(`/review/${fileDraft().id}`);
  await scan("review-draft@1280", page);
  await context.close();
});

test("machine and crew pages", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", DESK);
  await page.goto("/machines");
  await scan("machines@1280", page);
  await page.goto(`/machines/${MACHINE}`);
  await scan("machine@1280", page);
  await page.goto(`/machines/${MACHINE}?tab=rules`);
  await scan("machine-rules@1280", page);
  await page.goto("/technicians");
  await scan("technicians@1280", page);
  for (const section of ["plant", "rules", "policy"]) {
    await page.goto(`/settings/${section}`);
    await scan(`settings-${section}@1280`, page);
  }
  await context.close();
});

test("engineer pages", async ({ browser }) => {
  // Gaps, loops and notes in the library table pattern (PLAN M10); a supervisor may read all three.
  const { context, page } = await as(browser, "sup-1", DESK);
  for (const path of ["/gaps", "/loops", "/notes"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await scan(`${path.slice(1)}@1280`, page);
  }
  await context.close();
});

test("engineer gaps with the draft form", async ({ browser }) => {
  // Only an engineer is offered the draft request; open every one so axe sees the form.
  const { context, page } = await as(browser, "eng-1", DESK);
  await page.goto("/gaps");
  for (const summary of await page.locator("summary.v3-draft-summary").all()) await summary.click();
  await scan("gaps-engineer@1280", page);
  await context.close();
});

test("technician screens", async ({ browser }) => {
  const { ref, user } = workingJob();
  const { context, page } = await as(browser, user, PHONE);
  await page.goto("/work");
  await scan("tech-job@390", page);
  await page.goto(`/work/${ref}/steps`);
  await scan("tech-step@390", page);
  await page.goto(`/work/${ref}/steps?step=1`);
  const manual = await page.locator("a.mref").first().getAttribute("href");
  if (manual) {
    await page.goto(manual);
    await scan("tech-manual@390", page);
  }
  await page.goto(`/work/${ref}/close?reached=1`);
  await scan("tech-close@390", page);
  await page.goto(`/work/${ref}/handover?reached=1`);
  await scan("tech-handover@390", page);
  await context.close();
});
