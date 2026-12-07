import { CircleAlert, CircleCheck, Ruler } from "lucide-react";

import { Th } from "@/app/ui/v2/frame";
import { recordReading } from "@/app/work/actions";
import { plantTime } from "@/lib/display";
import { rangeText, type Step, type StepReading } from "@/lib/work";

/**
 * A measured step (ADR-148): the range the cited page states, in its own
 * words, a field to record the value, and - once recorded - whether it is in
 * spec, as the server judged it. Out of spec is said plainly and is not a wall:
 * the next step of the procedure is the answer to it, or the engineer is.
 */
export function Measure({
  order,
  number,
  step,
  reading,
  reachable,
  timezone,
}: {
  order: string;
  number: number;
  step: Step;
  reading: StepReading | undefined;
  reachable: boolean;
  timezone: string;
}) {
  const field = step.field;
  if (!field || field.kind === "checkbox") return null;
  const range = field.kind === "number" ? rangeText(field) : null;
  return (
    <section className="v-card measure" aria-label={`บันทึกค่าของขั้นที่ ${number}`}>
      <p className="ms-want">
        <Ruler size={22} aria-hidden />
        <span>
          {field.kind === "number" ? (
            <>
              <Th>ค่าที่ต้องได้</Th> <b>{range}</b>
            </>
          ) : (
            <Th>บันทึกว่าผ่านหรือไม่ผ่าน</Th>
          )}
          {field.source_text && (
            <small>
              {` · คู่มือหน้า ${step.page}: `}
              <span lang="en">{`“${field.source_text}”`}</span>
            </small>
          )}
        </span>
      </p>

      {reading && (
        <div className={`callout v-note ${reading.out_of_spec ? "is-bad" : "is-ok"}`} role="status">
          {reading.out_of_spec ? <CircleAlert size={22} aria-hidden /> : <CircleCheck size={22} aria-hidden />}
          <div>
            <b>
              {reading.kind === "number"
                ? `${reading.value} ${reading.unit ?? ""}`.trim()
                : reading.passed
                  ? "ผ่าน"
                  : "ไม่ผ่าน"}
              {reading.out_of_spec ? " · นอกเกณฑ์" : " · อยู่ในเกณฑ์"}
            </b>
            <small>{` บันทึกเมื่อ ${plantTime(reading.at, timezone)} น.`}</small>
            {reading.out_of_spec && (
              <p>
                <Th>ทำตามขั้นถัดไปของคู่มือเพื่อแก้ แล้ววัดซ้ำ ถ้าแก้ไม่ได้ให้ถามวิศวกร</Th>
              </p>
            )}
          </div>
        </div>
      )}

      {!reachable ? (
        // The API refuses a value for a step the job has not reached; this says so first.
        <p className="ms-later">
          <Th>ถึงขั้นนี้แล้วจึงบันทึกค่าได้</Th>
        </p>
      ) : field.kind === "number" ? (
        <form className="ms-form" action={recordReading.bind(null, order, number, "number")}>
          <label className="ms-label" htmlFor={`value-${number}`}>
            <Th>{reading ? "วัดซ้ำ ค่าที่ได้" : "ค่าที่วัดได้"}</Th>
            {field.unit && <span className="ms-unit">{` (${field.unit})`}</span>}
          </label>
          <div className="ms-row">
            <input
              id={`value-${number}`}
              name="value"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              pattern="-?[0-9]+([.,][0-9]+)?"
              required
            />
            <button type="submit" className="btn pri">
              บันทึก
            </button>
          </div>
        </form>
      ) : (
        <form className="ms-form ms-pf" action={recordReading.bind(null, order, number, "pass_fail")}>
          <button type="submit" name="passed" value="yes" className="btn">
            ผ่าน
          </button>
          <button type="submit" name="passed" value="no" className="btn">
            ไม่ผ่าน
          </button>
        </form>
      )}
    </section>
  );
}
