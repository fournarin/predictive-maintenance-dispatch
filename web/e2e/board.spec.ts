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
  await expect(page.locator(".v3-card.selected")).toContainText(top);
  await expect(confirm.locator("button")).toContainText("ยืนยันให้");
  await confirm.locator("button").click();
  await page.waitForURL(/confirmed=/);
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${top}'`)).toBe("assigned");
  await expect(page.locator(".bd3-callout.ok")).toContainText("ยืนยัน");
  await expect(page.locator(".bd3-acts form:has(button.bd3-confirm) input[name=ref]")).not.toHaveValue(top);

  const next = await page.locator(".bd3-acts form:has(button.bd3-confirm) input[name=ref]").inputValue();
  const reason = `e2e: รอหยุดสายตอนพักเที่ยง ${Date.now()}`;
  // "พักไว้" is one of the four status buttons; it opens the reason form.
  await page.getByRole("group", { name: "สถานะใบงาน" }).getByRole("link", { name: "พักไว้" }).click();
  const aside = page.locator("form.bd3-form.aside");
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

test("the technician's transitions are not the lead's to press, and say why", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/board?tab=active");
  const status = page.getByRole("group", { name: "สถานะใบงาน" });
  const done = status.getByRole("button", { name: "เสร็จ" });
  await expect(done).toBeDisabled();
  await expect(done).toHaveAccessibleDescription(/มือถือ/);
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
