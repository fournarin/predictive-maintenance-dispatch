import { expect, test } from "@playwright/test";

import { throughTheSteps } from "./steps";
import { as, one, workingJob } from "./world";

/**
 * The technician's job from the job page to closed (sets 1-2, ADR-134 to
 * ADR-138), by tapping what the screen offers and nothing else: every point
 * switched off and locked, the wait, the zero-energy check, the restore checks
 * and the locks off, then the close sent while the phone is offline and
 * delivered when it comes back.
 */

test("the job and a step fit the smallest phone, with the next press in reach", async ({ browser }) => {
  const { ref, user } = workingJob();
  const { context, page } = await as(browser, user, { width: 360, height: 640 });
  for (const path of ["/work", `/work/${ref}/steps`]) {
    await page.goto(path);
    const act = page.locator(".tk-act :is(.btn, a.tk-up)");
    await expect(act).toBeInViewport({ ratio: 1 });
    expect((await act.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await context.close();
});

test("a technician works the isolation job through to closed, closing offline", async ({ browser }) => {
  const { ref, user } = workingJob();
  test.setTimeout(300_000);
  const { context, page } = await as(browser, user, { width: 390, height: 844 });

  await page.goto("/work");
  await expect(page.locator("body")).toContainText(ref);
  await page.goto(`/work/${ref}/steps`);

  const tapped = await throughTheSteps(page, ref);

  // Each kind of energy step was met and confirmed on the way.
  expect(tapped.some((one) => one.startsWith("ปิด"))).toBe(true);
  expect(tapped).toContain("ใส่กุญแจ");
  expect(tapped.some((one) => one.includes("พลังงานเป็นศูนย์"))).toBe(true);
  expect(tapped.some((one) => one.startsWith("ปลดกุญแจ"))).toBe(true);
  expect(one(`SELECT count(*) FROM lock_record WHERE work_order_ref = '${ref}' AND released_at IS NULL`)).toBe("0");

  await page.waitForURL(/\/close/);
  await page.locator("label.ch:has(input[name=outcome][value=fixed])").click();
  await page.locator("label.ch:has(input[name=lock_state][value=released])").click();
  await page.locator(".submit button[type=submit]").click();
  await expect(page.locator("#sum-h")).toBeVisible();

  await context.setOffline(true);
  await expect(page.locator(".offline-tag")).toBeVisible();
  await page.getByRole("button", { name: "ยืนยันปิดงาน" }).click();
  await expect(page.locator("body")).toContainText("ยังส่งไม่ได้ เก็บไว้ในเครื่องแล้ว");
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${ref}'`)).toBe("in_progress");

  await context.setOffline(false);
  // The page drains the outbox itself on the "online" event, and may do it
  // before this line runs; the button is pressed only if it is still offered.
  await page
    .getByRole("button", { name: "ลองส่งเดี๋ยวนี้" })
    .click({ timeout: 3_000 })
    .catch(() => undefined);
  await expect(page.locator("body")).toContainText("ส่งการปิดงานแล้ว");
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${ref}'`)).toBe("closed");
  await context.close();
});
