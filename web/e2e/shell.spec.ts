import { expect, test } from "@playwright/test";

import { as } from "./world";

/**
 * The bar over every desk screen (ADR-158): navigation follows the role, the
 * synthetic-data label stays on screen at every width, the theme somebody
 * chose is there on the next first paint, and a page that loses the system
 * says so instead of vanishing. Nothing here changes the world.
 */

const WIDE = { width: 1440, height: 900 };

test("the theme is remembered, and the first paint already has it", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", WIDE);
  await page.goto("/board");
  const root = page.locator("html");
  await page.getByRole("button", { name: "สลับโหมดมืดและสว่าง" }).click();
  const chosen = await root.getAttribute("data-theme");
  expect(["light", "dark"]).toContain(chosen);
  // Read from the server's own HTML, before any script could set it.
  const html = await (await context.request.get(page.url())).text();
  expect(html).toContain(`data-theme="${chosen}"`);
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", chosen!);
  await context.close();
});

test("the synthetic-data label is on screen at every width", async ({ browser }) => {
  for (const viewport of [WIDE, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    const { context, page } = await as(browser, "sup-1", viewport);
    await page.goto("/overview");
    const label = page.locator(".v3-sim-tag");
    await expect(label).toBeInViewport();
    await expect(label).toContainText("จำลอง");
    // Nothing on a desk is under 14 px (REQ-G-06), the label least of all.
    expect(await label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
    await context.close();
  }
});

test("a page that loses the system stays, and says it is old", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", WIDE);
  await page.clock.install();
  await page.goto("/overview");
  await expect(page.locator(".v3-stale")).toBeHidden();
  await page.waitForLoadState("networkidle"); // hydrated, so the page's own timer is on the clock
  await page.route("**/up", (route) => route.fulfill({ status: 503 }));
  await page.clock.runFor(61_000);
  await expect(page.locator(".v3-stale")).toBeVisible();
  await expect(page.locator(".fp")).toBeVisible();
  await page.unroute("**/up");
  await page.clock.runFor(61_000);
  await expect(page.locator(".v3-stale")).toBeHidden();
  await context.close();
});

test("search opens with Ctrl+K, filters, and closes with Escape", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", WIDE);
  await page.goto("/board");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "ค้นหา" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox").fill("ภาพรวม");
  await expect(dialog.getByRole("link", { name: "ภาพรวม" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Opened from the search button, closing puts focus back on it.
  const opener = page.locator("button.v3-top-search");
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox")).toBeFocused();
  // Tab stays inside the dialog.
  for (let i = 0; i < 12; i += 1) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await context.close();
});

test("a shift lead opens the app on the floor, and navigation follows the role", async ({ browser }) => {
  const lead = await as(browser, "sup-1", WIDE);
  await lead.page.goto("/");
  await lead.page.waitForURL(/\/overview/);
  const leadNav = lead.page.getByRole("navigation", { name: "เมนูหลัก" });
  await expect(leadNav.getByRole("link", { name: "ใบงาน" })).toBeVisible();
  await expect(leadNav.getByRole("link", { name: "ตรวจขั้นตอน" })).toHaveCount(0);
  await expect(leadNav.getByRole("link", { name: "ภาพรวม" })).toHaveAttribute("aria-current", "page");
  await lead.context.close();

  // A technician's screens are phone screens: no desk bar at all.
  const tech = await as(browser, "tech-1", { width: 390, height: 844 });
  await tech.page.goto("/work");
  await expect(tech.page.locator("header.v3-top")).toHaveCount(0);
  await tech.context.close();
});
