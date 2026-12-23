import { expect, test } from "@playwright/test";

import { as, one, workingJob } from "./world";

/**
 * The shift lead's board (ADR-141, third-generation look ADR-147): confirm the
 * job the board puts first, then set the next one aside with a reason. Each
 * tap is checked in the database as well as on the screen: the board
 * redrawing is not the same thing as the order being assigned.
 */

test("the lead confirms the top job, and sets the next aside with a reason", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/board");

  // The first card is selected, and its one primary button confirms it.
  const confirm = page.locator(".bd3-acts form:has(button.bd3-confirm)");
  const top = await confirm.locator("input[name=ref]").inputValue();
  await expect(page.locator(`.bd3-card.selected[href*="${top}"]`)).toBeVisible();
  await expect(confirm.locator("button")).toContainText("ยืนยันให้");
  // One primary button on the page, and what waiting costs beside it (ADR-157).
  await expect(page.locator(".btn.primary")).toHaveCount(1);
  await expect(page.locator(".bd3-ask")).toContainText(/สายเสียราว \d+ คัน|ผังสายยังบอกไม่ได้/);
  await confirm.locator("button").click();
  await page.waitForURL(/confirmed=/);
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${top}'`)).toBe("assigned");
  await expect(page.locator(".bd3-callout.ok")).toContainText("ยืนยัน");
  await expect(page.locator(".bd3-acts form:has(button.bd3-confirm) input[name=ref]")).not.toHaveValue(top);

  const next = await page.locator(".bd3-acts form:has(button.bd3-confirm) input[name=ref]").inputValue();
  const reason = `e2e: รอหยุดสายตอนพักเที่ยง ${Date.now()}`;
  await page.locator(".bd3-ask").getByRole("link", { name: "พักไว้ก่อน" }).click();
  const aside = page.locator(".bd3-ask form.aside");
  await aside.locator("textarea[name=reason]").fill(reason);
  await aside.locator("button[type=submit]").click();
  await page.waitForURL(/rejected=/);

  expect(one(`SELECT state || '|' || reason FROM dispatch_proposal WHERE work_order_ref = '${next}' AND reason IS NOT NULL ORDER BY decided_at DESC LIMIT 1`)).toBe(`rejected|${reason}`);
  // Back in the queue, not dropped: the next round may offer it again.
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${next}'`)).toBe("queued");
  // Set aside is listed, with its reason, under its own heading.
  await expect(page.locator(".bd3-group[aria-label='คุณพักไว้']")).toContainText(reason);
  await context.close();
});

test("a job under way offers the lead nothing to press, and says who moves it on", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/board?tab=active");
  await expect(page.locator(".bd3-ask")).toContainText("ช่างปิดงานเองจากมือถือ");
  await expect(page.locator(".bd3-ask button, .btn.primary")).toHaveCount(0);
  await context.close();
});

test("who is free is the same on the board, the crew list and the overview", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/board?view=crew");
  const said = await page.locator("#crew-h").innerText();
  const free = Number(/ว่าง (\d+) จาก/.exec(said)![1]);
  await expect(page.locator(".bd3-people .v3-pill", { hasText: "ว่าง" })).toHaveCount(free);
  await page.goto("/technicians?s=free");
  await expect(page.locator("tbody tr")).toHaveCount(free);
  await context.close();
});

test("on a phone the list comes first and a job is its own page", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 390, height: 844 });
  await page.goto("/board");
  await expect(page.locator(".v3-mnav")).toBeVisible();
  await expect(page.locator("aside.v3-sidebar")).toBeHidden();
  await expect(page.locator(".v3-mtop")).toContainText("ข้อมูลจำลอง");
  await page.locator(".bd3-card").first().click();
  const confirm = page.locator(".bd3-confirm");
  await expect(confirm).toBeInViewport();
  expect((await confirm.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await context.close();
});

test("the playbook tab shows the steps the technician will get, with their pages", async ({ browser }) => {
  // The seeded job with isolation points (world.ts), so the red emphasis is asserted, not hoped for.
  const { ref } = workingJob();
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto(`/board?tab=active&wo=${ref}&pane=playbook`);
  await expect(page.locator(".bd3-steps li").first()).toBeVisible();
  await expect(page.locator(".bd3-steps a.bd3-page").first()).toContainText("หน้า");
  // Energy steps keep their red emphasis (PLAN rule 12).
  await expect(page.locator(".bd3-steps li.isolation").first()).toContainText("ตัดพลังงาน");
  await context.close();
});
