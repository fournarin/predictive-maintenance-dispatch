import type { Metadata } from "next";

import {
  ActivityList,
  Avatar,
  Badge,
  EmptyState,
  FieldGrid,
  FilterChips,
  ManualViewer,
  PageHeader,
  Panel,
  Pill,
  Sparkline,
  StatusButtons,
  StepCard,
  Tabs,
  WorkOrderCard,
} from "./v3/parts";
import { Mark } from "./v3/mark";
import { Sidebar } from "./v3/sidebar";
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

// A fixed instant, so the catalogue renders the same on every visit.
const NOW = new Date("2026-12-05T07:41:00Z");
const SAMPLE_SERIES = [62, 63, 63, 64, 66, 65, 67, 69, null, 72, 74, 75, 77, 79].map((v, t) => ({ t, v }));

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

        <section aria-labelledby="ui-parts">
          <h2 id="ui-parts">ส่วนประกอบ</h2>
          <p className="label">ทุกชิ้นรับค่าจากหน้าจอที่ใช้ ไม่อ่าน API เอง และไม่แต่งประโยคเอง (REQ-G-12)</p>

          <h3>เครื่องหมาย</h3>
          <div className="ui-row">
            <Mark size={32} />
            <Mark size={16} />
            <span className="ui-dark">
              <Mark size={32} dark />
            </span>
          </div>

          <h3>หัวหน้าจอ ตัวกรอง และแท็บ</h3>
          <div className="ui-frame">
            <PageHeader
              title="ใบงาน"
              sub="ตัวอย่าง"
              below={
                <FilterChips
                  label="ตัวกรองตัวอย่าง"
                  chips={[
                    { label: "ทั้งหมด", href: "/ui", selected: true },
                    { label: "ความสำคัญสูง", href: "/ui?p=high", selected: false },
                    { label: "สาย A", href: "/ui?line=a", selected: false },
                  ]}
                />
              }
            >
              <button type="button" className="btn">
                ปุ่มรอง
              </button>
              <button type="button" className="btn primary">
                ปุ่มหลัก
              </button>
            </PageHeader>
            <div className="ui-pad">
              <Tabs
                label="แท็บตัวอย่าง"
                tabs={[
                  { label: "ต้องทำ", href: "/ui", count: 4, current: true },
                  { label: "กำลังซ่อม", href: "/ui?tab=active", count: 1, current: false },
                  { label: "เสร็จแล้ว", href: "/ui?tab=done", current: false },
                ]}
              />
            </div>
          </div>

          <h3>ป้ายสถานะ ป้ายกำกับ และรูปย่อคน</h3>
          <div className="ui-row">
            <Pill tone="neutral" dot>
              รอยืนยัน
            </Pill>
            <Pill tone="danger">สูง · เกินเกณฑ์</Pill>
            <Pill tone="warn">คาดว่าจะเกิน 15:05</Pill>
            <Pill tone="primary" dot>
              กำลังทำ
            </Pill>
            <Pill tone="ok" dot>
              เสร็จ
            </Pill>
            <Pill tone="pm">PM</Pill>
            <Badge>ช่างไฟฟ้า</Badge>
            <Avatar name="ตัวอย่าง ชื่อ" />
            <Avatar name="Sample Person" dark />
          </div>

          <h3>การ์ดใบงาน</h3>
          <div className="ui-cards">
            <WorkOrderCard
              href="/ui"
              selected
              title="ตัวอย่างใบงานที่เลือกอยู่"
              orderRef="WO-000000"
              where={<span className="mono">MC-000</span>}
              pills={
                <>
                  <Pill tone="neutral" dot>
                    รอยืนยัน
                  </Pill>
                  <Pill tone="danger">สูง</Pill>
                </>
              }
              due="ตอนนี้"
              assignee="ตัวอย่าง ชื่อ"
            />
            <WorkOrderCard
              href="/ui?card=2"
              selected={false}
              title="ตัวอย่างใบงานตามรอบ PM ที่ชื่อยาวมากจนต้องตัดด้วยจุดสามจุดท้ายบรรทัด"
              orderRef="WO-000001"
              where={<span className="mono">MC-001</span>}
              pills={<Pill tone="pm">PM</Pill>}
              due="พรุ่งนี้"
            />
          </div>

          <h3>ปุ่มสถานะ</h3>
          <StatusButtons
            label="สถานะตัวอย่าง"
            buttons={[
              { key: "s-open", label: "รอยืนยัน", tone: "neutral", current: true },
              { key: "s-hold", label: "พักไว้", tone: "warn", href: "/ui?hold=1" },
              { key: "s-work", label: "กำลังซ่อม", tone: "primary", disabledReason: "ยังไม่มีคนรับงาน" },
              { key: "s-done", label: "เสร็จ", tone: "ok", disabledReason: "ต้องเริ่มงานก่อน" },
            ]}
          />

          <h3>ช่องข้อมูล</h3>
          <FieldGrid
            fields={[
              { label: "ความสำคัญ", value: <Pill tone="danger">สูง · เกินเกณฑ์แล้ว</Pill> },
              { label: "เครื่อง", value: <span className="mono">MC-000</span> },
              { label: "ค่าที่อ่านได้", value: <span className="mono">1,180 rpm</span> },
            ]}
          />

          <h3>กิจกรรม</h3>
          <ActivityList
            timezone="Asia/Bangkok"
            now={NOW}
            items={[
              { actor: "ระบบ", text: "ตัวอย่างเหตุการณ์ล่าสุด", at: "2026-12-05T07:41:00Z" },
              { actor: "ระบบ", text: "ตัวอย่างเหตุการณ์เมื่อวาน", at: "2026-12-04T07:32:00Z" },
            ]}
          />

          <h3>เส้นแนวโน้ม</h3>
          <p className="label">วาดเฉพาะเมื่อมีชุดค่าจริง ช่วงที่ไม่มีค่าจะเว้นว่าง ไม่ลากเส้นข้าม</p>
          <Sparkline points={SAMPLE_SERIES} threshold={80} label="ตัวอย่างค่าที่วัด 14 จุด เส้นประคือเกณฑ์ 80" width={180} height={36} />

          <h3>ขั้นตอนบนมือถือ</h3>
          <div className="ui-phone v3 phone">
            <StepCard n={1} text="ตัวอย่างขั้นตัดพลังงาน" page={{ href: "/ui", label: "หน้า 2" }} state="done" isolation>
              <span className="label">ขั้นตัดพลังงานคงสีแดงและขั้นตอนล็อกเดิม</span>
            </StepCard>
            <StepCard n={2} text="ตัวอย่างขั้นที่กำลังทำ" page={{ href: "/ui", label: "หน้า 4" }} state="current" />
          </div>

          <h3>หน้าคู่มือ</h3>
          <ManualViewer
            file="sample-manual.pdf"
            edition="3"
            page={4}
            pages={[3, 4, 5]}
            hrefFor={(n) => `/ui?page=${n}`}
            pdfHref="/ui"
            heading="Sample heading"
            paragraphs={["A sample paragraph before the cited text.", "The cited sentence is marked exactly where it appears.", "A paragraph after it."]}
            located={{ before: "", match: "The cited sentence is marked exactly where it appears.", after: "" }}
            footer="ตัวอย่างท้ายหน้า: เอกสาร ฉบับ และจำนวนหน้าที่อ่านแล้ว"
          />

          <h3>หน้าว่าง</h3>
          <EmptyState action={<a href="/ui">ตัวอย่างลิงก์ถัดไป</a>}>ยังไม่มีประวัติงานของเครื่องนี้ (ตัวอย่าง)</EmptyState>

          <h3>แผง</h3>
          <Panel title="ข้อมูลประกอบการซ่อม" aside="ที่มาของข้อมูล" id="ui-panel">
            <p>เนื้อหาในแผงตัวอย่าง</p>
          </Panel>

          <h3>แถบเมนูด้านข้าง</h3>
          <div className="ui-sidebars v3">
            <Sidebar
              initial="expanded"
              current="/board"
              groups={[
                { heading: null, items: [{ href: "/overview", label: "ภาพรวม" }, { href: "/board", label: "ใบงาน" }] },
                { heading: "วิศวกร", items: [{ href: "/review", label: "ตรวจขั้นตอน" }] },
              ]}
              counts={{ "/board": 4 }}
              plant={{ name: "1 สายการผลิต · 4 สถานี", detail: "ตัวอย่าง" }}
              person={{ name: "ตัวอย่าง ชื่อ", role: "หัวหน้ากะ" }}
              synthetic
              search={[{ label: "ใบงาน", href: "/board" }]}
              addHref="/ui"
            />
          </div>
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
