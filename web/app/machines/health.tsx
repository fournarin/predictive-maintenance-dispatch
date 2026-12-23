import { SEVERITY, plantDateTime } from "@/lib/display";
import type { MachineHealthOverview } from "@/lib/overview";

/** Rows a list shows before it says how many more there are: the board's page size (PLAN 7.2). */
const HEALTH_ROWS = 50;

/**
 * Which machines fail most, and what is wrong with them now: two lists and never
 * one blended score (ADR-072 §2). It moved here from the overview (ADR-158),
 * because it is read to plan a week and not to decide a shift.
 */
export function MachineHealth({ health, timezone: tz }: { health: MachineHealthOverview; timezone: string }) {
  // Machines with a signal are all listed, quiet ones only while the list is short.
  const loud = health.by_now.filter((row) => row.now.open_findings > 0);
  const quiet = health.by_now.filter((row) => row.now.open_findings === 0);
  const quietShown = loud.length + quiet.length <= HEALTH_ROWS ? quiet : [];
  const nowRows = [...loud, ...quietShown];
  const quietCount = quiet.length - quietShown.length;
  return (
    <section className="v3-panel fl3-health" aria-labelledby="health-h">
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
                        ปิดงานแบบไม่พบปัญหา {row.history.false_alarms} ครั้ง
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
            <p className="label">{`อีก ${quietCount} เครื่องไม่มีสัญญาณผิดปกติ`}</p>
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
          {health.unplaced_machines.join(", ")} ไม่ได้อยู่ในสองรายการข้างบน
          เพราะผังไม่รู้จัก
        </p>
      )}
      </div>
    </section>
  );
}
