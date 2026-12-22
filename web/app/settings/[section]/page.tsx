import Link from "next/link";
import { notFound } from "next/navigation";

import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { EmptyState, FilterChips, PageHeader } from "@/app/ui/v3/parts";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { SECTIONS, type Settings, sectionOf, settings } from "@/lib/settings";
import "../../floor.css";

/**
 * The plant's configuration, read-only (PHASE-2 item 4, ADR-151).
 *
 * The YAML files are the source and stay so: real data loads by replacing them
 * (CLAUDE.md), and the comments in them say where each value came from. So
 * each page shows the tables the system resolved from one file, then the file
 * itself with its comments, and a link to download it. The report at the top
 * is the loader run again on the files as they are now. Nothing here edits a
 * value; the edit page checks a copy and hands it back as a download (ADR-154).
 */
export default async function SettingsSection({ params }: { params: Promise<{ section: string }> }) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/settings">
        <NotYours home={homeFor(account.role)} what="หน้าตั้งค่าเป็นของหัวหน้ากะและวิศวกร" />
      </Shell>
    );
  }
  const one = sectionOf((await params).section);
  if (!one) notFound();
  const all = await settings();
  const file = all.files.find((each) => each.name === one.file);
  return (
    <DeskShell account={account} current="/settings">
      <div className="fl3">
        <PageHeader
          title="ตั้งค่า"
          sub="ค่าทั้งหมดมาจากไฟล์ YAML ที่ระบบโหลด หน้าจอนี้ไม่บันทึกค่า แก้สำเนาแล้วตรวจได้ แต่ต้องให้วิศวกรนำไฟล์ไปใช้และเริ่มระบบใหม่"
          below={
            <FilterChips
              label="ไฟล์ตั้งค่า"
              chips={SECTIONS.map((each) => ({
                label: each.label,
                href: `/settings/${each.section}`,
                selected: each.section === one.section,
              }))}
            />
          }
        />
        <div className="fl3-body">
          <Report all={all} />
          {one.section === "plant" && <Plant all={all} />}
          {one.section === "rules" && <Rules all={all} />}
          {one.section === "policy" && <Policy all={all} />}
          {file && (
            <section className="v3-panel" aria-labelledby="file-h">
              <div className="v3-panel-head">
                <h2 id="file-h" className="mono">{file.name}</h2>
                <span style={{ display: "flex", gap: "0.5rem" }}>
                  {file.readable && (
                    <Link className="v3-chip" href={`/settings/${one.section}/edit`}>
                      แก้สำเนาแล้วตรวจ
                    </Link>
                  )}
                  <a className="v3-chip" href={`/settings/${one.section}/download`} download={file.name}>
                    ดาวน์โหลดเป็น YAML
                  </a>
                </span>
              </div>
              <p className="meta" style={{ padding: "0 1rem" }}>
                ไฟล์ทั้งไฟล์ รวมหมายเหตุที่บอกที่มาของแต่ละค่า
                {!file.readable
                  ? " · อ่านไฟล์นี้ไม่ได้"
                  : file.as_loaded
                    ? ""
                    : " · ไฟล์นี้เปลี่ยนไปจากที่ API โหลดไว้ ค่าที่ใช้อยู่ยังเป็นของเดิมจนกว่าจะเริ่มระบบใหม่"}
              </p>
              <pre className="mono" role="region" tabIndex={0} aria-label={`เนื้อหาไฟล์ ${file.name}`} style={{ margin: 0, padding: "0.75rem 1rem", overflowX: "auto", whiteSpace: "pre", fontSize: "0.8125rem", lineHeight: 1.5 }}>
                {file.text}
              </pre>
            </section>
          )}
        </div>
      </div>
    </DeskShell>
  );
}

/** The loader run again on the files on disk, and which ones differ from what is running. */
function Report({ all }: { all: Settings }) {
  const changed = all.files.filter((each) => !each.as_loaded).map((each) => each.name);
  return (
    <section className="v3-panel" aria-labelledby="report-h">
      <div className="v3-panel-head">
        <h2 id="report-h">ผลตรวจไฟล์ตั้งค่า</h2>
        <span className="meta">{all.valid ? "ผ่าน" : "ไม่ผ่าน"}</span>
      </div>
      <ul style={{ margin: 0, padding: "0.5rem 1rem 0.75rem 2rem" }}>
        <li>
          {all.valid
            ? `ไฟล์ทั้ง ${all.files.length} ไฟล์ตรวจผ่านด้วยตัวตรวจเดียวกับที่ระบบใช้ตอนเริ่ม`
            : "ไฟล์บนดิสก์ตรวจไม่ผ่าน ระบบที่ทำงานอยู่ยังใช้ค่าที่โหลดไว้ แต่จะเริ่มใหม่ไม่ได้จนกว่าจะแก้:"}
        </li>
        {all.problems.map((problem, index) => (
          <li key={index} className="mono" style={{ whiteSpace: "pre-wrap" }}>
            {problem}
          </li>
        ))}
        <li>
          {changed.length === 0
            ? "ไฟล์บนดิสก์ตรงกับที่ API โหลดไว้ตอนเริ่ม (worker โหลดไฟล์เดียวกันเมื่อเริ่มของมันเอง)"
            : `${changed.join(", ")} เปลี่ยนไปจากที่ API โหลดไว้ มีผลเมื่อเริ่มระบบใหม่ทั้ง API และ worker`}
        </li>
      </ul>
    </section>
  );
}

