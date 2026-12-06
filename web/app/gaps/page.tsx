import { NotYours, Shell } from "@/app/ui/shell";
import Link from "next/link";

import { DeskShell } from "@/app/ui/v3/desk";
import { EmptyState, PageHeader, Panel } from "@/app/ui/v3/parts";
import { plantTime } from "@/lib/display";
import { gaps } from "@/lib/overview";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { currentRound } from "@/lib/work";

/**
 * What the system cannot answer yet, and the button that starts answering it.
 *
 * An engineer's screen (ADR-093 moved it off the line overview): symptoms that
 * reached a ticket with no approved steps, drafts waiting for sign-off, and
 * steps served under a warning because their manual changed. Asking for a
 * draft is the engineer's alone - the worker behind it holds the one GPU
 * (ADR-029), and a button that always answers 403 would be a screen lying.
 */
export default async function GapsPage({
  searchParams,
}: {
  searchParams: Promise<{ drafting?: string; already?: string; error?: string }>;
}) {
  const account = await requireAccount();
  if (account.role !== "engineer" && account.role !== "supervisor") {
    return (
      <Shell account={account} current="/gaps">
        <NotYours home={homeFor(account.role)} what="หน้านี้เป็นของวิศวกร" />
      </Shell>
    );
  }
  const { drafting, already, error } = await searchParams;
  const [unanswered, round] = await Promise.all([gaps(), currentRound()]);
  const scheduled = unanswered.pm_without_steps ?? [];
  const drafts = unanswered.awaiting_review.rows
    .map((row) => ({ ...row, drafts: row.waiting - (row.not_found ?? 0) }))
    .filter((row) => row.drafts > 0);
  const notFound = unanswered.awaiting_review.rows.filter((row) => (row.not_found ?? 0) > 0);

  return (
    <DeskShell account={account} current="/gaps">
      <PageHeader title="อาการที่ยังไม่มีขั้นตอนซ่อม" sub="สิ่งที่ระบบยังตอบไม่ได้ และปุ่มที่เริ่มตอบ" />
      <div className="v3-page">
        <p className="label v3-lead">
          ใบงานของอาการเหล่านี้ถึงมือช่างโดยไม่มีขั้นตอน ระบบร่างขั้นตอนจากคู่มือให้เองเมื่ออาการเกิดครั้งแรก
          ร่างจะไปรอที่หน้า “อนุมัติขั้นตอน” วิศวกรตรวจเทียบกับหน้าคู่มือแล้วอนุมัติก่อนถึงมือช่าง
        </p>

        {drafting !== undefined && (
          <p className="v3-note ok" role="status">
            {already === undefined
              ? `✓ สั่งร่าง ${drafting} แล้ว ร่างจะไปรออยู่ที่หน้า "อนุมัติขั้นตอน" ภายในไม่กี่นาที`
              : already === "review"
                ? `${drafting} มีร่างรออนุมัติอยู่แล้ว ไม่ได้สั่งซ้ำ`
                : `${drafting} กำลังร่างอยู่แล้ว ไม่ได้สั่งซ้ำ`}
          </p>
        )}
        {error !== undefined && (
          <p className="v3-note bad" role="alert">
            {error}
          </p>
        )}

        <Panel id="gaps-none" title="อาการที่เกิดแล้วแต่ไม่มีขั้นตอน" aside={`${unanswered.no_playbook.rows.length} อาการ`}>
          {unanswered.no_playbook.rows.length === 0 ? (
            <EmptyState>ทุกอาการที่เคยเกิดมีขั้นตอนซ่อมแล้ว</EmptyState>
          ) : (
            <div className="v3-table-scroll">
              <table className="v3-table">
                <thead>
                  <tr>
                    <th scope="col">อาการ</th>
                    <th scope="col">รุ่นเครื่อง</th>
                    <th scope="col" className="num">เกิดแล้ว</th>
                    <th scope="col">ต่อไป</th>
                  </tr>
                </thead>
                <tbody>
                  {unanswered.no_playbook.rows.map((row) => (
                    <tr key={`${row.symptom_code}-${row.machine_model}`}>
                      <th scope="row">
                        <strong>{row.title ?? row.symptom_code}</strong>
                        <span className="v3-table-sub mono">{row.symptom_code}</span>
                      </th>
                      <td className="mono">{row.machine_model}</td>
                      <td className="num">{`${row.findings} ครั้ง`}</td>
                      <td>
                        {row.proposals_waiting > 0 ? (
                          // A "not found" is a decision, not a draft (fourth trial).
                          row.proposals_waiting - (row.proposals_not_found ?? 0) > 0 ? (
                            <>
                              {`มีร่างรอวิศวกรดู ${row.proposals_waiting - (row.proposals_not_found ?? 0)} ฉบับ `}
                              <Link href="/review">ที่หน้า “อนุมัติขั้นตอน”</Link>
                            </>
                          ) : (
                            <>
                              {"ระบบค้นคู่มือแล้วไม่พบเรื่องนี้ รอวิศวกรตัดสินใจ "}
                              <Link href="/review">ที่หน้า “อนุมัติขั้นตอน”</Link>
                            </>
                          )
                        ) : account.role === "engineer" ? (
                          <DraftRequest symptomCode={row.symptom_code} machineModel={row.machine_model} title={row.title} />
                        ) : (
                          <span className="label">วิศวกรเป็นผู้สั่งร่าง</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Fourth trial, finding 11: scheduled work raises no symptom, so a PM
            task with no steps never reached the list above. */}
        <Panel id="gaps-pm" title="งานบำรุงรักษาตามรอบ (PM) ที่ยังไม่มีขั้นตอน" aside={`${scheduled.length} งาน`}>
          {scheduled.length === 0 ? (
            <EmptyState>ไม่มี</EmptyState>
          ) : (
            <div className="v3-table-scroll">
              <table className="v3-table">
                <thead>
                  <tr>
                    <th scope="col">งาน</th>
                    <th scope="col">รุ่นเครื่อง</th>
                    <th scope="col">เครื่อง</th>
                    <th scope="col">ต่อไป</th>
                  </tr>
                </thead>
                <tbody>
                  {scheduled.map((row) => (
                    <tr key={`${row.symptom_code}-${row.machine_model}`}>
                      <th scope="row">
                        <strong>{row.title ?? row.symptom_code}</strong>
                        <span className="v3-table-sub mono">{row.symptom_code}</span>
                      </th>
                      <td className="mono">{row.machine_model}</td>
                      <td className="mono">{row.machines.join(", ")}</td>
                      <td>
                        {row.proposals_waiting > 0 ? (
                          <>
                            {"มีร่างรอวิศวกรดู "}
                            <Link href="/review">ที่หน้า “อนุมัติขั้นตอน”</Link>
                          </>
                        ) : account.role === "engineer" ? (
                          <DraftRequest symptomCode={row.symptom_code} machineModel={row.machine_model} title={row.title} />
                        ) : (
                          <span className="label">วิศวกรเป็นผู้สั่งร่าง</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Counted from the rows, not the API's total: that total includes the
            "not found" results, which are a decision to make and not a draft to
            approve (trial 5). */}
        <Panel id="gaps-drafts" title="ร่างที่รอวิศวกรอนุมัติ" aside={`${drafts.reduce((sum, row) => sum + row.drafts, 0)} ฉบับ`}>
          {drafts.length === 0 ? (
            <EmptyState>ไม่มี</EmptyState>
          ) : (
            <div className="v3-table-scroll">
              <table className="v3-table">
                <thead>
                  <tr>
                    <th scope="col">รุ่นเครื่อง</th>
                    <th scope="col" className="num">รออนุมัติ</th>
                    <th scope="col" className="num">เก่าสุด</th>
                  </tr>
                </thead>
                <tbody>
                  {drafts.map((row) => (
                    <tr key={row.machine_model}>
                      <th scope="row" className="mono">
                        <Link className="v3-target" href="/review">{row.machine_model}</Link>
                      </th>
                      <td className="num">{`${row.drafts} ฉบับ`}</td>
                      <td className="num">{`${plantTime(row.oldest, round.timezone)} น.`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {notFound.length > 0 && (
          <Panel
            id="gaps-notfound"
            title="คู่มือไม่มีคำตอบ ต้องตัดสินใจ"
            aside={`${notFound.reduce((sum, row) => sum + (row.not_found ?? 0), 0)} เรื่อง`}
          >
            <div className="v3-table-scroll">
              <table className="v3-table">
                <thead>
                  <tr>
                    <th scope="col">รุ่นเครื่อง</th>
                    <th scope="col" className="num">ค้นแล้วไม่พบ</th>
                    <th scope="col">ต่อไป</th>
                  </tr>
                </thead>
                <tbody>
                  {notFound.map((row) => (
                    <tr key={row.machine_model}>
                      <th scope="row" className="mono">{row.machine_model}</th>
                      <td className="num">{`${row.not_found} เรื่อง`}</td>
                      <td>
                        <Link className="v3-target" href="/review">ตัดสินใจที่หน้า “อนุมัติขั้นตอน”</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        <Panel id="gaps-changed" title="ขั้นตอนที่คู่มือถูกเปลี่ยน ต้องตรวจใหม่" aside={`${unanswered.manual_changed.count} ชุด`}>
          {unanswered.manual_changed.rows.length === 0 ? (
            <EmptyState>ไม่มี</EmptyState>
          ) : (
            <div className="v3-table-scroll">
              <table className="v3-table">
                <thead>
                  <tr>
                    <th scope="col">ขั้นตอน</th>
                    <th scope="col">รุ่นเครื่อง</th>
                    <th scope="col" className="num">ฉบับที่</th>
                    <th scope="col">เหตุที่ต้องตรวจ</th>
                  </tr>
                </thead>
                <tbody>
                  {unanswered.manual_changed.rows.map((row) => (
                    <tr key={`${row.symptom_code}-${row.machine_model}`}>
                      <th scope="row">
                        <strong>{row.title ?? row.symptom_code}</strong>
                        <span className="v3-table-sub mono">{row.symptom_code}</span>
                      </th>
                      <td className="mono">{row.machine_model}</td>
                      <td className="num">{row.revision}</td>
                      <td>{row.review_reason ?? "—"}</td>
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

/** Ask for a draft of one symptom or PM task (ADR-003, ADR-040). */
function DraftRequest({
  symptomCode,
  machineModel,
  title,
}: {
  symptomCode: string;
  machineModel: string;
  title: string | null;
}) {
  return (
    <details className="v3-draft">
      <summary className="v3-draft-summary">ขอร่างใหม่</summary>
      <form method="post" action="/overview/draft">
        <input type="hidden" name="symptom_code" value={symptomCode} />
        <input type="hidden" name="machine_model" value={machineModel} />
        <label className="field">
          <span>คำที่ใช้ค้นคู่มือ</span>
          <input type="text" name="question" required defaultValue={title ?? ""} />
          {/* The rule's own words are the default, and drafting also
              checks every page against them (ADR-121). The old hint
              asked for figures, and "85 องศา" typed for the safety
              interlock drafted the belt-motor page. */}
          <small className="label">
            ระบบใส่ชื่ออาการไว้ให้แล้ว เติมคำที่คู่มือน่าจะใช้ได้ ขั้นตอนที่ร่างต้องเกี่ยวกับอาการนี้เสมอ
            ถ้าคู่มือไม่มีเรื่องนี้ ระบบจะบอกว่าไม่พบ ไม่เดา
          </small>
        </label>
        <button type="submit" className="btn primary">ขอร่าง</button>
      </form>
    </details>
  );
}
