import { expect, test } from "@playwright/test";

import { as, fileDraft, one } from "./world";

const DESK = { width: 1280, height: 800 };

/** The engineer's review (PLAN M7), on a draft filed by `fileDraft` (world.ts). */
test("the engineer reads a draft beside its page and sends it back", async ({ browser }) => {
  const { id, pages, quoted } = fileDraft();
  const { context, page } = await as(browser, "eng-1", DESK);

  // The queue is read one machine model at a time.
  await page.goto(`/review?model=${encodeURIComponent(one(`SELECT machine_model FROM playbook_proposal WHERE proposal_id = ${id}`))}`);
  await expect(page.getByRole("heading", { level: 1, name: "ตรวจขั้นตอน" })).toBeVisible();
  await expect(page.locator(`a[href="/review/${id}"]`).first()).toBeVisible();

  await page.goto(`/review/${id}`);
  // Steps in the builder's look: one card a step, each with its page.
  await expect(page.locator(".v3-step")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "ขั้นที่ 1" })).toContainText(quoted);
  await expect(page.locator(".v3-step").first()).toContainText("พบในหน้า");
  // The page as paper with the step's own words marked, and the PDF one link away.
  const viewer = page.locator(".v3-manual");
  await expect(viewer.locator("mark")).toHaveText(quoted);
  await expect(page.getByRole("link", { name: "เปิด PDF หน้านี้" })).toHaveAttribute("href", new RegExp(`#page=${pages[0]}$`));
  // The page strip opens the other cited page and the step that cites it.
  const strip = page.getByRole("navigation", { name: "หน้าที่อ้างถึง" });
  await strip.getByRole("link", { name: String(pages[1]) }).click();
  await expect(page).toHaveURL(/\?step=1$/);
  await expect(viewer).toHaveAttribute("aria-label", new RegExp(`หน้า ${pages[1]}$`));
  await expect(viewer).toContainText("ยังไม่ได้ถูก ingest เข้าดัชนี");
  await expect(viewer.locator("mark")).toHaveCount(0);

  // Sending back keeps its required note and leaves the queue.
  await page.getByLabel("ผิดตรงไหน (จะกลายเป็นคำถามของการร่างรอบหน้า)").fill("e2e: ร่างจากหน้าอื่น");
  await page.getByRole("button", { name: "ตีกลับ" }).click();
  await expect.poll(() => one(`SELECT status FROM playbook_proposal WHERE proposal_id = ${id}`)).not.toBe("pending");
  await context.close();
});

test("an edited step not on its page is held until the engineer says so, and the edit is kept", async ({ browser }) => {
  const { id } = fileDraft();
  const { context, page } = await as(browser, "eng-1", DESK);
  await page.goto(`/review/${id}`);
  await page.getByText("แก้ข้อความก่อนอนุมัติ").click();
  const reworded = "Replace the widget with a new one.";
  await page.locator('textarea[name="step"]').first().fill(reworded);
  await page.locator('select[name="required_skill"]').selectOption({ index: 1 });
  await page.getByRole("button", { name: "อนุมัติ", exact: true }).click();
  // ADR-150: said before approving, with the edit still in the box.
  await expect(page.locator("form p.error")).toContainText("ไม่พบในหน้าคู่มือที่อ้าง");
  expect(one(`SELECT status FROM playbook_proposal WHERE proposal_id = ${id}`)).toBe("pending");
  await expect(page.locator('textarea[name="step"]').first()).toHaveValue(reworded);
  await page.getByLabel(/อนุมัติทั้งที่ข้อความที่แก้ของขั้นที่ 1/).check();
  await page.getByRole("button", { name: "อนุมัติ", exact: true }).click();
  await expect.poll(() => one(`SELECT status FROM playbook_proposal WHERE proposal_id = ${id}`)).toBe("applied");
  expect(one(`SELECT edits->0->>'after' FROM playbook_proposal WHERE proposal_id = ${id}`)).toBe(reworded);
  // The confirmation is on the record, with the words approved.
  expect(one(`SELECT step_changes->0->>'what' FROM playbook_proposal WHERE proposal_id = ${id}`)).toBe("off_page");
  await context.close();
});
