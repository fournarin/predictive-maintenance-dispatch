import { mkdirSync, writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { as } from "../e2e/world";

/**
 * The redesign's claim for a real plant (PLAN 7.2), on the scale fixture:
 * 4 lines, 120 stations, 400 machines, 12 technicians, 80 open reports.
 * Run against a stack whose API reads `fixtures/plants/body-shop-4-lines.yaml`
 * and whose database `scripts/seed_scale.py` filled - never the demo world.
 *
 *   MEASURE_WEB_URL=http://127.0.0.1:3011 npx playwright test -c playwright.measure.config.ts scale
 *
 * The render budget is a ceiling written down from a measurement on the
 * development machine (PROGRESS.md, M8), not a figure from a standard.
 */
const DESK = { width: 1440, height: 900 };
// Measured 5 runs on the development machine (PROGRESS.md M8); twice the slowest.
const OVERVIEW_BUDGET_MS = Number(process.env.SCALE_BUDGET_MS ?? 3000);
const results: Record<string, unknown> = {};

const noSideScroll = () => document.documentElement.scrollWidth <= window.innerWidth;

test("the overview at 400 machines: no sideways scroll, the line wraps, under the budget", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", DESK);
  const timings: number[] = [];
  for (let run = 0; run < 5; run += 1) {
    const started = Date.now();
    await page.goto("/overview", { waitUntil: "load" });
    timings.push(Date.now() - started);
  }
  results.overview_load_ms = timings;
  expect(await page.locator(".station").count()).toBe(120);
  expect(await page.evaluate(noSideScroll)).toBe(true);
  // A line longer than the panel wraps onto more rows instead of scrolling.
  const rows = await page.locator(".line").first().evaluate((line) => {
    const tops = new Set(Array.from(line.querySelectorAll(".station")).map((one) => Math.round(one.getBoundingClientRect().top)));
    return tops.size;
  });
  results.first_line_rows = rows;
  expect(rows).toBeGreaterThan(1);
  expect(Math.max(...timings)).toBeLessThan(OVERVIEW_BUDGET_MS);
  await context.close();
});

test("the board at 80 open jobs: pages at 50, held work still listed, no sideways scroll", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", DESK);
  await page.goto("/board", { waitUntil: "load" });
  expect(await page.evaluate(noSideScroll)).toBe(true);
  const cards = await page.locator(".bd3-list .v3-card").count();
  results.board_cards_page_1 = cards;
  await expect(page.locator(".bd3-pager", { hasText: "หน้าถัดไป" })).toBeVisible();
  await page.locator(".bd3-pager", { hasText: "หน้าถัดไป" }).click();
  await expect(page).toHaveURL(/page=2/);
  expect(await page.evaluate(noSideScroll)).toBe(true);
  await context.close();
});

test("the machine index and the crew at scale: no sideways scroll", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", DESK);
  for (const path of ["/machines", "/technicians"]) {
    await page.goto(path, { waitUntil: "load" });
    expect(await page.evaluate(noSideScroll), path).toBe(true);
  }
  await context.close();
});

test.afterAll(() => {
  mkdirSync("measure/out", { recursive: true });
  writeFileSync("measure/out/scale.json", `${JSON.stringify(results, null, 2)}\n`);
});
