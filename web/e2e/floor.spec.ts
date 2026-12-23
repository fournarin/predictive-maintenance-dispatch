import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { CONFIG, as, one, workingJob } from "./world";

/**
 * The machine and crew pages (PLAN M9), read-only. The history count is checked
 * against the database the stack runs on and a threshold against rules.yaml;
 * the rest checks that what nothing records (run hours, breaks, an assign
 * button) is not drawn.
 */

test("the machine list opens one machine, with its open job and its rules", async ({ browser }) => {
  const { ref } = workingJob();
  const machine = one(`SELECT machine_id FROM work_order WHERE work_order_ref = '${ref}'`);
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/machines");
  // One line at a time, so the machine's own line is opened first.
  const row = page.getByRole("link", { name: machine, exact: true });
  const lines = page.getByRole("link", { name: /^สาย / });
  for (let i = 0; (await row.count()) === 0 && i < (await lines.count()); i += 1) {
    const to = (await lines.nth(i).getAttribute("href"))!;
    await page.goto(new URL(to, page.url()).toString());
  }
  await row.first().click();
  await page.waitForURL(new RegExp(`/machines/${machine}$`));
  await expect(page.locator("h1")).toContainText(machine);
  await expect(page.getByRole("region", { name: "ใบงานที่เปิดอยู่" })).toContainText(ref);
  // History: the closed jobs the database holds for this machine, at most ten.
  const closed = Number(one(`SELECT count(*) FROM work_order WHERE machine_id = '${machine}' AND status = 'closed'`));
  await page.getByRole("link", { name: /ประวัติงาน/ }).first().click();
  if (closed === 0) await expect(page.locator("body")).toContainText("ยังไม่มีงานที่ปิดแล้วบนเครื่องนี้");
  else await expect(page.locator(".fl3-table tbody tr")).toHaveCount(Math.min(closed, 10));
  // Rules: the threshold is the one rules.yaml sets, not one the page chose.
  await page.getByRole("link", { name: /กฎและเกณฑ์/ }).click();
  await expect(page).toHaveURL(/tab=rules/);
  // The page header names the model (plant.yaml), so the rule applies only to an R-2000iC.
  const model = await page.locator("h1").locator("xpath=ancestor::header[1]").innerText();
  const rules = readFileSync(join(CONFIG, "rules.yaml"), "utf8");
  const block = rules.split("- rule_id: ").find((one) => one.startsWith("R-motor-temp-high\n"));
  const threshold = block?.match(/threshold: ([0-9.]+)/)?.[1];
  expect(threshold).toBeTruthy();
  if (model.includes("R-2000iC")) {
    await expect(page.locator("tr", { hasText: "R-motor-temp-high" })).toContainText(String(Number(threshold)));
  }
  // One row per rule rules.yaml writes for this machine's model, whichever machine the seed put the job on.
  const forModel = rules.split("- rule_id: ").filter((one) => /machine_model: (\S+)/.exec(one)?.[1] && model.includes(/machine_model: (\S+)/.exec(one)![1]!)).length;
  expect(forModel).toBeGreaterThan(0);
  await expect(page.locator(".fl3-table tbody tr")).toHaveCount(forModel);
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

test("the machine on a job opens the machine's page", async ({ browser }) => {
  const { ref } = workingJob();
  const machine = one(`SELECT machine_id FROM work_order WHERE work_order_ref = '${ref}'`);
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto(`/board?tab=active&wo=${ref}`);
  await page.locator(`main a[href="/machines/${machine}"]`).first().click();
  await page.waitForURL(new RegExp(`/machines/${machine}$`));
  await context.close();
});

test("a technician is not shown the desk's machine page", async ({ browser }) => {
  const { context, page } = await as(browser, "tech-1", { width: 390, height: 844 });
  await page.goto("/machines");
  await expect(page.locator("body")).toContainText("หัวหน้ากะและวิศวกร");
  await context.close();
});
