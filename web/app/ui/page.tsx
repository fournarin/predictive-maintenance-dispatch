import type { Metadata } from "next";

import "./v3/ui-page.css";

/**
 * The third-generation tokens and components on one page (ADR-147), so a
 * reviewer and the axe scan see every piece outside any screen's data.
 *
 * Nothing here reads the API and nothing is a record of the plant: every label
 * below is a sample, and the page says so at the top.
 */
export const metadata: Metadata = {
  title: "ส่วนประกอบหน้าจอ · แจ้งซ่อมล่วงหน้า",
  robots: { index: false, follow: false },
};

const SURFACES = [
  ["--bg-page", "#F6F7F9", "พื้นหลังหน้า"],
  ["--bg-surface", "#FFFFFF", "การ์ดและแผง"],
  ["--bg-subtle", "#F9FAFB", "หัวตาราง ช่องด้านใน"],
  ["--bg-sidebar", "#FAFAFA", "แถบเมนูด้านข้าง"],
  ["--bg-selected", "#EBEBEB", "เมนูที่เลือก"],
  ["--line", "#E5E7EB", "เส้นแบ่ง"],
  ["--line-strong", "#8A919E", "ขอบช่องกรอกและปุ่มรอง (3.2:1)"],
] as const;

const INKS = [
  ["--ink", "#111827", "ข้อความหลัก 17.7:1"],
  ["--ink-2", "#374151", "เนื้อความในที่แน่น 10.3:1"],
  ["--ink-3", "#4B5563", "ป้ายและข้อมูลรอง 7.6:1"],
  ["--ink-4", "#6B7280", "เวลาและจำนวนเท่านั้น 4.8:1"],
  ["--primary", "#1E45C2", "ปุ่มหลัก ลิงก์ 7.8:1"],
] as const;

const STATES = [
  ["danger", "เกินเกณฑ์", "#991B1B บน #FDECEC 7.3:1"],
  ["warn", "คาดว่าจะเกิน", "#7F3A0B บน #FEF5DA 7.7:1"],
  ["primary", "กำลังซ่อม", "#1E45C2 บน #EEF3FE 7.0:1"],
  ["ok", "เสร็จ", "#125A2B บน #E6F6EA 7.4:1"],
  ["pm", "ตามรอบ PM", "#1E3A8A บน #E8EEF8 8.9:1"],
  ["sim", "ข้อมูลจำลอง", "#6E4E00 บน #FFF7E0 7.1:1"],
] as const;

const TYPE = [
  ["หัวหน้า 20/28 · 600", "type-title", "ใบงาน"],
  ["หัวข้อส่วน 15/22 · 600", "type-section", "ข้อมูลประกอบการซ่อม"],
  ["เนื้อความ desk 15/24", "type-body", "ความเร็วพัดลมต่ำกว่าเกณฑ์ต่อเนื่อง"],
  ["เนื้อความมือถือ 18/29", "type-phone", "ถอดฝาครอบแล้วตรวจใบพัด"],
  ["ป้าย 14/20", "type-label", "กำหนดเสร็จ"],
  ["รหัสและตัวเลข · Plex Mono", "type-mono", "MC-018 · 42 Nm · 1,180 rpm"],
] as const;

const SPACE = [4, 8, 12, 16, 20, 24, 32];

export default function ComponentsPage() {
  return (
    <div className="v3 ui-page">
      <main className="ui-main">
        <header className="ui-head">
          <h1>ส่วนประกอบหน้าจอ</h1>
          <p className="label">
            ตัวอย่างสี ตัวอักษร และส่วนประกอบของหน้าจอรุ่นที่สาม (ADR-147) ทุกข้อความในหน้านี้เป็นตัวอย่าง
            ไม่ใช่ข้อมูลของโรงงาน
          </p>
        </header>

        <section aria-labelledby="ui-colour">
          <h2 id="ui-colour">สี</h2>
          <p className="label">สีเทาและขาวจัดหน้า สีอื่นมีไว้บอกสถานะเท่านั้น</p>
          <div className="ui-swatches">
            {[...SURFACES, ...INKS].map(([token, value, use]) => (
              <figure key={token} className="ui-swatch">
                <span className="ui-chip" style={{ background: `var(${token})` }} aria-hidden="true" />
                <figcaption>
                  <code>{token}</code>
                  <span className="meta mono">{value}</span>
                  <span className="label">{use}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          <h3>สถานะ</h3>
          <ul className="ui-states">
            {STATES.map(([tone, label, ratio]) => (
              <li key={tone}>
                <span className={`ui-state tone-${tone}`}>{label}</span>
                <span className="meta mono">{ratio}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="ui-type">
          <h2 id="ui-type">ตัวอักษร</h2>
          <p className="label">
            เนื้อความใช้ IBM Plex Sans Thai Looped หัวเรื่องขนาด 18 px ขึ้นไปใช้แบบไม่มีหัว รหัสและตัวเลขใช้ IBM Plex Mono
          </p>
          <dl className="ui-type">
            {TYPE.map(([role, className, sample]) => (
              <div key={role}>
                <dt className="label">{role}</dt>
                <dd className={className}>{sample}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="ui-space">
          <h2 id="ui-space">ระยะห่างและมุม</h2>
          <p className="label">ตาราง 4 px · มุมการ์ด 6 px · ปุ่ม 4 px · ป้ายสถานะเป็นแคปซูล</p>
          <ul className="ui-space">
            {SPACE.map((px) => (
              <li key={px}>
                <span className="ui-bar" style={{ width: px }} aria-hidden="true" />
                <span className="meta mono">{px}px</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
