import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { EmptyState, PageHeader, Panel } from "@/app/ui/v3/parts";
import { homeFor } from "@/lib/screens";
import Link from "next/link";

import { estimateProposals, thresholdProposals } from "@/lib/loops";
import type { ThresholdLine } from "@/lib/loops";
import { ROLE_NAMES, requireAccount } from "@/lib/session";

/**
 * What the finished jobs and the false alarms say, and no button that acts on it.
 *
 * ADR-022 is one sentence - every improvement loop proposes rather than changes -
 * and this screen is where somebody finally reads a proposal. Two things about
 * the layout follow from it:
 *
 * The refusals are shown beside the proposals rather than filtered out. "This
 * threshold is not firing on nothing" and "there is no evidence yet" are
 * different answers, and a screen that rendered both as an empty list would hide
 * the difference (ADR-073 §5, principle 5). The safety-linked rule is the
 * clearest case: its refusal is permanent and is the invariant made visible.
 *
 * Applying either is a person's own act, in the place that records who did it -
 * the playbook's approval for a duration, the rules file for a threshold. So
 * each proposal ends with the edit to make rather than a button, and the exact
 * line is printed for the threshold because a number retyped from memory is the
 * defect the whole screen exists to catch (ADR-087 §3).
 */
export default async function LoopsPage() {
  const account = await requireAccount();
  if (account.role !== "engineer" && account.role !== "supervisor") {
    return (
      <Shell account={account} current="/loops">
        <NotYours home={homeFor(account.role)} what="หน้านี้เป็นของวิศวกร" />
      </Shell>
    );
  }

  const [estimates, thresholds] = await Promise.all([
    estimateProposals(),
    thresholdProposals(),
  ]);
  const priced = estimates.filter((line) => line.proposal !== null);
  const quiet = estimates.filter((line) => line.proposal === null);
  const proposed = thresholds.filter((line) => line.proposal !== null);
  const refused = thresholds.filter((line) => line.proposal === null);

  return (
    <DeskShell account={account} current="/loops">
      <PageHeader title="ข้อเสนอจากงานที่ปิดแล้ว" sub={ROLE_NAMES[account.role]} />
      <div className="v3-page">
        <p className="label v3-lead">
          ระบบคำนวณให้ตอนที่เปิดหน้านี้ ไม่ได้เก็บไว้และไม่ได้ตั้งเวลารัน
          ตัวเลขทุกตัวที่นี่เป็นข้อเสนอเท่านั้น — ไม่มีปุ่มไหนแก้ค่าจริงให้
          คนเป็นผู้แก้เอง ในที่ที่บันทึกว่าใครแก้
        </p>

        <Panel id="loops-minutes" title="1 · เวลามาตรฐานของขั้นตอนซ่อม" aside={`${priced.length} ข้อเสนอ`}>
          {priced.length === 0 ? (
            <EmptyState>ยังไม่มีข้อเสนอ — งานที่ปิดแล้วยังน้อยกว่าเกณฑ์ หรือค่ากลางตรงกับค่าที่ตั้งไว้อยู่แล้ว</EmptyState>
          ) : (
            <div className="v3-table-scroll">
              <table className="v3-table">
                <thead>
                  <tr>
                    <th scope="col">ขั้นตอนซ่อม</th>
                    <th scope="col">เหตุผล</th>
                    <th scope="col" className="num">ตั้งไว้ → เสนอ</th>
                    <th scope="col">หลักฐาน</th>
                    <th scope="col">จะใช้ค่านี้</th>
                  </tr>
                </thead>
                <tbody>
                  {priced.map((line) => {
                    const one = line.proposal!;
                    return (
                      <tr key={`${line.symptom_code}/${line.machine_model}`}>
                        <th scope="row">
                          <strong>{line.symptom_title ?? line.symptom_code}</strong>
                          <span className="v3-table-sub mono">{line.machine_model}</span>
                        </th>
                        <td>
                          {one.reason}
                          {one.capped && (
                            <p className="v3-note warn v3-table-note">
                              หลักฐานบอก {one.median_minutes} นาที แต่หนึ่งรอบขยับได้ไม่เกิน 20%
                              แปลว่าค่าที่ตั้งไว้ห่างจากความจริงมากกว่าที่รอบเดียวจะแก้ได้
                            </p>
                          )}
                          {line.playbook_status === "needs_review" && (
                            <p className="v3-note warn v3-table-note">
                              ขั้นตอนชุดนี้รอรีวิวอยู่ เพราะคู่มือที่อ้างถึงถูกเปลี่ยน
                              แต่ยังถูกส่งให้ช่างและยังใช้คิดโหลดกะอยู่
                            </p>
                          )}
                        </td>
                        <td className="num">{`${one.current_minutes} → ${one.proposed_minutes} นาที`}</td>
                        <td>
                          จาก {one.observations} ใบ · สั้นสุด {one.shortest_minutes} นาที · ยาวสุด{" "}
                          {one.longest_minutes} นาที · ค่ากลาง {one.median_minutes} นาที
                          {one.no_problem_found > 0 && ` · ไม่พบปัญหา ${one.no_problem_found} ใบ`}
                          {one.without_repair_time > 0 && ` · ไม่มีเวลาทำงานบันทึกไว้ ${one.without_repair_time} ใบ`}
                        </td>
                        <td>
                          วิศวกรกรอก {one.proposed_minutes} ตอนอนุมัติ ขั้นตอนซ่อมของอาการนี้ใน{" "}
                          <Link href="/review">คิวรีวิว</Link> — การอนุมัติคือที่ที่บันทึกว่าใครเปลี่ยนและเมื่อไร
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {quiet.length > 0 && (
            <details className="v3-quiet">
              <summary className="v3-draft-summary">อีก {quiet.length} ขั้นตอนซ่อมที่ยังไม่มีข้อเสนอ</summary>
              <div className="v3-table-scroll">
                <table className="v3-table">
                  <thead>
                    <tr>
                      <th scope="col">ขั้นตอนซ่อม</th>
                      <th scope="col">รุ่นเครื่อง</th>
                      <th scope="col" className="num">ตั้งไว้</th>
                      <th scope="col" className="num">ปิดแล้ว</th>
                    </tr>
                  </thead>
                  <tbody>
                    {quiet.map((line) => (
                      <tr key={`${line.symptom_code}/${line.machine_model}`}>
                        <th scope="row">{line.symptom_title ?? line.symptom_code}</th>
                        <td className="mono">{line.machine_model}</td>
                        <td className="num">{`${line.current_minutes} นาที`}</td>
                        <td className="num">{`${line.closed_orders} ใบ`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="label">
                &quot;ไม่มีข้อเสนอ&quot; รวมสามกรณีไว้ด้วยกัน: ใบที่ใช้ได้ยังไม่ถึงเกณฑ์ ยังไม่มีเลย
                หรือค่ากลางตรงกับค่าที่ตั้งไว้ หน้านี้ไม่แยกให้
                เพราะการแยกต้องคัดลอกเงื่อนไขว่าใบไหน &quot;ใช้ได้&quot; มาไว้อีกที่หนึ่ง
              </p>
            </details>
          )}
        </Panel>

        <Panel id="loops-thresholds" title="2 · เกณฑ์ของกฎตรวจจับ" aside={`${proposed.length} ข้อเสนอ · ${refused.length} กฎที่ไม่เสนอ`}>
          {proposed.length === 0 ? (
            <EmptyState>ยังไม่มีข้อเสนอเรื่องเกณฑ์ — เหตุผลของแต่ละกฎอยู่ข้างล่าง</EmptyState>
          ) : (
            <div className="v3-table-scroll">
              <table className="v3-table">
                <thead>
                  <tr>
                    <th scope="col">กฎ</th>
                    <th scope="col">เหตุผล</th>
                    <th scope="col" className="num">ตั้งไว้ → เสนอ</th>
                    <th scope="col">หลักฐาน</th>
                    <th scope="col">จะใช้ค่านี้</th>
                  </tr>
                </thead>
                <tbody>
                  {proposed.map((line) => {
                    const one = line.proposal!;
                    return (
                      <tr key={line.rule_id}>
                        <th scope="row">
                          <strong>{line.title ?? line.rule_id}</strong>
                          <span className="v3-table-sub mono">{line.rule_id}</span>
                        </th>
                        <td>
                          {one.reason}
                          {one.capped && (
                            <p className="v3-note warn v3-table-note">
                              หลักฐานแยกกันที่ {one.separating_threshold} แต่หนึ่งรอบขยับได้ไม่เกิน 10%
                            </p>
                          )}
                          <p className="v3-note warn v3-table-note">{one.limitation}</p>
                        </td>
                        <td className="num">{`${one.current_threshold} → ${one.proposed_threshold}`}</td>
                        <td>
                          จาก {one.observations} ใบ · แจ้งเท็จ {one.false_alarms} ใบ · พบของจริง {one.faults_found} ใบ
                          {one.excluded_predictions > 0 && ` · ตัด การแจ้งเตือนล่วงหน้า ออก ${one.excluded_predictions} ใบ`}
                          {line.without_a_reading > 0 && ` · ไม่มีค่าที่อ่านได้ ${line.without_a_reading} ใบ`}
                        </td>
                        <td>
                          แก้ <code>config/rules.yaml</code> ด้วยมือ — ที่กฎ <code>{line.rule_id}</code> ตั้ง{" "}
                          <code>threshold</code> เป็น <strong>{one.proposed_threshold}</strong> (ตอนนี้อ่านได้เป็น{" "}
                          {one.current_threshold}) แล้ว restart ระบบไม่มีทางแก้ไฟล์นี้ให้เอง และไม่ควรมี:
                          ไฟล์นี้คือสิ่งที่ layer 1 บูตขึ้นมาอ่าน และการแก้ต้องผ่านรีวิวเหมือนโค้ด
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {refused.length > 0 && (
            <div className="v3-table-scroll">
              <table className="v3-table">
                <caption className="label">กฎที่ระบบไม่เสนอให้เปลี่ยน และเหตุผล</caption>
                <thead>
                  <tr>
                    <th scope="col">กฎ</th>
                    <th scope="col">ตรวจอะไร</th>
                    <th scope="col">ทำไมไม่เสนอ</th>
                  </tr>
                </thead>
                <tbody>
                  {refused.map((line) => (
                    <tr key={line.rule_id}>
                      <th scope="row">
                        <strong>{line.title ?? line.rule_id}</strong>
                        <span className="v3-table-sub mono">{line.rule_id}</span>
                      </th>
                      <td>
                        <span className="mono">{line.machine_model}</span> · <span className="mono">{line.metric_name}</span> · ยิงเมื่อ
                        {line.comparison === "above" ? "เกิน" : "ต่ำกว่า"} {line.current_threshold}
                      </td>
                      <td>
                        {/* The safety-linked refusal is permanent: the invariant made visible
                            (ADR-073 §5), so it leads the cell and outweighs everything in the row. */}
                        {line.safety_critical ? (
                          <>
                            <p className="v3-note bad v3-safety">{line.refusal!.reason}</p>
                            <span className="v3-table-sub">{causeName(line)}</span>
                          </>
                        ) : (
                          <>
                            <strong>{causeName(line)}</strong>
                            <span className="v3-table-sub">{line.refusal!.reason}</span>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </DeskShell>
  );
}

/**
 * The refusal, in a phrase a person can group by.
 *
 * The English cause is what the API sends and what the reason sentence explains;
 * this is only the label on the row. A cause this list has not heard of is shown
 * as itself rather than as "อื่น ๆ", so a new refusal in `work/thresholds.py`
 * arrives on screen readable instead of silently collapsing into a bucket.
 */
function causeName(line: ThresholdLine): string {
  switch (line.refusal!.cause) {
    case "safety_critical":
      return "เกี่ยวกับความปลอดภัย · ห้ามเสนอผ่อนเกณฑ์";
    case "below_floor":
      return `ยังไม่ถึงเกณฑ์ขั้นต่ำ · ${line.refusal!.observations} ใบ`;
    case "no_false_alarms":
      return "ไม่มีการแจ้งเท็จ";
    case "no_confirmed_fault":
      return "ยังไม่เคยพบของจริง";
    case "no_separating_threshold":
      return "ไม่มีเกณฑ์ไหนแยกได้";
    case "cap_excludes_nothing":
      return "รอบนี้ขยับได้ไม่พอ";
    default:
      return line.refusal!.cause;
  }
}
