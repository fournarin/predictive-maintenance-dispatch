"use client";

import { useActionState } from "react";

import { type DraftState, checkDraft } from "./actions";

/**
 * Edit a copy of one settings file and check it (ADR-154).
 *
 * The text area holds the whole file, comments included, because the comments
 * are the provenance of each value and an edit to the text keeps them. "ตรวจ"
 * runs the system's loader on the copy. Only a copy that passed, unchanged
 * since it passed, can be downloaded; applying it to the plant is an
 * engineer's job and a restart, as for any change to the files.
 */
export function DraftForm({ section, file, text, base }: { section: string; file: string; text: string; base: string }) {
  const [state, check, checking] = useActionState<DraftState, FormData>(checkDraft, {
    text,
    base,
    checked: null,
    error: null,
  });
  const result = state.checked;
  const safety = result?.changes.filter((one) => one.safety) ?? [];
  return (
    <>
      <form action={check} className="v3-panel" aria-labelledby="draft-h">
        <div className="v3-panel-head">
          <h2 id="draft-h" className="mono">{file} (ฉบับแก้)</h2>
          <button type="submit" className="btn" disabled={checking}>
            {checking ? "กำลังตรวจ…" : "ตรวจไฟล์ฉบับนี้"}
          </button>
        </div>
        <input type="hidden" name="section" value={section} />
        <input type="hidden" name="base_sha256" value={state.base} />
        <textarea
          className="input mono"
          name="text"
          defaultValue={state.text}
          rows={28}
          spellCheck={false}
          aria-label={`เนื้อหาไฟล์ ${file} ที่แก้`}
          style={{ display: "block", width: "100%", fontSize: "0.8125rem", lineHeight: 1.5, whiteSpace: "pre", boxSizing: "border-box" }}
        />
      </form>

      {state.error && (
        <p role="alert" className="v3-panel" style={{ padding: "0.75rem 1rem" }}>
          {state.error}
        </p>
      )}

      {result && (
        <section className="v3-panel" aria-labelledby="check-h" aria-live="polite">
          <div className="v3-panel-head">
            <h2 id="check-h">ผลตรวจฉบับแก้</h2>
            <span className={`v3-pill ${result.valid ? "tone-ok" : "tone-danger"}`}>{result.valid ? "ผ่าน" : "ไม่ผ่าน"}</span>
          </div>
          <ul style={{ margin: 0, padding: "0.5rem 1rem 0.75rem 2rem" }}>
            {result.valid ? (
              <li>ตัวตรวจเดียวกับที่ระบบใช้ตอนเริ่มอ่านไฟล์นี้ร่วมกับอีกสองไฟล์บนดิสก์แล้วผ่าน</li>
            ) : (
              result.problems.map((problem, index) => (
                <li key={index} className="mono" style={{ whiteSpace: "pre-wrap" }}>
                  {problem}
                </li>
              ))
            )}
            {!result.base_is_current && (
              <li>ไฟล์บนดิสก์เปลี่ยนไปหลังจากเริ่มแก้ฉบับนี้ ถ้านำฉบับนี้ไปใช้จะทับการแก้ของคนอื่น โหลดหน้านี้ใหม่แล้วแก้อีกครั้ง</li>
            )}
            {result.changes.length === 0 && <li>ไม่มีค่าใดเปลี่ยน (อาจแก้เฉพาะหมายเหตุ)</li>}
          </ul>

          {result.changes.length > 0 && (
            <div style={{ padding: "0 1rem 0.75rem", overflowX: "auto" }}>
              <table className="v3-table">
                <caption className="meta" style={{ textAlign: "left" }}>
                  {safety.length > 0
                    ? `ค่าที่เปลี่ยน ${result.changes.length} ค่า มี ${safety.length} ค่าที่มีผลต่อความปลอดภัย ให้วิศวกรอีกคนดูก่อนนำไปใช้`
                    : `ค่าที่เปลี่ยน ${result.changes.length} ค่า`}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">ตำแหน่ง</th>
                    <th scope="col">เดิม</th>
                    <th scope="col">ใหม่</th>
                  </tr>
                </thead>
                <tbody>
                  {result.changes.map((one) => (
                    <tr key={one.path}>
                      <td className="mono">
                        {one.path}
                        {one.safety && <span className="v3-pill tone-warn" style={{ marginLeft: "0.5rem" }}>ความปลอดภัย</span>}
                      </td>
                      <td className="mono">{one.before ?? "(ไม่มี)"}</td>
                      <td className="mono">{one.after ?? "(ลบออก)"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {result.diff && (
            <details style={{ padding: "0 1rem 0.75rem" }}>
              <summary>ดูบรรทัดที่ต่างจากไฟล์บนดิสก์</summary>
              <pre className="mono" style={{ overflowX: "auto", whiteSpace: "pre", fontSize: "0.8125rem" }}>{result.diff}</pre>
            </details>
          )}

          {result.valid && (
            <form method="post" action={`/settings/${section}/revision`} style={{ padding: "0 1rem 1rem" }}>
              {/* The text that passed, not whatever the box holds now: the API checks it again either way. */}
              <input type="hidden" name="text" value={state.text} />
              <input type="hidden" name="base_sha256" value={state.base} />
              <button type="submit" className="btn">ดาวน์โหลดไฟล์ฉบับนี้</button>
              <p className="meta">
                ระบบไม่ได้บันทึกอะไร ไฟล์ที่ใช้อยู่ยังเป็นของเดิม ให้วิศวกรนำไฟล์นี้ไปแทนที่ใน config/ แล้วเริ่ม API และ workers ใหม่
              </p>
            </form>
          )}
        </section>
      )}
    </>
  );
}
