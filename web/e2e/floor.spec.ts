import { expect, test } from "@playwright/test";

import { as, one, workingJob } from "./world";

/**
 * The machine and crew pages (PLAN M9), read-only: what they show is checked
 * against the database the stack runs on, so a page drawing invented figures
 * would fail here.
 */

test("the machine list opens one machine, with its open job and its rules", async ({ browser }) => {
  const { ref } = workingJob();
  const machine = one(`SELECT machine_id FROM work_order WHERE work_order_ref = '${ref}'`);
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/machines");
  await page.getByRole("link", { name: machine, exact: true }).first().click();
  await page.waitForURL(new RegExp(`/machines/${machine}$`));
  await expect(page.locator("h1")).toContainText(machine);
  await expect(page.getByRole("region", { name: "ใบงานที่เปิดอยู่" })).toContainText(ref);
  await page.getByRole("link", { name: /กฎและเกณฑ์/ }).click();
  await expect(page.locator(".fl3-table tbody tr").first()).toBeVisible();
  expect(await page.locator(".fl3-table tbody tr").count()).toBeGreaterThan(0);
  // Nothing records run hours or a trend, so neither is drawn (DATA-MAP 6).
  await expect(page.locator("body")).not.toContainText("ทำงานมาแล้ว");
  await context.close();
});

test("the crew list says who is working from an open stretch of work", async ({ browser }) => {
  const { user } = workingJob();
  const name = one(`SELECT display_name FROM account WHERE user_id = '${user}'`);
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/technicians");
  const row = page.locator("tr", { hasText: name });
  await expect(row).toContainText("กำลังทำ");
  await row.getByRole("link", { name }).click();
  await expect(page.getByRole("complementary", { name: `ช่าง ${name}` })).toContainText("ตอนนี้");
  // No break state, no load percentage, no assign button (DATA-MAP 7, ADR-071).
  await expect(page.locator("body")).not.toContainText("พักเบรก");
  await expect(page.getByRole("button", { name: "มอบงาน" })).toHaveCount(0);
  await context.close();
});

test("a technician is not shown the desk's machine page", async ({ browser }) => {
  const { context, page } = await as(browser, "tech-1", { width: 390, height: 844 });
  await page.goto("/machines");
  await expect(page.locator("body")).toContainText("หัวหน้ากะและวิศวกร");
  await context.close();
});
