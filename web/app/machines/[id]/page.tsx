import Link from "next/link";

import { NotThere, NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { EmptyState, MachinePhoto, PageHeader, Panel, Pill, StatePill, Tabs } from "@/app/ui/v3/parts";
import { OUTCOME, figure, minutesText, plantDay, plantTime } from "@/lib/display";
import { machineDetail, type MachineDetail, type Watched } from "@/lib/floor";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { intervalText } from "@/lib/v3/crew";
import { priorityPill, statusPill } from "@/lib/v3/status";
import { currentRound } from "@/lib/work";
import "../../floor.css";

type Tab = "overview" | "history" | "manuals" | "rules";

/**
 * One machine, read-only (PLAN M9, DATA-MAP 6): what watches it, what an open
 * Finding read, its open and closed jobs, its PM tasks and its manuals. No run
 * hours and no trend chart: nothing records either, so neither is drawn.
 */
export default async function MachinePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/machines">
        <NotYours home={homeFor(account.role)} what="หน้าเครื่องจักรเป็นของหัวหน้ากะและวิศวกร" />
      </Shell>
    );
  }
  const { id } = await params;
  const asked = (await searchParams).tab;
  const tab: Tab = asked === "history" || asked === "manuals" || asked === "rules" ? asked : "overview";
  const [found, round] = await Promise.all([machineDetail(decodeURIComponent(id)), currentRound()]);
  if (found === null) {
    return (
      <DeskShell account={account} current="/machines">
        <div className="fl3">
          <NotThere home="/machines" what={`ไม่มีเครื่อง ${decodeURIComponent(id)} ในผังโรงงาน`} />
        </div>
      </DeskShell>
    );
  }
  const m = found.machine;
  const tz = round.timezone;
  const here = (t: Tab) => `/machines/${encodeURIComponent(m.machine_id)}${t === "overview" ? "" : `?tab=${t}`}`;
  const live = found.watched.filter((one) => one.live !== null);
  const top = found.open[0];

  return (
    <DeskShell account={account} current="/machines">
      <div className="fl3">
        <nav className="fl3-crumbs label" aria-label="ตำแหน่ง">
          <Link href="/machines">เครื่องจักร</Link> › {`สาย ${m.line_id}`} › {`สถานี ${m.seq}`}
        </nav>
        <PageHeader
          title={
            <span className="fl3-title">
              <MachinePhoto photo={m.photo} size={64} alt="" />
              <span>
                <span className="mono">{m.machine_id}</span>
                {live.map((one) => (
                  <span key={one.rule_id} className="fl3-flag">
                    <StatePill value={liveState(one)} />
                  </span>
                ))}
              </span>
            </span>
          }
          sub={[m.model, `สาย ${m.line_id}`, `สถานี ${m.seq}${m.station_name ? ` ${m.station_name}` : ""}`].join(" · ")}
        >
          <Link className="btn" href={`/report?machine=${encodeURIComponent(m.machine_id)}`}>
            แจ้งปัญหา
          </Link>
          {top && account.role === "supervisor" && (
            <Link className="btn primary" href={`/board?wo=${encodeURIComponent(top.ref)}`}>
              {`เปิดใบงาน #${top.ref}`}
            </Link>
          )}
        </PageHeader>
        {m.photo?.sample && <p className="meta fl3-credit">{`ภาพตัวอย่าง · ${m.photo.credit}`}</p>}
        <div className="fl3-tabs">
          <Tabs
            label="ส่วนของเครื่อง"
            tabs={[
              { label: "ภาพรวม", href: here("overview"), current: tab === "overview" },
              { label: "ประวัติงาน", href: here("history"), count: found.history.length, current: tab === "history" },
              { label: "คู่มือ", href: here("manuals"), count: found.manuals.length, current: tab === "manuals" },
              { label: "กฎและเกณฑ์", href: here("rules"), count: found.watched.length, current: tab === "rules" },
            ]}
          />
        </div>
        <div className="fl3-body">
          {tab === "overview" && <Overview found={found} tz={tz} here={here} />}
          {tab === "history" && <History found={found} tz={tz} />}
          {tab === "manuals" && <Manuals found={found} />}
          {tab === "rules" && <Rules found={found} />}
        </div>
      </div>
    </DeskShell>
  );
}

function liveState(one: Watched) {
  return one.live?.kind === "predicted"
    ? { label: one.live.eta ? "คาดว่าจะเกิน" : "คาดการณ์", tone: "warn" as const }
    : { label: "เกินเกณฑ์", tone: "danger" as const };
}

function comparison(one: Watched): string {
  return `${one.comparison === "above" ? "ไม่เกิน" : "ไม่ต่ำกว่า"} ${figure(one.threshold)}`;
}

