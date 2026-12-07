"use client";

import { useActionState } from "react";

import { type DecisionState, approve, dismiss, sendBack } from "@/app/review/actions";

// Here rather than beside the actions: a `"use server"` file may only export
// async functions, and a constant next to the action that returns it is the
// mistake that shape invites (the same note is on the technician's screen).
const UNDECIDED: DecisionState = { error: null };

/**
 * The four decisions, and nothing that counts how long they took.
 *
 * There is no timer on this screen and there is nothing to build one from: the
 * API does not send the review clock (ADR-064). The time is recorded anyway,
 * server-side, between the open and the decision - which is the measurement the
 * report needs without putting a stopwatch in front of somebody reading
 * safety-critical text.
 *
 * "Approve" and "edit and approve" are one form and one action. They are one
 * decision: the second is the first carrying a diff, and splitting them is how
 * one of them ends up not storing it.
 */
export function Decisions({
  proposalId,
  steps,
  proposedSkill,
  proposedMinutes,
  tools,
  skills,
  fields = [],
  cites = [],
}: {
  proposalId: number;
  steps: string[];
  /** Each step's citation as "document#page", for the found-on-page check on the approver's words. */
  cites?: string[];
  /** What each step records as drafted, position for position (ADR-148, ADR-150). */
  fields?: { kind: "checkbox" | "number" | "pass_fail"; words: string }[];
  proposedSkill: string | null;
  proposedMinutes: number | null;
  tools: string[];
  skills: { skill: string; name: string }[];
}) {
  const [approval, approveAction, approving] = useActionState(approve, UNDECIDED);
  const [returned, sendBackAction, sending] = useActionState(sendBack, UNDECIDED);
  const [dismissal, dismissAction, dismissing] = useActionState(dismiss, UNDECIDED);

  return (
    <>
      {steps.length === 0 ? (
        // Nothing to approve: the API refuses it (409), and the screen then
        // said "ใบนี้ถูกตัดสินไปแล้ว", which was untrue (2026-09-29).
        <section className="card">
          <h2>ไม่มีขั้นตอนให้อนุมัติ</h2>
          <p>ระบบค้นคู่มือแล้วไม่พบเรื่องนี้ ตีกลับพร้อมคำถามที่ชัดขึ้น หรือปิดร่างนี้พร้อมเหตุผลถ้าคู่มือไม่มีเรื่องนี้จริง</p>
        </section>
      ) : (
        <section className="card">
          <h2>อนุมัติ</h2>
          <form action={approveAction}>
            <input type="hidden" name="proposal_id" value={proposalId} />
            {approval.error !== null && (
              <p className="error" role="alert">
                {approval.error}
              </p>
            )}

            {/* ADR-095: what the technician reads first. Every figure has to match
                the step it renders; the API refuses a rendering that changed one. */}
            <fieldset>
              <legend>คำแปลภาษาไทยสำหรับช่าง</legend>
              <p className="muted">
                ช่างจะเห็นคำแปลก่อน แล้วเห็นต้นฉบับจากคู่มือด้านล่าง ตัวเลขทุกตัว (แรงบิด ขนาด เวลา) ต้องตรงกับต้นฉบับ
                ขั้นไหนไม่แปลให้เว้นว่าง
              </p>
              {steps.map((text, index) => (
                <label className="field" key={index} style={{ padding: "0 0.75rem" }}>
                  <span>
                    ขั้นที่ {index + 1} <small className="muted">· {text}</small>
                  </span>
                  <textarea
                    name="thai"
                    rows={2}
                    placeholder="พิมพ์คำแปลภาษาไทย"
                    key={`thai-${index}-${approval.thai?.[index] ?? ""}`}
                    defaultValue={approval.thai?.[index] ?? ""}
                  />
                </label>
              ))}
            </fieldset>

            {/* ADR-150: what each step asks the technician to record. The approver decides that a step is a
                measurement; the range itself is still read from words quoted out of the step. */}
            <details open={approval.steps !== undefined || fields.some((one) => one.kind !== "checkbox")}>
              <summary>ค่าที่ให้ช่างบันทึก</summary>
              <p className="muted">
                เลือกว่าขั้นไหนให้ช่างบันทึกค่า ถ้าเป็นตัวเลข ให้ยกคำจากขั้นนั้นที่บอกช่วงค่าพร้อมหน่วยตรงตัว เช่น “4 to 6 mm”
                ระบบอ่านเกณฑ์จากคำที่ยกมาเท่านั้น ไม่รับตัวเลขที่พิมพ์เอง
              </p>
              {steps.map((text, index) => {
                const drafted = fields[index] ?? { kind: "checkbox" as const, words: "" };
                return (
                  <div className="field" key={index} style={{ padding: "0 0.75rem" }}>
                    <span>
                      ขั้นที่ {index + 1} <small className="muted">· {text}</small>
                    </span>
                    <input type="hidden" name="range_original" value={`${drafted.kind}|${drafted.words}`} />
                    <select
                      name="range_kind"
                      key={`kind-${index}-${approval.rangeKinds?.[index] ?? ""}`}
                      defaultValue={approval.rangeKinds?.[index] ?? drafted.kind}
                      aria-label={`ขั้นที่ ${index + 1} ให้บันทึก`}
                    >
                      <option value="checkbox">ไม่ต้องบันทึกค่า</option>
                      <option value="number">ตัวเลขตามช่วงในคู่มือ</option>
                      <option value="pass_fail">ผ่าน / ไม่ผ่าน</option>
                    </select>
                    <input
                      name="range_words"
                      key={`words-${index}-${approval.rangeWords?.[index] ?? ""}`}
                      defaultValue={approval.rangeWords?.[index] ?? drafted.words}
                      lang="en"
                      placeholder="คำจากขั้นนี้ที่บอกช่วงค่า"
                      aria-label={`ขั้นที่ ${index + 1} คำที่บอกช่วงค่า`}
                    />
                  </div>
                );
              })}
            </details>

            {approval.unmatched && (
              // ADR-146's check on the approver's own words: said before approving, not after.
              <label className="field check" style={{ padding: "0 0.75rem" }}>
                <input type="hidden" name="unmatched_steps" value={approval.unmatched.join(",")} />
                <input type="checkbox" name="confirm_unmatched" value="yes" />
                <span>{`อนุมัติทั้งที่ข้อความที่แก้ของขั้นที่ ${approval.unmatched.join(", ")} ไม่พบในหน้าคู่มือที่อ้าง`}</span>
              </label>
            )}

            <details open={approval.steps !== undefined}>
              <summary>แก้ข้อความก่อนอนุมัติ</summary>
              <p className="muted">
                แก้ได้เฉพาะข้อความ ที่มาของแต่ละขั้น (เอกสารและหน้า) ติดไปกับขั้นนั้นเสมอ
                และแก้ไม่ได้ ถ้าจะเพิ่มหรือลบขั้นตอน แปลว่าร่างนี้ผิด ให้ตีกลับ
              </p>
              {steps.map((text, index) => (
                <label className="field" key={index}>
                  <span>ขั้นที่ {index + 1}</span>
                  {/* The drafted wording travels with the form so the action can
                      tell an approval from an edit. Without it every approval
                      made through this form would arrive as an edit of every step
                      to itself, and the edit rate - a number in the report -
                      would count it (ADR-064). A hidden field can be tampered
                      with and nothing rests on it: the diff it produces is stored
                      beside the text that was actually approved. */}
                  <input type="hidden" name="original" value={text} />
                  <input type="hidden" name="cite" value={cites[index] ?? ""} />
                  <textarea
                    name="step"
                    rows={3}
                    key={`step-${index}-${approval.steps?.[index] ?? ""}`}
                    defaultValue={approval.steps?.[index] ?? text}
                  />
                </label>
              ))}
            </details>

            {/* The two figures a manual often does not state. Asked here because
                the approver is the only person who can say, and a value invented
                anywhere else would carry the authority of the manual and the
                provenance of nothing (ADR-037 section 8). */}
            {/* ADR-130: the tools a technician fetches, in Thai, under the same
                figure check as the steps - "5-60 Nm" must survive the rendering. */}
            {tools.length > 0 && (
              <fieldset>
                <legend>ชื่อเครื่องมือภาษาไทยสำหรับช่าง</legend>
                <p className="muted">ตัวเลขและหน่วยต้องตรงกับต้นฉบับ รายการไหนไม่แปลให้เว้นว่าง</p>
                {tools.map((tool, index) => (
                  <label className="field" key={index} style={{ padding: "0 0.75rem" }}>
                    <span>
                      <small className="muted">{tool}</small>
                    </span>
                    <input
                      name="thai_tool"
                      placeholder="ชื่อภาษาไทย"
                      // Keyed by what came back, as the step fields are, so a
                      // refused figure does not wipe every tool name (trial 5).
                      key={`thai-tool-${index}-${approval.thaiTools?.[index] ?? ""}`}
                      defaultValue={approval.thaiTools?.[index] ?? ""}
                    />
                  </label>
                ))}
              </fieldset>
            )}
            {/* A choice from the plant's vocabulary, by its Thai name: the
                fourth trial's engineer was asked to type an id like
                "robot_mechanical", and anything else is refused (invariant 13). */}
            <label className="field">
              <span>ทักษะที่ต้องใช้</span>
              <select
                name="required_skill"
                key={`skill-${approval.skill ?? ""}`}
                defaultValue={approval.skill ?? proposedSkill ?? ""}
                required
              >
                {proposedSkill === null && <option value="">เลือกทักษะ</option>}
                {skills.map((one) => (
                  <option key={one.skill} value={one.skill}>
                    {one.name}
                    {one.skill === proposedSkill ? " (ร่างเสนอ)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>
                เวลาโดยประมาณ (นาที)
                {proposedMinutes !== null && <span className="muted"> · ร่างเสนอ {proposedMinutes}</span>}
              </span>
              <input
                name="estimated_minutes"
                type="number"
                min={1}
                key={`minutes-${approval.minutes ?? ""}`}
                defaultValue={approval.minutes || (proposedMinutes ?? "")}
                required={proposedMinutes === null}
              />
            </label>
            <label className="field">
              {/* ADR-025: a two-person job consumes twice the shift's capacity,
                  and nothing drafts this, so leaving it at one quietly makes
                  load_ratio read low. */}
              <span>ต้องใช้ช่างกี่คน</span>
              <input
                name="required_technicians"
                type="number"
                min={1}
                max={4}
                key={`technicians-${approval.technicians ?? ""}`}
                defaultValue={approval.technicians || 1}
              />
            </label>

            <button type="submit" disabled={approving}>
              {approving ? "กำลังบันทึก..." : "อนุมัติ"}
            </button>
          </form>
        </section>
      )}

      <section className="card">
        <h2>ตีกลับให้ร่างใหม่</h2>
        <form action={sendBackAction}>
          <input type="hidden" name="proposal_id" value={proposalId} />
          {returned.error !== null && (
            <p className="error" role="alert">
              {returned.error}
            </p>
          )}
          <label className="field">
            <span>ผิดตรงไหน (จะกลายเป็นคำถามของการร่างรอบหน้า)</span>
            <textarea
              name="note"
              rows={3}
              required
              placeholder="เช่น นี่คือขั้นตอนของสายพาน ไม่ใช่ของมอเตอร์ ให้ร่างจากหน้า 96"
            />
          </label>
          <button type="submit" className="quiet" disabled={sending}>
            {sending ? "กำลังส่ง..." : "ตีกลับ"}
          </button>
        </form>
      </section>

      <section className="card">
        <h2>ไม่เกี่ยว</h2>
        <form action={dismissAction}>
          <input type="hidden" name="proposal_id" value={proposalId} />
          {dismissal.error !== null && (
            <p className="error" role="alert">
              {dismissal.error}
            </p>
          )}
          <label className="field">
            {/* Required, and not by convention: the dismissals are what answer
                "why does this symptom still have no playbook when three people
                have looked at it" (ADR-038 section 6). */}
            <span>ทำไมใบนี้ไม่เกี่ยว</span>
            <textarea name="note" rows={2} required placeholder="เช่น ซ้ำกับ SYM-012 ที่อนุมัติไปแล้ว" />
          </label>
          <button type="submit" className="quiet" disabled={dismissing}>
            {dismissing ? "กำลังบันทึก..." : "ปิดร่างนี้"}
          </button>
        </form>
      </section>
    </>
  );
}
