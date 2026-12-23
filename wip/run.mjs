// every shot in shots.json: {name,user,path,w,h,full,do:[...]}
import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.env.OUT, URL_ = process.env.E2E_WEB_URL;
mkdirSync(OUT, { recursive: true });
const PASS = { "sup-1": "demo-supervisor", "eng-1": "demo-engineer", "op-1": "demo-operator", "op-2": "demo-operator-2", "tech-1": "demo-technician" };
const pass = (u) => PASS[u] ?? (u.startsWith("tech-") ? `demo-technician-${u.slice(5)}` : "x");
const { execFileSync } = await import("node:child_process");
const sql = (q) => execFileSync("psql", [process.env.DATABASE_URL, "-AtF", "\t", "-c", q], { encoding: "utf8" }).trim();
const vars = {};
const plan = JSON.parse(readFileSync("shots.json", "utf8"));
for (const [k, q] of Object.entries(plan.vars ?? {})) vars[k] = sql(q);
writeFileSync(`${OUT}/vars.json`, JSON.stringify(vars, null, 1));
const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
const browser = await chromium.launch({ channel: "chrome" });
const contexts = new Map();
async function ctx(user, w, h, scale) {
  const key = `${user}@${w}x${h}@${scale}`;
  if (contexts.has(key)) return contexts.get(key);
  const c = await browser.newContext({ viewport: { width: w, height: h }, locale: "th-TH", timezoneId: "Asia/Bangkok", deviceScaleFactor: scale ?? (w < 500 ? 2 : 1), hasTouch: w < 500, isMobile: w < 500 });
  if (user !== "-") {
    const p = await c.newPage();
    await p.goto(`${URL_}/sign-in`); await p.fill("input[name=user]", user); await p.fill("input[name=password]", pass(user));
    await p.waitForLoadState("networkidle"); await p.locator("form button[type=submit]").click();
    await p.waitForURL((u) => !u.pathname.startsWith("/sign-in")); await p.close();
  }
  contexts.set(key, c); return c;
}
for (const s of plan.shots) {
  const w = s.w ?? 1440, h = s.h ?? (w < 500 ? 844 : 900), user = fill(s.user ?? "-");
  try {
    const page = await (await ctx(user, w, h, s.scale)).newPage();
    page.on("console", (m) => { if (m.type() === "error") console.log(s.name, "console:", m.text().slice(0, 200)); });
    page.on("pageerror", (e) => console.log(s.name, "pageerror:", String(e).slice(0, 200)));
    const r = await page.goto(URL_ + fill(s.path)); await page.waitForLoadState("networkidle");
    for (const a of s.do ?? []) {
      if (a.click) await page.locator(fill(a.click)).first().click({ timeout: 5000 });
      if (a.fill) await page.locator(fill(a.fill)).first().fill(a.value);
      if (a.check) await page.locator(fill(a.check)).first().check({ timeout: 5000 });
      if (a.hover) await page.locator(fill(a.hover)).first().hover();
      if (a.key) await page.keyboard.press(a.key);
      if (a.eval) console.log(s.name, "eval:", JSON.stringify(await page.evaluate(a.eval)));
      if (a.offline !== undefined) await page.context().setOffline(a.offline);
      if (a.wait) await page.waitForTimeout(a.wait);
      if (a.shot) await page.screenshot({ path: `${OUT}/${a.shot}.png`, fullPage: a.full ?? false });
      await page.waitForLoadState("networkidle").catch(() => {});
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.waitForTimeout(150);
    if (s.el) await page.locator(s.el).first().screenshot({ path: `${OUT}/${s.name}.png` }); else await page.screenshot({ path: `${OUT}/${s.name}.png`, fullPage: s.full ?? false });
    console.log("ok", s.name, r?.status(), page.url().replace(URL_, ""), over > 0 ? `OVERFLOW ${over}` : "", "height", await page.evaluate(() => document.documentElement.scrollHeight));
    await page.close();
  } catch (e) { console.log("FAIL", s.name, String(e).slice(0, 400)); }
}
await browser.close();
