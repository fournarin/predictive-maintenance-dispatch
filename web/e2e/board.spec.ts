import { expect, test } from "@playwright/test";

import { as, one, workingJob } from "./world";

/**
 * The shift's jobs (ADR-163): the same panel as the control room, beside the
 * list and the evidence. Each tap is checked in the database as well as on the
 * screen: the board redrawing is not the same thing as the order being assigned.
 */

test("the lead sends a job from the board, stays on the board, and sets the next aside", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto("/board");
  const form = page.locator("form:has(.ctl-go)");
  const ref = await form.locator("input[name=ref]").inputValue();
  // The first row is the one the panel asks about, and the page has one primary button.
  await expect(page.locator(".bd-list a[aria-current=true]")).toHaveAttribute("href", new RegExp(`wo=${ref}`));
  await expect(page.locator(".btn.primary")).toHaveCount(1);
  const pick = page.locator(".ctl-pick label").first();
  if (await pick.count()) await pick.click();
  await page.locator(".ctl-go").click();
  await page.waitForURL(/\/board\?.*(confirmed|given)=/);
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${ref}'`)).toBe("assigned");
  await expect(page.locator(".ctl-said")).toContainText("ส่ง MC-");

  const next = await form.locator("input[name=ref]").inputValue();
  expect(next).not.toBe(ref);
  const reason = `e2e: รอหยุดสายตอนพักเที่ยง ${Date.now()}`;
  await page.locator(".ctl-ask").getByRole("link", { name: "พักไว้ก่อน" }).click();
  await page.locator(".ctl-ask textarea[name=reason]").fill(reason);
  await page.locator(".ctl-ask form button[type=submit]").click();
  await page.waitForURL(/\/board\?.*rejected=/);
  expect(one(`SELECT state || '|' || reason FROM dispatch_proposal WHERE work_order_ref = '${next}' AND reason IS NOT NULL ORDER BY decided_at DESC LIMIT 1`)).toBe(`rejected|${reason}`);
  // Back in the queue, not dropped: the next round may offer it again.
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${next}'`)).toBe("queued");
  // Set aside is listed, with its reason, under its own heading.
  await expect(page.locator(".bd-group[aria-label='คุณพักไว้']")).toContainText(reason);
  await context.close();
});

test("a job somebody has started offers the lead nothing to press", async ({ browser }) => {
  const { ref } = workingJob();
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto(`/board?tab=active&wo=${ref}`);
  await expect(page.locator(".ctl-ask")).toBeVisible();
  await expect(page.locator(".btn.primary")).toHaveCount(0);
  await context.close();
});

test("the crew page says who is free, and which machines are locked", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  // Where the board used to keep the crew (ADR-163).
  await page.goto("/board?view=crew");
  await expect(page).toHaveURL(/\/technicians/);
  await expect(page.getByRole("heading", { name: "เครื่องที่ล็อกอยู่" })).toBeVisible();
  await context.close();
});

test("on a phone the list comes first and a job is its own page", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", { width: 390, height: 844 });
  await page.goto("/board");
  await expect(page.locator(".v3-mnav")).toBeVisible();
  await expect(page.locator(".v3-top-nav")).toBeHidden();
  await expect(page.locator(".v3-sim-tag")).toContainText("จำลอง");
  await page.locator(".bd-list .ctl-queue a").first().click();
  const confirm = page.locator(".ctl-go");
  await expect(confirm).toBeInViewport();
  expect((await confirm.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await context.close();
});

test("the board shows the steps the technician will get, with their pages", async ({ browser }) => {
  // The seeded job with isolation points (world.ts), so the red emphasis is asserted, not hoped for.
  const { ref } = workingJob();
  const { context, page } = await as(browser, "sup-1", { width: 1440, height: 900 });
  await page.goto(`/board?tab=active&wo=${ref}&pane=playbook`);
  await expect(page.locator(".bd-steps li").first()).toBeVisible();
  await expect(page.locator(".bd-steps a.bd-page").first()).toContainText("หน้า");
  // Energy steps keep their red emphasis (PLAN rule 12).
  await expect(page.locator(".bd-steps li.isolation").first()).toContainText("ตัดพลังงาน");
  await context.close();
});
