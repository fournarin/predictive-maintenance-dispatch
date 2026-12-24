import { ChevronLeft, CircleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { CommentForm } from "@/app/ui/comment-form";
import { ActivityList, EmptyState, Pill, type Activity } from "@/app/ui/v3/parts";
import { Strip } from "@/app/ui/v3/place";
import { ReadingsTable } from "@/app/ui/v3/readings";
import { Signal } from "@/app/ui/v3/signal";
import type { FloorLine } from "@/lib/control";
import { OUTCOME, UNIT, figure, minutesText } from "@/lib/display";
import type { MachineDetail } from "@/lib/floor";
import { when } from "@/lib/v3/format";
import { toolNames, type Ticket } from "@/lib/work";

import type { Href, Row } from "./rows";

/** The energy steps' signal words, as the technician's screen names them (ADR-135). */
const ENERGY: Readonly<Record<string, string>> = { isolation: "ตัดพลังงาน", verify: "ตรวจพลังงานเป็นศูนย์", restore: "คืนพลังงาน", hazard: "ระวังอันตราย" };

const ORIGIN: Readonly<Record<Ticket["origin"], string>> = {
  condition: "ระบบตรวจพบ",
  scheduled: "ครบรอบบำรุงรักษา",
  manual: "มีคนแจ้งซ่อม",
};

/**
 * What stands behind the question beside it: where the machine is, what it
 * read, what the technician will be given, what was done to it before and what
 * people wrote. What is wrong, who goes and what it costs are in the panel, and
 * are not said twice.
 */
export function Detail({ row, line, trends, open, href, tz, now }: { row: Row; line: FloorLine | null; trends: MachineDetail["trends"]; open: boolean; href: Href; tz: string; now: Date }) {
  const job = row.job;
  return (
    <article className="ctl-card bd-job" aria-label={`ใบงาน ${row.ref}`}>
      <header className="bd-job-h">
        <Link className="bd-back" href={href({ wo: null, do: null })} aria-label="กลับไปที่รายการ">
          <ChevronLeft size={22} aria-hidden="true" />
        </Link>
        <h2>{row.ref}</h2>
        {job && <span className="label">{`${ORIGIN[job.origin]}${job.opened_at ? ` ${when(job.opened_at, tz, now)}` : ""}`}</span>}
      </header>
      {job ? (
        <>
          {line && <Strip line={line} machine={job.machine_id} />}
          {(trends ?? []).length > 0 && row.kind !== "finished" && (
            <section aria-labelledby="sig-h">
              <Signal key={job.ref} title={<h3 id="sig-h">สัญญาณ</h3>} trends={trends ?? []} first={job.reading?.metric_name ?? null} timezone={tz} now={now.toISOString()} />
            </section>
          )}
          <Why job={job} priority={row.proposal?.priority_reason ?? job.priority_reason} tz={tz} now={now} />
          <Steps job={job} open={open} tz={tz} now={now} />
          {((job.readings ?? []).length > 0 || unrecorded(job).length > 0) && (
            <section aria-labelledby="read-h">
              <h3 id="read-h">ค่าที่ช่างวัดได้</h3>
              {(job.readings ?? []).length > 0 && <ReadingsTable rows={job.readings ?? []} timezone={tz} />}
              {/* A measured step with no value is said, not left out (ADR-148). */}
              {unrecorded(job).length > 0 && <p className="label">{`ยังไม่ได้บันทึกค่า: ขั้นที่ ${unrecorded(job).join(", ")}`}</p>}
            </section>
          )}
          <Before job={job} tz={tz} now={now} />
          <section aria-labelledby="act-h">
            <h3 id="act-h">บันทึกของงานนี้</h3>
            <ActivityList items={activity(row)} timezone={tz} now={now} />
            {row.kind !== "finished" && (
              <details className="bd-more">
                <summary>เขียนถึงช่าง</summary>
                <CommentForm workOrder={row.ref} back={href({ wo: row.ref })} />
              </details>
            )}
          </section>
        </>
      ) : (
        <EmptyState>อ่านรายละเอียดใบงานนี้จากระบบไม่ได้ตอนนี้</EmptyState>
      )}
    </article>
  );
}

/** Why the job exists and why it stands where it does, kept apart (ADR-005), each fact once. */
function Why({ job, priority, tz, now }: { job: Ticket; priority: string | null; tz: string; now: Date }) {
  // The cost of waiting is the decision's own figure above; it is not repeated here.
  const ranks = (priority ?? "").split(" · ").filter((one) => one && !/\d+ คัน/.test(one));
  return (
    <section aria-labelledby="why-h">
      <h3 id="why-h">ทำไมต้องทำ</h3>
      <dl className="bd-facts">
        <div>
          <dt>{ORIGIN[job.origin]}</dt>
          <dd>{job.origin === "condition" ? measured(job, tz, now) : job.reason}</dd>
        </div>
        {(job.also_open ?? []).length > 0 && (
          <div>
            <dt>งานอื่นที่เครื่องนี้</dt>
            <dd>{(job.also_open ?? []).join(" · ")}</dd>
          </div>
        )}
        {job.handover_note && (
          <div>
            <dt>ช่างคนก่อนส่งต่อ</dt>
            <dd>{job.handover_note}</dd>
          </div>
        )}
        {ranks.length > 0 && (
          <div>
            <dt>ทำไมอยู่ลำดับนี้</dt>
            <dd>{ranks.join(" · ")}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

/** The measurement behind a condition ticket, against its limit; a switch reads as a switch, not as 0 or 1. */
function measured(job: Ticket, tz: string, now: Date): ReactNode {
  const r = job.reading;
  if (!r || r.value === null) return job.reason;
  const at = r.measured_at ? ` เมื่อ ${when(r.measured_at, tz, now)}` : "";
  const name = r.metric_title ?? r.metric_name;
  if (r.unit === "bool") return `${name}ไม่อยู่ในสถานะปกติ${at}`;
  const unit = r.unit ? ` ${UNIT[r.unit] ?? r.unit}` : "";
  const limit = r.comparison === "above" ? "ไม่เกิน" : r.comparison === "below" ? "ไม่ต่ำกว่า" : "";
  return (
    <>
      {`${name} `}
      <b className="mono">{`${figure(r.value)}${unit}`}</b>
      {at}
      {r.threshold !== null && <span className="label">{` · เกณฑ์${limit} ${figure(r.threshold)}${unit}`}</span>}
    </>
  );
}

/** What the technician will get: how many steps, where the energy is cut, which pages, whose approval. */
function Steps({ job, open, tz, now }: { job: Ticket; open: boolean; tz: string; now: Date }) {
  if (job.steps.length === 0) {
    const look = job.where_to_look ?? [];
    return (
      <section aria-labelledby="steps-h">
        <h3 id="steps-h">{["in_progress", "handed_over", "closed"].includes(job.status) ? "ขั้นตอนที่ช่างใช้" : "ขั้นตอนที่ช่างจะได้"}</h3>
        <p className="bd-missing">
          <CircleAlert size={18} aria-hidden="true" />
          <span>
            {job.where_to_look_note ?? "ยังไม่มีขั้นตอนที่วิศวกรอนุมัติสำหรับอาการนี้ ช่างจะได้ชื่อคู่มือที่ควรเปิดดูแทน:"}
            {look.length > 0 && (
              <span className="label">{` ${look.map((one) => `${one.manual}${one.page !== null ? ` หน้า ${one.page}` : ""}`).join(" · ")}`}</span>
            )}
          </span>
        </p>
      </section>
    );
  }
  const cuts = [...new Set(job.steps.flatMap((step) => (step.kind === "isolation" ? (step.isolation_points ?? []).map((p) => p.point_id) : [])))];
  const pages = [...new Set(job.steps.map((step) => step.page))].sort((a, b) => a - b);
  return (
    <section aria-labelledby="steps-h">
      <h3 id="steps-h">{["in_progress", "handed_over", "closed"].includes(job.status) ? "ขั้นตอนที่ช่างใช้" : "ขั้นตอนที่ช่างจะได้"}</h3>
      <p>
        {`${job.steps.length} ขั้นจากคู่มือหน้า ${pages.join(", ")}`}
        {cuts.length > 0 && <b className="bd-cut">{` · ต้องตัดพลังงานที่ ${cuts.join(", ")}`}</b>}
        {job.approval && <span className="label">{` · อนุมัติโดย ${job.approval.approved_by}${job.approval.revision !== null ? ` ฉบับที่ ${job.approval.revision}` : ""}`}</span>}
      </p>
      <details className="bd-more" open={open || undefined}>
        <summary>ดูขั้นตอนทั้งหมด</summary>
        <Playbook job={job} tz={tz} now={now} />
      </details>
    </section>
  );
}

/** What was done on this machine before; open one line at a time, never a wall. */
function Before({ job, tz, now }: { job: Ticket; tz: string; now: Date }) {
  const history = job.history ?? [];
  if (history.length === 0) return null;
  return (
    <section aria-labelledby="hist-h">
      <h3 id="hist-h">ครั้งก่อนที่เครื่องนี้</h3>
      <ul className="bd-history">
        {history.map((past) => (
          <li key={past.ref}>
            <span className="label bd-when">{when(past.closed_at, tz, now)}</span>
            <span>
              {past.title.startsWith(`${job.machine_id} `) ? past.title.slice(job.machine_id.length + 1) : past.title}
              <span className="label">{` · ${OUTCOME[past.outcome] ?? past.outcome} · ${minutesText(past.minutes)} · ${past.by.join(", ")}`}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Measured steps of this job with no value recorded, 1-based (ADR-148). */
function unrecorded(job: Ticket): number[] {
  // Only once somebody has worked it: a job not started has nothing missing yet.
  if (job.status !== "in_progress" && job.status !== "handed_over" && job.status !== "closed") return [];
  const done = new Set((job.readings ?? []).map((one) => one.step));
  return job.steps.flatMap((one, index) =>
    one.field && one.field.kind !== "checkbox" && !done.has(index + 1) ? [index + 1] : [],
  );
}

/** The steps the technician will get, from the snapshot, each with its page (principle 2). */
function Playbook({ job, tz, now }: { job: Ticket; tz: string; now: Date }) {
  return (
    <div className="bd-steps-body">
      {job.playbook_warning && (
        <p className="bd-callout warn" role="note">
          <CircleAlert size={18} aria-hidden="true" />
          <span>{job.playbook_warning}</span>
        </p>
      )}
      {job.approval && (
        <p className="label">
          {[
            job.approval.revision !== null ? `ฉบับที่ ${job.approval.revision}` : null,
            `อนุมัติโดย ${job.approval.approved_by} ${when(job.approval.approved_at, tz, now)}`,
            job.approval.manual,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {job.steps.length === 0 ? (
        <EmptyState>
          {job.where_to_look_note ?? "ยังไม่มีขั้นตอนที่วิศวกรอนุมัติ ช่างจะเห็นหน้าในคู่มือที่ควรเปิดดู หรือให้ถามวิศวกร"}
          {(job.where_to_look ?? []).map((look) => (
            <span key={`${look.document_id}-${look.page}`} className="label">
              {` · ${look.manual}${look.page !== null ? ` หน้า ${look.page}` : ""}`}
            </span>
          ))}
        </EmptyState>
      ) : (
        <ol className="bd-steps">
          {job.steps.map((step, index) => (
            <li key={index} className={(step.kind ?? "normal") !== "normal" ? "isolation" : undefined}>
              <span className="mono bd-n">{index + 1}</span>
              <span className="bd-step-text">
                {(step.kind ?? "normal") !== "normal" && (
                  <Pill tone="danger">{ENERGY[step.kind ?? ""] ?? "พลังงาน"}</Pill>
                )} {step.text_th ?? step.text}
                {(step.isolation_points ?? []).length > 0 && (
                  <span className="label">{` · จุดตัด ${(step.isolation_points ?? []).map((p) => p.label).join(", ")}`}</span>
                )}
              </span>
              <a className="bd-page" href={`/manual/${encodeURIComponent(step.source_doc)}#page=${step.page}`}>
                หน้า {step.page}
              </a>
            </li>
          ))}
        </ol>
      )}
      {job.tools.length > 0 && <p className="label">{`เครื่องมือ: ${toolNames(job).join(", ")}`}</p>}
    </div>
  );
}

/** Events the record holds for this job; nothing inferred. */
function activity(row: Row): Activity[] {
  const items: Activity[] = [];
  const job = row.job;
  if (row.proposal) {
    items.push({
      actor: "ระบบ",
      text: `เสนอให้ ${row.proposal.assignee_names.join(", ") || "ช่าง"} · รอหัวหน้ากะยืนยัน`,
      at: row.proposal.proposed_at,
    });
  }
  if (job?.started_at) items.push({ actor: "ช่าง", text: "เริ่มงาน", at: job.started_at });
  if (job?.reading?.measured_at && job.reading.value !== null) {
    const { metric_title, metric_name, value, unit } = job.reading;
    const read = unit === "bool" ? "ผิดปกติ" : `${figure(value)} ${unit ? (UNIT[unit] ?? unit) : ""}`.trim();
    items.push({ actor: "ระบบ", text: `อ่าน${metric_title ?? metric_name}ได้ ${read}`, at: job.reading.measured_at });
  }
  if (job?.recurrence && job.finding_kind !== "predicted") {
    items.push({ actor: "ระบบ", text: "ตรวจพบครั้งแรก", at: job.recurrence.detected_at });
  }
  // What people wrote on the job, under their own names (ADR-153).
  for (const one of job?.comments ?? []) items.push({ actor: one.author_name, text: one.text, at: one.at });
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

