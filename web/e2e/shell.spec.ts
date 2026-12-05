import { expect, test } from "@playwright/test";

import { as } from "./world";

/**
 * The desk sidebar (ADR-147, PLAN M3): it collapses and expands from the
 * mouse and the keyboard, the choice survives a reload because the server
 * reads it (no flash of the wrong width), navigation follows the role, and
 * the synthetic-data label stays on screen in both widths. Nothing here
 * changes the world.
 */

const WIDE = { width: 1440, height: 900 };

test("the sidebar collapses, remembers it, and expands from the keyboard", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", WIDE);
  await page.goto("/board");
  const sidebar = page.locator("aside.v3-sidebar");
  const toggle = sidebar.locator("button.v3-side-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar.locator(".v3-sim")).toBeVisible();
  await expect(sidebar.getByRole("navigation", { name: "เมนูหลัก" })).toBeVisible();

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  // The width animates for 200 ms (DESIGN-SYSTEM 3), so it is polled.
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBeLessThan(80);
  // Collapsed, the synthetic label shrinks to a tag; it never leaves the screen.
  await expect(sidebar.locator(".v3-sim-dot")).toBeVisible();
  await expect(sidebar.locator(".v3-sim-dot")).toContainText("จำลอง");
  // Nothing on a desk is under 14 px (REQ-G-06), the label least of all.
  expect(await sidebar.locator(".v3-sim-dot").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);

  // The server read the cookie: the first paint after a reload is already narrow.
  await page.reload();
  await expect(page.locator("aside.v3-sidebar")).toHaveAttribute("data-state", "collapsed");
  await expect(page.locator("button.v3-side-toggle")).toHaveAttribute("aria-expanded", "false");

  await page.locator("button.v3-side-toggle").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("button.v3-side-toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("aside.v3-sidebar")).toHaveAttribute("data-state", "expanded");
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
  const opener = page.locator("button.v3-side-search");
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

test("navigation follows the role", async ({ browser }) => {
  const lead = await as(browser, "sup-1", WIDE);
  await lead.page.goto("/overview");
  const leadNav = lead.page.getByRole("navigation", { name: "เมนูหลัก" });
  await expect(leadNav.getByRole("link", { name: "ใบงาน" })).toBeVisible();
  await expect(leadNav.getByRole("link", { name: "ตรวจขั้นตอน" })).toHaveCount(0);
  await expect(leadNav.getByRole("link", { name: "ภาพรวม" })).toHaveAttribute("aria-current", "page");
  await lead.context.close();

  // A technician's screens are phone screens: no sidebar at all.
  const tech = await as(browser, "tech-1", { width: 390, height: 844 });
  await tech.page.goto("/work");
  await expect(tech.page.locator("aside.v3-sidebar")).toHaveCount(0);
  await tech.context.close();
});
