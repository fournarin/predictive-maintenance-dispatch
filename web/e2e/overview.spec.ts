import { expect, test, type Page } from "@playwright/test";

import { as, one } from "./world";

/**
 * The control room (ADR-158): the first question is answered from the page it
 * is asked on, each press checked in the database; a machine on the floor
 * answers to a pointer and to the keyboard; and nothing under the reader's
 * finger moves between two jobs.
 */

const WIDE = { width: 1440, height: 900 };

/** Sends the job on the screen: to whoever is proposed, or to the first in the list where the lead has to say. */
async function send(page: Page) {
  const pick = page.locator(".ctl-pick label").first();
  if (await pick.count()) await pick.click();
  await page.locator(".ctl-go").click();
  await page.waitForURL(/(confirmed|given)=/);
}

test("one screen on a desk, and no sideways scroll on a phone", async ({ browser }) => {
  const desk = await as(browser, "sup-1", WIDE);
  await desk.page.goto("/overview");
  const go = desk.page.locator(".ctl-go");
  await expect(go).toBeInViewport();
  await expect(desk.page.locator(".ctl-shift")).toBeInViewport();
  // The list of jobs stays put from one job to the next. A job nothing names a
  // trade for lays the shift out over it (ADR-162), and is the one exception.
  const list = desk.page.locator("section.ctl-next");
  const before = (await list.boundingBox())!.y;
  const picking = await desk.page.locator(".ctl-pick").count();
  // By its address: on a short card the second row may be one of those "ดูอีก" counts.
  await desk.page.goto((await list.locator(".ctl-queue a").nth(1).getAttribute("href"))!);
  if (picking === (await desk.page.locator(".ctl-pick").count())) {
    expect(Math.abs((await list.boundingBox())!.y - before)).toBeLessThanOrEqual(1);
  }
  await desk.context.close();

  const phone = await as(browser, "sup-1", { width: 390, height: 844 });
  await phone.page.goto("/overview");
  await expect(phone.page.locator(".ctl-go")).toBeInViewport();
  expect((await phone.page.locator(".ctl-go").boundingBox())!.height).toBeGreaterThanOrEqual(56);
  expect(await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await phone.context.close();
});

test("a job nothing names a trade for names nobody, and goes to whoever the lead picks", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", WIDE);
  // Somebody's report, in typed words: nothing says whose trade it is (ADR-162).
  const open = one(
    `SELECT machine_id FROM work_order WHERE status = 'proposed' AND origin = 'manual' AND required_skill IS NULL ORDER BY work_order_ref LIMIT 1`,
  );
  await page.goto(`/overview?m=${open}`);
  const form = page.locator("form:has(.ctl-go)");
  const ref = await form.locator("input[name=ref]").inputValue();
  await expect(form.locator("input[type=radio]:checked")).toHaveCount(0);
  await form.locator(".ctl-go").click();
  await expect(page).toHaveURL(new RegExp(`m=${open}`));
  const last = form.locator("label").last();
  const who = await last.locator("input").getAttribute("value");
  await last.click();
  await form.locator(".ctl-go").click();
  await page.waitForURL(/(given|confirmed)=/);
  expect(one(`SELECT assignees->0->>'user' FROM work_order WHERE work_order_ref = '${ref}'`)).toBe(who);
  // Left as it was found, for the test after this one.
  await page.locator(".ctl-said").getByRole("button", { name: "เรียกงานกลับ" }).click();
  await page.waitForURL(/back=/);
  await context.close();
});

test("the lead sends the first job from the floor, and sets the next aside", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", WIDE);
  await page.goto("/overview");
  await expect(page.locator(".btn.primary")).toHaveCount(1);
  const form = page.locator("form:has(.ctl-go)");
  const ref = await form.locator("input[name=ref]").inputValue();
  await send(page);
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${ref}'`)).toBe("assigned");
  await expect(page.locator(".ctl-said")).toContainText("ส่ง MC-");
  await expect(form.locator("input[name=ref]")).not.toHaveValue(ref);

  // Sent to the wrong person: taken back while nobody has started (ADR-160), then sent again.
  await page.locator(".ctl-said").getByRole("button", { name: "เรียกงานกลับ" }).click();
  await page.waitForURL(/back=/);
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${ref}'`)).not.toBe("assigned");
  await page.goto(`/overview?wo=${ref}`);
  await expect(form.locator("input[name=ref]")).toHaveValue(ref);
  await send(page);
  expect(one(`SELECT status FROM work_order WHERE work_order_ref = '${ref}'`)).toBe("assigned");

  const next = await form.locator("input[name=ref]").inputValue();
  const reason = `e2e: รอพักเที่ยง ${Date.now()}`;
  await page.locator(".ctl-ask").getByRole("link", { name: "พักไว้ก่อน" }).click();
  await page.locator(".ctl-ask textarea[name=reason]").fill(reason);
  await page.locator(".ctl-ask form button[type=submit]").click();
  await page.waitForURL(/rejected=/);
  expect(one(`SELECT state || '|' || reason FROM dispatch_proposal WHERE work_order_ref = '${next}' AND reason IS NOT NULL ORDER BY decided_at DESC LIMIT 1`)).toBe(`rejected|${reason}`);
  await expect(page.locator(".ctl-said")).toContainText("พัก MC-");
  await context.close();
});

test("a machine answers to a pointer and to the keyboard", async ({ browser }) => {
  const { context, page } = await as(browser, "sup-1", WIDE);
  await page.goto("/overview");
  const machine = page.locator('.fp a[href="/overview?m=MC-101"]');
  await machine.hover();
  await expect(page.locator(".ctl-tip")).toContainText("MC-101");
  await machine.focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(/m=MC-101/);
  await expect(page.locator("section.ctl-ask")).toContainText("MC-101");
  await context.close();
});