function Plant({ all }: { all: Settings }) {
  return (
    <>
      <section className="v3-panel" aria-labelledby="machines-h">
        <div className="v3-panel-head">
          <h2 id="machines-h">เครื่องจักรและสถานี</h2>
          <span className="meta">{`${all.machines.length} เครื่อง · เขตเวลา ${all.timezone}`}</span>
        </div>
        {all.machines.length === 0 ? (
          <EmptyState>ผังโรงงานยังไม่มีเครื่องจักร</EmptyState>
        ) : (
          <table className="fl3-table">
            <thead>
              <tr>
                <th scope="col">เครื่อง</th>
                <th scope="col">รุ่น</th>
                <th scope="col">สาย</th>
                <th scope="col">สถานี</th>
              </tr>
            </thead>
            <tbody>
              {all.machines.map((m) => (
                <tr key={m.machine_id}>
                  <th scope="row">
                    <Link className="mono" href={`/machines/${encodeURIComponent(m.machine_id)}`}>
                      {m.machine_id}
                    </Link>
                  </th>
                  <td>{m.model}</td>
                  <td className="mono">{m.line_id}</td>
                  <td>
                    <span className="mono">{m.station_id}</span>
                    {m.station_name && ` · ${m.station_name}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="v3-panel" aria-labelledby="shifts-h">
        <div className="v3-panel-head">
          <h2 id="shifts-h">กะ</h2>
        </div>
        <table className="fl3-table">
          <thead>
            <tr>
              <th scope="col">กะ</th>
              <th scope="col">เริ่ม</th>
              <th scope="col">เลิก</th>
            </tr>
          </thead>
          <tbody>
            {all.shifts.map((s) => (
              <tr key={s.shift_id}>
                <th scope="row" className="mono">{s.shift_id}</th>
                <td className="mono">{s.starts_at}</td>
                <td className="mono">{s.ends_at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="v3-panel" aria-labelledby="skills-h">
        <div className="v3-panel-head">
          <h2 id="skills-h">ทักษะ</h2>
          <Link className="v3-chip" href="/technicians">
            ช่างและทักษะของแต่ละคน
          </Link>
        </div>
        <table className="fl3-table">
          <thead>
            <tr>
              <th scope="col">รหัส</th>
              <th scope="col">ชื่อที่แสดง</th>
            </tr>
          </thead>
          <tbody>
            {all.skills.map((s) => (
              <tr key={s.skill}>
                <th scope="row" className="mono">{s.skill}</th>
                <td>{s.name ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function Rules({ all }: { all: Settings }) {
  return (
    <section className="v3-panel" aria-labelledby="rules-h">
      <div className="v3-panel-head">
        <h2 id="rules-h">กฎและเกณฑ์</h2>
        <span className="meta">{`${all.rules.length} กฎ · ที่มาของแต่ละเกณฑ์อยู่ในหมายเหตุของไฟล์ด้านล่าง`}</span>
      </div>
      <table className="fl3-table">
        <thead>
          <tr>
            <th scope="col">กฎ</th>
            <th scope="col">รุ่น</th>
            <th scope="col">ชิ้นส่วน</th>
            <th scope="col">ค่าที่วัด</th>
            <th scope="col">เกณฑ์</th>
            <th scope="col">ความรุนแรง</th>
          </tr>
        </thead>
        <tbody>
          {all.rules.map((r) => (
            <tr key={r.rule_id}>
              <th scope="row" className="mono">{r.rule_id}</th>
              <td>{r.machine_model}</td>
              <td>{r.component}</td>
              <td>{r.metric}</td>
              <td className="mono">
                {`${r.comparison === "above" ? ">" : "<"} ${r.threshold}`}
                {r.for_seconds > 0 && ` นาน ${r.for_seconds} วินาที`}
              </td>
              <td>
                {r.severity}
                {r.safety_critical && " · เกี่ยวกับความปลอดภัย"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Policy({ all }: { all: Settings }) {
  return (
    <section className="v3-panel" aria-labelledby="policy-h">
      <div className="v3-panel-head">
        <h2 id="policy-h">ค่าที่ใช้บ่อย</h2>
        <span className="meta">ค่าอื่นทั้งหมดอยู่ในไฟล์ด้านล่าง</span>
      </div>
      <dl className="v3-fields">
        <div>
          <dt>ใบงานไปที่</dt>
          <dd className="mono">{all.destination}</dd>
        </div>
        <div>
          <dt>วัดซ้ำได้กี่ครั้งก่อนต้องถามวิศวกร</dt>
          <dd className="mono">{all.measure_attempts}</dd>
        </div>
      </dl>
    </section>
  );
}
