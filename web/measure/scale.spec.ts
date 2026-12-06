import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { as } from "../e2e/world";

/**
 * The redesign's claim for a real plant (PLAN 7.2), on the scale fixture:
 * 4 lines, 120 stations, 400 machines, 12 technicians, 150 open reports.
 * Run against a stack whose API reads `fixtures/plants/body-shop-4-lines.yaml`
 * and whose database `scripts/seed_scale.py` filled - never the demo world.
 *
 *   MEASURE_WEB_URL=http://127.0.0.1:3011 npx playwright test -c playwright.measure.config.ts scale
 *
 * The render budget is a ceiling written down from a measurement on the
 * development machine (PROGRESS.md, M8), not a figure from a standard.
 */
const DESK = { width: 1440, height: 900 };
// Measured on the development machine (PROGRESS.md, M8): the median load is
// about 350 ms, with an occasional load past 2 s while the server is busy with
// another page. The ceiling is on the median - about three times what was
// measured - so one slow load is recorded, not failed.
const OVERVIEW_BUDGET_MS = Number(process.env.SCALE_BUDGET_MS ?? 1000);
const LOADS = 10;
const OUT = "measure/out/scale.json";

/** Written as each test goes: Playwright restarts the worker after a failure, so afterAll would lose them. */
function record(key: string, value: unknown): void {
  mkdirSync("measure/out", { recursive: true });
  const now = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as Record<string, unknown>) : {};
  writeFileSync(OUT, `${JSON.stringify({ ...now, [key]: value }, null, 2)}\n`);
}

const noSideScroll = () => document.documentElement.scrollWidth <= window.innerWidth;

test("the overview at 400 machines: no sideways scroll, the line wraps, under the budget", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", DESK);
  const timings: number[] = [];
  for (let run = 0; run < LOADS; run += 1) {
    const started = Date.now();
    await page.goto("/overview", { waitUntil: "load" });
    timings.push(Date.now() - started);
  }
  record("overview_load_ms", timings);
  expect(await page.locator(".station").count()).toBe(120);
  // Two health lists, each at most 50 rows however many machines there are.
  expect(await page.locator(".health-list li").count()).toBeLessThanOrEqual(100);
  expect(await page.evaluate(noSideScroll)).toBe(true);
  // A line longer than the panel wraps onto more rows instead of scrolling.
  const rows = await page.locator(".line").first().evaluate((line) => {
    const tops = new Set(Array.from(line.querySelectorAll(".station")).map((one) => Math.round(one.getBoundingClientRect().top)));
    return tops.size;
  });
  record("first_line_rows", rows);
  expect(rows).toBeGreaterThan(1);
  const median = [...timings].sort((a, b) => a - b)[Math.floor(timings.length / 2)]!;
  record("overview_median_ms", median);
  expect(median).toBeLessThan(OVERVIEW_BUDGET_MS);
  await context.close();
});

test("the board at 150 open jobs: pages at 50, held work still listed, no sideways scroll", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", DESK);
  await page.goto("/board", { waitUntil: "load" });
  expect(await page.evaluate(noSideScroll)).toBe(true);
  const cards = await page.locator(".bd3-list .v3-card").count();
  record("board_cards_page_1", cards);
  // Two piles of at most 50: waiting work, and work the system holds or the lead set aside.
  expect(cards).toBeLessThanOrEqual(100);
  const waiting = page.getByRole("navigation", { name: "หน้าของงานรอ" });
  const held = page.getByRole("navigation", { name: "หน้าของงานที่กันไว้และพักไว้" });
  // Whichever pile is longer than a page has its own pager; at this scale both are.
  await expect(held.getByRole("link", { name: "หน้าถัดไป" })).toBeVisible();
  if ((await waiting.count()) > 0) {
    await waiting.getByRole("link", { name: "หน้าถัดไป" }).click();
    await expect(page).toHaveURL(/[?&]page=2/);
  } else {
    await held.getByRole("link", { name: "หน้าถัดไป" }).click();
    await expect(page).toHaveURL(/hpage=2/);
  }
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
