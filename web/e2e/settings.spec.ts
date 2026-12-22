import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { as } from "./world";

/**
 * The settings, read-only (PHASE-2 item 4, ADR-151). What the screen shows is
 * checked against the YAML files the stack was started with, so a value the
 * page made up, or a file it shortened, fails here.
 */

const CONFIG = join(__dirname, "..", "..", "config");
const DESK = { width: 1440, height: 900 };

test("the settings show the files as loaded, with their comments, and download them whole", async ({ browser }) => {
  const { context, page } = await as(browser, "eng-1", DESK);
  await page.goto("/settings");
  await page.waitForURL(/\/settings\/plant$/);
  await expect(page.getByRole("region", { name: "ผลตรวจไฟล์ตั้งค่า" })).toContainText("ตรวจผ่าน");
  await expect(page.getByRole("region", { name: "ผลตรวจไฟล์ตั้งค่า" })).toContainText("ตรงกับไฟล์บนดิสก์");

  // Rules: one row per rule rules.yaml writes, and its comments on screen.
  await page.getByRole("navigation", { name: "ไฟล์ตั้งค่า" }).getByRole("link", { name: "กฎและเกณฑ์" }).click();
  await page.waitForURL(/\/settings\/rules$/);
  const rules = readFileSync(join(CONFIG, "rules.yaml"), "utf8");
  const count = rules.split("\n").filter((line) => /^\s*- rule_id: /.test(line)).length;
  expect(count).toBeGreaterThan(0);
  await expect(page.getByRole("region", { name: "กฎและเกณฑ์" }).locator("tbody tr")).toHaveCount(count);

  // Policy: the file shown is the file on disk, comments included, and the download is the same bytes.
  await page.getByRole("link", { name: "นโยบาย" }).click();
  await page.waitForURL(/\/settings\/policy$/);
  const policy = readFileSync(join(CONFIG, "policy.yaml"), "utf8");
  await expect(page.getByLabel("เนื้อหาไฟล์ policy.yaml")).toHaveText(policy, { useInnerText: false });
  const download = await page.request.get("/settings/policy/download");
  expect(download.status()).toBe(200);
  expect(await download.text()).toBe(policy);
  expect(download.headers()["content-disposition"]).toContain("policy.yaml");
  // Nothing on these pages changes a value (ADR-151).
  await expect(page.locator("main form, main input, main textarea, main select")).toHaveCount(0);
  await context.close();
});

test("a technician is not shown the settings", async ({ browser }) => {
  const { context, page } = await as(browser, "tech-1", { width: 390, height: 844 });
  await page.goto("/settings/plant");
  await expect(page.locator("body")).toContainText("หน้าตั้งค่าเป็นของหัวหน้ากะและวิศวกร");
  await expect(page.locator("body")).not.toContainText("plant.yaml");
  expect((await page.request.get("/settings/plant/download")).status()).toBe(403);
  await context.close();
});
