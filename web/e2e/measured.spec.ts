import { type Page, expect, test } from "@playwright/test";

import { as, axe, one } from "./world";

/**
 * A measured step (ADR-148, PHASE-2 item 1), on the PM belt job the e2e world
 * starts: the manual's page 4 says "Deflection must be 4 to 6 mm", and the
 * step records the value. 7.5 is out of spec, the step is not passed without a
 * value, a re-measurement is a new value, and the value is on the closed order
 * the shift lead reads and on the machine's page. The step after it applies
 * "if deflection is outside that range" (ADR-149, item 2): both branches.
 */

/** Serious and critical axe violations fail, as in a11y.spec.ts (ADR-144). */
async function clean(name: string, page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  const scanned = await axe(page);
  expect(scanned.passed, `${name}: axe ran no rules`).toBeGreaterThan(0);
  const bad = scanned.violations.filter((one) => one.impact === "serious" || one.impact === "critical");
  expect.soft(bad, `${name}: ${bad.map((one) => `${one.id} (${one.nodes})`).join(", ")}`).toEqual([]);
}

/** The job under way whose snapshot has a number field, its technician and that step's number. */
function measuredJob(): { ref: string; user: string; step: number; machine: string } {
  const [ref, user, step, machine] = one(
    `SELECT w.work_order_ref || ':' || (w.assignees->0->>'user') || ':' || t.ord || ':' || w.machine_id
       FROM work_order w, jsonb_array_elements(w.playbook_snapshot) WITH ORDINALITY AS t(s, ord)
      WHERE w.status = 'in_progress' AND t.s->'field'->>'kind' = 'number'
      ORDER BY w.work_order_ref, t.ord LIMIT 1`,
  ).split(":");
  return { ref: ref!, user: user!, step: Number(step), machine: machine! };
}

test("a measured step: 7.5 against 4-6 mm is out of spec and leads to the correction, 5 skips it, and the value is kept on the closed order", async ({ browser }) => {
  test.setTimeout(180_000);
  const { ref, user, step, machine } = measuredJob();
  const { context, page } = await as(browser, user, { width: 390, height: 844 });
  const next = page.locator(".done-btn form button.btn.pri");

  await page.goto(`/work/${ref}/steps?step=1`);
  for (let n = 1; n < step; n += 1) {
    await next.click();
    await page.waitForURL(new RegExp(`step=${n + 1}(&|$)`));
  }

  const measure = page.getByRole("region", { name: `บันทึกค่าของขั้นที่ ${step}` });
  await expect(measure).toContainText("4–6 mm");
  await expect(measure).toContainText("4 to 6 mm");
  // Not passed by moving on: no next button until a value is recorded, and the screen says why.
  await expect(next).toHaveCount(0);
  await expect(page.locator("p.miss")).toContainText("บันทึกค่าที่วัดได้ก่อน");

  await measure.locator("input[name=value]").fill("7.5");
  await measure.getByRole("button", { name: "บันทึก" }).click();
  await expect(measure.getByRole("status")).toContainText("7.5 mm · นอกเกณฑ์");
  await clean("measured-step-out-of-spec@390", page);
  expect(one(`SELECT out_of_spec FROM step_reading WHERE work_order_ref = '${ref}' ORDER BY reading_id DESC LIMIT 1`)).toBe("t");

  // Out of spec: the manual's correction comes next, and says why (ADR-149, PHASE-2 item 2).
  expect(one(`SELECT playbook_snapshot->${step}->'when'->>'when' FROM work_order WHERE work_order_ref = '${ref}'`)).toBe("out_of_spec");
  await expect(next).toHaveText("ทำขั้นนี้แล้ว ถัดไป");
  await next.click();
  await page.waitForURL(new RegExp(`step=${step + 1}(&|$)`));
  const why = page.getByRole("note", { name: "เงื่อนไขของขั้นนี้" });
  await expect(why).toContainText(`ต้องทำขั้นนี้ ผลที่บันทึกในขั้นที่ ${step} นอกเกณฑ์`);
  await expect(why).toContainText("If deflection is outside that range");
  await clean("conditional-step-applies@390", page);

  // Re-tensioned and measured again: a new row, in spec, and the correction is skipped.
  await page.goto(`/work/${ref}/steps?step=${step}`);
  await measure.locator("input[name=value]").fill("5");
  await measure.getByRole("button", { name: "บันทึก" }).click();
  await expect(measure.getByRole("status")).toContainText("5 mm · อยู่ในเกณฑ์");
  expect(one(`SELECT count(*) FROM step_reading WHERE work_order_ref = '${ref}'`)).toBe("2");
  await expect(next).toHaveText(`ทำขั้นนี้แล้ว ไปขั้นที่ ${step + 2}`);
  await next.click();
  await page.waitForURL(new RegExp(`step=${step + 2}(&|$)`));
  // The skipped step says so where it is, in its own words.
  await page.goto(`/work/${ref}/steps?step=${step + 1}`);
  await expect(page.getByRole("note", { name: "เงื่อนไขของขั้นนี้" })).toContainText(`ข้ามขั้นนี้ได้ ผลที่บันทึกในขั้นที่ ${step} อยู่ในเกณฑ์`);
  await expect(next).toHaveText(`ข้ามขั้นนี้ ไปขั้นที่ ${step + 2}`);
  await page.goto(`/work/${ref}/steps?step=${step + 2}`);

  // The rest of the procedure, then close.
  for (let guard = 0; guard < 20; guard += 1) {
    const close = page.getByRole("link", { name: "ครบทุกขั้น ปิดงาน" });
    if ((await close.count()) > 0) {
      await close.click();
      break;
    }
    // A tap redraws the page on the next step's URL; wait for it, not for the old button.
    const before = page.url();
    await next.click();
    await page.waitForURL((url) => url.toString() !== before);
  }
  await page.waitForURL(/\/close/);
  await page.locator("label.ch:has(input[name=outcome][value=fixed])").click();
  // The lock answer the register allows: no lock was recorded on this job, so only "not isolated" is open.
  await page.locator("label.ch:has(input[name=lock_state]:not([disabled]))").first().click();
  await page.locator(".submit button[type=submit]").click();
  await page.getByRole("button", { name: "ยืนยันปิดงาน" }).click();
  await expect.poll(() => one(`SELECT status FROM work_order WHERE work_order_ref = '${ref}'`)).toBe("closed");
  await context.close();

  // The shift lead reads the value on the closed order, and on the machine's page.
  const lead = await as(browser, "sup-1", { width: 1440, height: 900 });
  await lead.page.goto(`/board?tab=done&wo=${ref}`);
  const onBoard = lead.page.getByRole("region", { name: "ค่าที่ช่างวัดได้" });
  await expect(onBoard).toContainText("5 mm");
  await expect(onBoard).toContainText("อยู่ในเกณฑ์");
  await clean("board-readings@1440", lead.page);
  await lead.page.goto(`/machines/${machine}`);
  const onMachine = lead.page.getByRole("region", { name: "ค่าที่วัดจากขั้นตอนซ่อม" });
  await expect(onMachine).toContainText(ref);
  await expect(onMachine).toContainText("4–6 mm");
  await clean("machine-readings@1440", lead.page);
  await lead.context.close();
});
