import { type Locator, type Page, expect } from "@playwright/test";

import { run } from "./world";

/**
 * A tap on a server-action form redraws the step, and the button it pressed
 * goes with it; a click still being retried then has nothing to press. Gone
 * after the tap is the tap having worked, which the next pass of the loop reads.
 */
export async function tap(target: Locator): Promise<void> {
  const before = await target.innerText().catch(() => "");
  try {
    await target.click({ timeout: 10_000 });
  } catch (error) {
    if ((await target.count()) > 0) throw error;
  }
  // Wait for the redraw, so the loop reads the step after the tap, not before it.
  await expect
    .poll(async () => ((await target.count()) === 0 ? null : await target.innerText().catch(() => null)), { timeout: 10_000 })
    .not.toBe(before)
    .catch(() => undefined);
}

/**
 * The rest of a job by tapping what each step offers, up to and including "close
 * the job". Says what was tapped, in order. A wait is real minutes, so its
 * recorded start is moved back instead of slept through.
 */
export async function throughTheSteps(page: Page, ref: string): Promise<string[]> {
  const tapped: string[] = [];
  for (let guard = 0; guard < 120; guard += 1) {
    await page.waitForLoadState("networkidle");
    const close = page.getByRole("link", { name: "ครบทุกขั้น ปิดงาน" });
    if ((await close.count()) > 0) {
      await close.click();
      break;
    }
    const lock = page.locator("form.lockpick");
    const point = page.locator("form button.ch.box");
    const wait = page.getByRole("button", { name: /เริ่มนับเวลารอ/ });
    const passed = page.locator("form.ms-pf button").first();
    const next = page.locator(".done-btn form button.btn.pri");
    if ((await lock.count()) > 0) {
      if ((await lock.locator("input[type=radio]").count()) === 0) await lock.locator("input[name=lock_other]").fill("ก-77");
      tapped.push("ใส่กุญแจ");
      await tap(lock.locator("button[type=submit]"));
    } else if ((await point.count()) > 0) {
      tapped.push((await point.first().innerText()).replace(/\s+/g, " ").trim());
      await tap(point.first());
    } else if ((await passed.count()) > 0 && (await next.count()) === 0) {
      tapped.push("ผลตรวจผ่าน");
      await tap(passed);
    } else if ((await wait.count()) > 0) {
      tapped.push("เริ่มนับเวลารอ");
      await tap(wait);
    } else if ((await next.count()) > 0) {
      await tap(next);
    } else if ((await page.locator("[role=timer]").count()) > 0) {
      run(`UPDATE step_confirmation SET confirmed_at = confirmed_at - interval '60 minutes' WHERE work_order_ref = '${ref}' AND item = 'wait_started'`);
      await page.reload();
    } else {
      const shown = (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 600);
      throw new Error(`nothing to tap on ${page.url()} after ${tapped.join(" / ")}: ${shown}`);
    }
  }
  return tapped;
}