function Overview({ found, tz, here }: { found: MachineDetail; tz: string; here: (t: Tab) => string }) {
  const live = found.watched.filter((one) => one.live !== null);
  const byComponent = new Map<string, Watched[]>();
  for (const one of found.watched) byComponent.set(one.component, [...(byComponent.get(one.component) ?? []), one]);
  return (
    <div className="fl3-split">
      <div className="fl3-main">
        {live.length > 0 ? (
          <div className="fl3-cards">
            {live.map((one) => (
              <div key={one.rule_id} className={`fl3-card ${one.live?.kind === "predicted" ? "warn" : "danger"}`}>
                <p className="label">{one.metric_title ?? one.metric_name}</p>
                <p className="fl3-big mono">{one.live?.value !== null && one.live?.value !== undefined ? figure(one.live.value) : "ไม่มีค่า"}</p>
                <p className="label">
                  {`เกณฑ์ ${comparison(one)} · rules.yaml`}
                  {one.live?.eta && ` · ถึงเกณฑ์ราว ${plantTime(one.live.eta, tz)} น.`}
                </p>
                <p className="meta">{`ตรวจพบ ${plantTime(one.live!.detected_at, tz)} น.`}</p>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState>ไม่มีสัญญาณผิดปกติที่เปิดอยู่บนเครื่องนี้ · ระบบยังไม่เก็บค่าที่อ่านย้อนหลัง จึงไม่มีกราฟแนวโน้ม</EmptyState>
        )}
        <Panel title="ประวัติงานล่าสุด" aside={<Link href={here("history")}>ดูทั้งหมด</Link>} id="hist-h">
          <HistoryRows found={found} tz={tz} limit={5} />
        </Panel>
      </div>
      <aside className="fl3-side">
        <Panel title="ใบงานที่เปิดอยู่" id="open-h">
          {found.open.length === 0 ? (
            <p className="label">ไม่มีใบงานที่เปิดอยู่</p>
          ) : (
            <ul className="fl3-list">
              {found.open.map((one) => (
                <li key={one.ref}>
                  <b>{one.title}</b>
                  <span className="fl3-pills">
                    <span className="mono label">{`#${one.ref}`}</span>
                    <StatePill value={statusPill(one.status)} />
                    <StatePill value={priorityPill(one)} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="ชิ้นส่วนที่เฝ้าดู" aside="จาก rules.yaml" id="comp-h">
          <ul className="fl3-list">
            {found.components.map((component) => {
              const rules = byComponent.get(component) ?? [];
              const hot = rules.find((one) => one.live !== null);
              return (
                <li key={component} className="fl3-row">
                  <span className="mono">{component}</span>
                  {hot ? (
                    <StatePill value={liveState(hot)} dot />
                  ) : rules.length === 0 ? (
                    <span className="label">ไม่มีกฎเฝ้าดู</span>
                  ) : (
                    <span className="label">ไม่มีรายการเปิด</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title="บำรุงรักษาตามรอบ (PM)" id="pm-h">
          {found.pm.length === 0 ? (
            <p className="label">ไม่มีงาน PM ของเครื่องนี้ในตาราง</p>
          ) : (
            <ul className="fl3-list">
              {found.pm.map((one) => (
                <li key={one.pm_task_ref} className="fl3-row">
                  <span>{one.title ?? one.pm_task_ref}</span>
                  <span className="label">{`${intervalText(one.interval_hours)} · ครบ ${plantDay(one.due_at, tz)}`}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </aside>
    </div>
  );
}

function HistoryRows({ found, tz, limit }: { found: MachineDetail; tz: string; limit?: number }) {
  const rows = limit ? found.history.slice(0, limit) : found.history;
  if (rows.length === 0) return <p className="label">ยังไม่มีงานที่ปิดแล้วบนเครื่องนี้</p>;
  return (
    <table className="fl3-table">
      <thead>
        <tr>
          <th scope="col">ปิดเมื่อ</th>
          <th scope="col">งาน</th>
          <th scope="col">ผล</th>
          <th scope="col">ช่าง</th>
          <th scope="col">เวลา</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((one) => (
          <tr key={one.ref}>
            <td className="mono">{plantDay(one.closed_at, tz)}</td>
            <td>
              {one.title}
              {one.note && <span className="label fl3-sub">{`“${one.note}”`}</span>}
            </td>
            <td>{OUTCOME[one.outcome] ?? one.outcome}</td>
            <td>{one.by.join(", ") || "ไม่มีชื่อ"}</td>
            <td>{minutesText(one.minutes)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function History({ found, tz }: { found: MachineDetail; tz: string }) {
  return (
    <Panel title="ประวัติงาน" aside={`ล่าสุด ${found.history.length} งาน`} id="all-h">
      <HistoryRows found={found} tz={tz} />
    </Panel>
  );
}

function Manuals({ found }: { found: MachineDetail }) {
  return (
    <Panel title={`คู่มือของรุ่น ${found.machine.model}`} aside="ฉบับที่ใช้อยู่" id="man-h">
      {found.manuals.length === 0 ? (
        <EmptyState>ยังไม่มีคู่มือของรุ่นนี้ในระบบ</EmptyState>
      ) : (
        <ul className="fl3-list">
          {found.manuals.map((one) => (
            <li key={one.document_id} className="fl3-row">
              <span>
                <b>{one.title}</b>
                <span className="label fl3-sub">{[one.edition ? `ฉบับ ${one.edition}` : null, one.filename].filter(Boolean).join(" · ")}</span>
              </span>
              <a href={`/manual/${encodeURIComponent(one.document_id)}`}>เปิด</a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Rules({ found }: { found: MachineDetail }) {
  return (
    <Panel title="กฎที่เฝ้าดูรุ่นนี้" aside="rules.yaml" id="rules-h">
      <table className="fl3-table">
        <thead>
          <tr>
            <th scope="col">กฎ</th>
            <th scope="col">ชิ้นส่วน</th>
            <th scope="col">ค่า</th>
            <th scope="col">เกณฑ์</th>
            <th scope="col">ความสำคัญ</th>
          </tr>
        </thead>
        <tbody>
          {found.watched.map((one) => (
            <tr key={one.rule_id}>
              <td>
                {one.title ?? one.rule_id}
                <span className="label mono fl3-sub">{one.rule_id}</span>
              </td>
              <td className="mono">{one.component}</td>
              <td>
                {one.metric_title ?? one.metric_name}
                <span className="label mono fl3-sub">{one.metric_name}</span>
              </td>
              <td className="mono">{comparison(one)}</td>
              <td>
                <StatePill value={priorityPill({ severity: one.severity })} />
                {one.safety_critical && (
                  <>
                    {" "}
                    <Pill tone="danger">ความปลอดภัย</Pill>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
