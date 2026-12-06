import Link from "next/link";

import { KeepFresh } from "@/app/ui/keep-fresh";
import { Avatar, MachinePhoto, PageHeader, Pill, StatePill } from "@/app/ui/v3/parts";
import { machines, technicians } from "@/lib/floor";
import { CREW_PILL, crewState } from "@/lib/v3/crew";
import "./overview-v3.css";
import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";

import { LineDiagram, LineFaults } from "@/app/overview/line-diagram";
import { SEVERITY, plantDateTime, plantTime } from "@/lib/display";
import { lineOverview, machineHealth } from "@/lib/overview";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";

/**
 * Where "monitor and predict" becomes something a person can point at.
 *
 * The shift and the line come from `/overview/line` (the round's own figures,
 * ADR-050), machine health from `/overview/health`, the crew from
 * `/technicians` and the machines from `/machines` (PLAN M8). The page counts
 * and filters what those return - stations in a state, who is free by
 * `crewState` - and works out no figure of its own about the shift: a screen
 * with its own arithmetic is a second opinion nobody can reconcile with the
 * first (ADR-063).
 *
 * The line it may not cross is operational state somebody can act on now. The
 * test for every element is one question - when this number is bad, who does
 * what immediately? A monthly chart has no answer; "six symptoms with no
 * playbook" answers instantly.
 */
export default async function OverviewPage() {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/overview">
        <NotYours
          home={homeFor(account.role)}
          what="หน้านี้เป็นของหัวหน้ากะและวิศวกร"
        />
      </Shell>
    );
  }

  const [overview, health] = await Promise.all([
    lineOverview(),
    machineHealth(),
  ]);
  const shift = overview.shift;
  const load =
    shift.load_ratio === null ? null : Math.round(shift.load_ratio * 100);

  const all = await machines().catch(() => null);
  const crew = await technicians().catch(() => null);
  const photoOf = new Map((all ?? []).map((m) => [m.machine_id, m.photo ?? null]));
  const stations = overview.lines.flatMap((line) => line.stations);
  const over = stations.filter((one) => one.state === "over_threshold");
  const soon = stations.filter((one) => one.state === "predicted");
  const onShift = crew?.filter((one) => one.on_shift) ?? [];
  const free = onShift.filter((one) => crewState(one) === "free").length;
  const tz = overview.timezone;
  // At 400 machines a list of every one is 400 rows of "nothing" (PLAN 7.2):
  // machines with a signal are all listed, quiet ones only while the list is short.
  const loud = health.by_now.filter((row) => row.now.open_findings > 0);
  const quiet = health.by_now.filter((row) => row.now.open_findings === 0);
  const quietShown = loud.length + quiet.length <= HEALTH_ROWS ? quiet : [];
  const nowRows = [...loud, ...quietShown];
  const quietCount = quiet.length - quietShown.length;

  return (
    <DeskShell account={account} current="/overview">
      <KeepFresh seconds={60} />
      <div className="ov3">
        <PageHeader title="ภาพรวม" sub={`สายการผลิต · อัปเดต ${plantTime(overview.at, tz)} น.`} />
        <p className="label ov3-lead">
          ดูว่าเครื่องไหนกำลังมีปัญหา หรือกำลังจะมี และกะนี้มีงานมากแค่ไหน งานที่ต้องตัดสินใจอยู่ที่ <Link href="/board">ใบงาน</Link>
        </p>
        <div className="ov3-body">
          <div className="ov3-kpis">
            <Kpi label="เครื่องที่เฝ้าดู" value={all ? String(all.length) : "—"} sub={`${overview.lines.length} สาย · ${stations.length} สถานี`} />
            <Kpi label="เกินเกณฑ์ตอนนี้" value={String(over.length)} tone={over.length ? "danger" : undefined} sub="สถานี" />
            <Kpi label="คาดว่าจะเกิน" value={String(soon.length)} tone={soon.length ? "warn" : undefined} sub="สถานี" />
            <Kpi label="ใบงานเปิดอยู่" value={String(shift.open_orders)} sub={shift.held > 0 ? `ระบบกันไว้ ${shift.held}` : undefined} />
            <Kpi
              label={crew ? "ช่างว่างตอนนี้ / ในกะ" : "ช่างในกะ"}
              value={crew ? `${free} / ${onShift.length}` : String(shift.technicians_on_shift)}
            />
          </div>

          <section className="v3-panel" aria-labelledby="load-h">
            <div className="v3-panel-head">
              <h2 id="load-h">ภาระงานของกะ</h2>
              <span className="label">{`ใช้ไป ${shift.committed_minutes} จาก ${shift.capacity_minutes} นาที-คน`}</span>
            </div>
            <div className="v3-panel-body ov3-load">
              <div className="ov3-gauge-row">
                <span className={`ov3-big ${shift.band}`}>{load === null ? "ไม่มีรอบ" : `${load}%`}</span>
                <span className={`ov3-mode ${shift.band}`}>{MODE[shift.band] ?? shift.band}</span>
              </div>
              <Gauge ratio={shift.load_ratio} light={shift.light_below} heavy={shift.heavy_at_or_above} />
              <p>{shift.summary}</p>
            </div>
          </section>

          {crew && (
            <section className="v3-panel" aria-labelledby="crew-h">
              <div className="v3-panel-head">
                <h2 id="crew-h">ช่างในกะ</h2>
                <Link href="/technicians" className="label ov3-target">{`ดูช่างทั้งหมด ${crew.length} คน`}</Link>
              </div>
              <div className="v3-panel-body">
                {onShift.length === 0 ? (
                  <p className="label">ยังไม่มีช่างในกะนี้</p>
                ) : (
                  <ul className="ov3-crew">
                    {onShift.map((one) => (
                      <li key={one.user}>
                        <span className="ov3-person">
                          <Avatar name={one.name} size={28} />
                          {one.name}
                        </span>
                        <StatePill value={CREW_PILL[crewState(one)]} />
                        <span className="label ov3-jobs">
                          {one.holding.length === 0
                            ? "ไม่มีงานในมือ"
                            : one.holding.map((job) => `${job.ref} · ${job.title}`).join(" · ")}
                          {one.proposed > 0 && ` · รอยืนยันอีก ${one.proposed}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          <div className="ov3-split">
            <div className="ov3-main">
              {overview.lines.map((line) => (
                <section key={line.line_id} className="v3-panel" aria-labelledby={`line-${line.line_id}`}>
                  <div className="v3-panel-head">
                    <h2 id={`line-${line.line_id}`}>
                      ผังสายการผลิต <span className="meta">({line.line_id})</span>
                    </h2>
                    <span className="meta">{`${line.stations.length} สถานี`}</span>
                  </div>
                  <div className="v3-panel-body">
                    <LineDiagram line={line} />
                    <LineFaults line={line} timezone={tz} />
                  </div>
                </section>
              ))}
              {overview.unplaced_machines.length > 0 && (
                <p className="ov3-warn">
                  เครื่องที่มีอาการแต่ยังไม่ได้อยู่ในผังสถานี วาดบนสายไม่ได้: {overview.unplaced_machines.join(", ")}
                </p>
              )}
            </div>
            <aside className="ov3-side">
              <section className="v3-panel" aria-labelledby="first-h">
                <div className="v3-panel-head">
                  <h2 id="first-h">ต้องดูก่อน</h2>
                </div>
                <div className="v3-panel-body">
                  {over.length + soon.length === 0 ? (
                    <p className="label">ไม่มีสถานีที่เกินเกณฑ์หรือคาดว่าจะเกิน</p>
                  ) : (
                    <ul className="ov3-first">
                      {[...over, ...soon].map((one) => (
                        <li key={one.station_id}>
                          <MachinePhoto photo={one.machine_id ? photoOf.get(one.machine_id) : null} size={40} alt="" />
                          <span className="ov3-first-t">
                            {one.machine_id ? (
                              <Link href={`/machines/${encodeURIComponent(one.machine_id)}`}>
                                <b className="mono">{one.machine_id}</b>
                              </Link>
                            ) : (
                              <b>{one.station_id}</b>
                            )}
                            <span className="label">{`${one.station_id} · ${one.symptom_title ?? "มีสัญญาณผิดปกติ"}`}</span>
                          </span>
                          {one.state === "over_threshold" ? (
                            <Pill tone="danger">เกินเกณฑ์</Pill>
                          ) : (
                            <Pill tone="warn">{one.eta ? `คาด ${plantTime(one.eta, tz)}` : "คาดการณ์"}</Pill>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link href="/machines" className="label ov3-target">{all ? `ดูเครื่องทั้งหมด ${all.length} เครื่อง` : "ดูเครื่องทั้งหมด"}</Link>
                </div>
              </section>
            </aside>
          </div>

      <section className="v3-panel ov3-health" aria-labelledby="health-h">
        <div className="v3-panel-head"><h2 id="health-h">สุขภาพเครื่องจักร</h2></div>
        <div className="v3-panel-body">

        <p className="muted">
          {/* Below a week no machine has a rate, and a list headed "fails
            most" would be ordered by nothing (ADR-116, fourth trial, 4). */}
          {health.history_too_short !== null || health.observed_from === null
            ? `${health.history_too_short ?? ""} ด้านล่างคือเรื่องที่ค้างอยู่ตอนนี้`
            : `นับจากใบงานที่ปิดแล้วในช่วง ${plantDateTime(
                health.observed_from,
                tz,
              )} ถึง ${plantDateTime(health.observed_to ?? health.at, tz)} รวม ${Math.round(
                health.observed_days,
              )} วัน`}
        </p>

        <div className="health">
          {health.observed_from !== null && health.history_too_short === null && (
            <div className="card">
              <h3>เสียบ่อยที่สุดในช่วงที่นับ</h3>
              <ol className="health-list">
                {health.by_history.slice(0, HEALTH_ROWS).map((row) => (
                  <li key={`history-${row.machine_id}`}>
                    <strong>{row.machine_id}</strong>{" "}
                    <span className="muted">
                      {row.history.failures_per_100_days === null
                        ? "ข้อมูลยังน้อยเกินไป"
                        : `${row.history.failures_per_100_days.toFixed(1)} ครั้งต่อ 100 วัน`}
                    </span>
                    <br />
                    <span className="muted">{row.history.reason}</span>
                    {/* Displayed, never ranked on: a machine somebody was sent to
                      for nothing has a rule problem rather than a machine
                      problem (ADR-076 section 3). */}
                    {row.history.false_alarms > 0 && (
                      <>
                        <br />
                        <span className="muted">
                          ปิดงานแบบไม่พบปัญหา {row.history.false_alarms} ครั้ง —
                          เป็นหลักฐานเรื่องกฎ ไม่ใช่เรื่องเครื่อง
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ol>
              {health.by_history.length > HEALTH_ROWS && (
                <p className="label">{`แสดง ${HEALTH_ROWS} อันดับแรกจาก ${health.by_history.length} เครื่อง`}</p>
              )}
            </div>
          )}

          <div className="card">
            <h3>สัญญาณผิดปกติที่ค้างอยู่ตอนนี้</h3>
            <p className="muted">นับเฉพาะสิ่งที่เซนเซอร์ตรวจพบ งานจากการแจ้งซ่อมและงานตามแผนดูที่กระดานงาน</p>
            <ol className="health-list">
              {nowRows.map((row) => (
                <li key={`now-${row.machine_id}`}>
                  <strong>{row.machine_id}</strong>{" "}
                  <span className="muted">
                    {row.now.open_findings === 0
                      ? "ไม่มีสัญญาณผิดปกติ"
                      : `${row.now.open_findings} เรื่อง · หนักสุดระดับ${SEVERITY[row.now.highest_severity ?? ""] ?? "-"}`}
                  </span>
                  <br />
                  <span className="muted">{row.now.reason}</span>
                </li>
              ))}
            </ol>
            {quietCount > 0 && (
              <p className="label">{`อีก ${quietCount} เครื่องไม่มีสัญญาณผิดปกติ · ดูทุกเครื่องที่ `}<Link href="/machines">เครื่องจักร</Link></p>
            )}
          </div>
        </div>

        {/* Principle 5, where it matters: the caveat belongs next to the number
            a person is deciding from, not in a document they will not open. */}
        <details>
          <summary className="muted">ตัวเลขในส่วนนี้มีข้อจำกัดอะไรบ้าง</summary>
          <ul className="muted">
            {health.absent.map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
        </details>

        {health.unplaced_machines.length > 0 && (
          <p className="muted">
            เครื่องที่มีประวัติแต่ไม่อยู่ในผัง:{" "}
            {health.unplaced_machines.join(", ")} — ไม่ได้อยู่ในสองรายการข้างบน
            เพราะผังไม่รู้จัก
          </p>
        )}
        </div>
      </section>
        </div>
      </div>
    </DeskShell>
  );
}

/** Rows a list shows before it says how many more there are: the board's page size (PLAN 7.2). */
const HEALTH_ROWS = 50;

/** The dispatcher's mode, in the words the gate uses (ADR-011). */
const MODE: Readonly<Record<string, string>> = { light: "งานเบา", normal: "ปกติ", heavy: "งานแน่น" };

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" | "warn" }) {
  return (
    <div className="ov3-kpi">
      <p className="label">{label}</p>
      <p className={`ov3-kpi-v mono${tone ? ` ${tone}` : ""}`}>{value}</p>
      {sub && <p className="meta">{sub}</p>}
    </div>
  );
}

/**
 * The load against the gate's two boundaries, both read from policy.yaml
 * through the API (PLAN M8): the bands are drawn where the round draws them.
 */
function Gauge({ ratio, light, heavy }: { ratio: number | null; light: number; heavy: number }) {
  const at = ratio === null ? null : Math.min(Math.max(ratio, 0), 1);
  return (
    <div className="ov3-gauge" role="img" aria-label={`ภาระงาน ${ratio === null ? "ไม่มีรอบ" : `${Math.round(ratio * 100)}%`} · เบาต่ำกว่า ${Math.round(light * 100)}% · แน่นตั้งแต่ ${Math.round(heavy * 100)}%`}>
      <div className="ov3-gauge-bar">
        <span className="light" style={{ width: `${light * 100}%` }} />
        <span className="normal" style={{ width: `${(heavy - light) * 100}%` }} />
        <span className="heavy" style={{ width: `${(1 - heavy) * 100}%` }} />
        {at !== null && <i style={{ left: `${at * 100}%` }} />}
      </div>
      <div className="ov3-gauge-scale meta">
        <span style={{ left: `${light * 100}%` }}>{`${Math.round(light * 100)}%`}</span>
        <span style={{ left: `${heavy * 100}%` }}>{`${Math.round(heavy * 100)}%`}</span>
      </div>
      <p className="label">{`เบา ต่ำกว่า ${Math.round(light * 100)}% · ปกติ · แน่น ตั้งแต่ ${Math.round(heavy * 100)}% (policy.yaml)`}</p>
    </div>
  );
}
