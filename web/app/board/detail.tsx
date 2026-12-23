import { ChevronLeft, CircleAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { CommentForm } from "@/app/ui/comment-form";
import { ActivityList, Avatar, EmptyState, MachinePhoto, Pill, StatePill, type Activity } from "@/app/ui/v3/parts";
import { ReadingsTable } from "@/app/ui/v3/readings";
import { OUTCOME, UNIT, figure, minutesText } from "@/lib/display";
import type { TechnicianView } from "@/lib/floor";
import { stateOf } from "@/lib/v3/board";
import { crewState } from "@/lib/v3/crew";
import { when } from "@/lib/v3/format";
import { priorityPill } from "@/lib/v3/status";
import { toolNames, type Proposal, type Ticket } from "@/lib/work";

import { KindMark, progress } from "./list";
import { cars } from "./parts";
import { people, titleOf, type Href, type Machine, type Row } from "./rows";

/** The energy steps' signal words, as the technician's screen names them (ADR-135). */
const ENERGY: Readonly<Record<string, string>> = { isolation: "ตัดพลังงาน", verify: "ตรวจพลังงานเป็นศูนย์", restore: "คืนพลังงาน", hazard: "ระวังอันตราย" };

const ORIGIN: Readonly<Record<Ticket["origin"], string>> = {
  condition: "ระบบตรวจพบจากสัญญาณ",
  scheduled: "ครบรอบบำรุงรักษา",
  manual: "มีคนแจ้งซ่อม",
};

/**
 * One job on the right: what and where, then the one decision with what waiting
 * costs beside it, then what backs it. Everything a lead does not need to decide
 * is under a heading that opens.
 */
export function Detail({
  row,
  after,
  crew,
  showSteps,
  asking,
  href,
  machine,
  tz,
  now,
}: {
  row: Row;
  /** The machine this person is already offered a more important job on, when they are. */
  after: string | null;
  crew: TechnicianView[];
  showSteps: boolean;
  asking: boolean;
  href: Href;
  machine: Machine | undefined;
  tz: string;
  now: Date;
}) {
  const job = row.job;
  const state = stateOf(row.kind, row.active?.status ?? job?.status);
  return (
    <section className="bd3-detail" aria-label={`ใบงาน ${row.ref}`}>
      <Link className="bd3-back" href={href({ wo: null, pane: null, do: null })}>
        <ChevronLeft size={20} aria-hidden="true" />
        กลับไปที่รายการ
      </Link>
      <header className="bd3-dhead">
        <div className="bd3-dtitle">
          <p className="bd3-tags">
            <StatePill value={state} dot />
            {job && <StatePill value={priorityPill(job)} />}
            {job?.safety_critical && <Pill tone="danger">เกี่ยวกับความปลอดภัย</Pill>}
            <span className="label mono">{row.ref}</span>
          </p>
          <h2 className="bd3-h">
            <KindMark job={job} size={24} />
            <span>{titleOf(row)}</span>
          </h2>
          {job && (
            <p className="bd3-place">
              {[job.station_name ?? job.station, job.line_name && `สาย${job.line_name}`].filter(Boolean).join(" · ")}
              {" · "}
              {/* The machine's own page: its rules, history and manuals (PLAN M9). */}
              <Link className="mono" href={`/machines/${encodeURIComponent(job.machine_id)}`}>
                {job.machine_id}
              </Link>
            </p>
          )}
        </div>
        {machine?.photo && <MachinePhoto photo={machine.photo} size={72} alt="" />}
      </header>

      {row.proposal ? (
        <Decision one={row.proposal} job={job} after={after} crew={crew} asking={asking} href={href} tz={tz} now={now} />
      ) : (
        <Standing row={row} note={state.note} tz={tz} now={now} />
      )}

      {job ? (
        <div className="bd3-body">
          <Why job={job} priority={row.proposal?.priority_reason ?? job.priority_reason} tz={tz} now={now} />
          <Steps job={job} open={showSteps} tz={tz} now={now} />
          {((job.readings ?? []).length > 0 || unrecorded(job).length > 0) && (
            <section className="bd3-sec">
              <h3>ค่าที่ช่างวัดได้</h3>
              {(job.readings ?? []).length > 0 && <ReadingsTable rows={job.readings ?? []} timezone={tz} />}
              {/* A measured step with no value is said, not left out (ADR-148). */}
              {unrecorded(job).length > 0 && <p className="label">{`ยังไม่ได้บันทึกค่า: ขั้นที่ ${unrecorded(job).join(", ")}`}</p>}
            </section>
          )}
          <Before job={job} tz={tz} now={now} />
          <section aria-labelledby="act-h" className="bd3-sec">
            <h3 id="act-h">บันทึกของงานนี้</h3>
            <ActivityList items={activity(row)} timezone={tz} now={now} />
            {row.kind !== "finished" && (
              <details className="bd3-more">
                <summary>เขียนความเห็นถึงช่าง</summary>
                <CommentForm workOrder={row.ref} back={href({ wo: row.ref })} />
              </details>
            )}
          </section>
          {machine?.photo?.sample && <p className="meta">{`ภาพเครื่องเป็นภาพตัวอย่าง · ${machine.photo.credit}`}</p>}
        </div>
      ) : (
        <EmptyState>อ่านรายละเอียดใบงานนี้จากระบบไม่ได้ตอนนี้</EmptyState>
      )}
    </section>
  );
}

/** The one question a proposal asks: send this person now, or let the line lose this many cars. */
function Decision({
  one,
  job,
  after,
  crew,
  asking,
  href,
  tz,
  now,
}: {
  one: Proposal;
  job: Ticket | null;
  after: string | null;
  crew: TechnicianView[];
  asking: boolean;
  href: Href;
  tz: string;
  now: Date;
}) {
  const first = one.assignee_names[0];
  const lost = cars(one);
  // Whose hands are full right now, and whose are not: what a lead asks first when
  // a line is losing cars. Read from the crew list, the same one every page shows.
  const doing = crew.find((person) => person.user === one.assignees[0])?.holding.find((held) => held.working_since !== null);
  const isFree = (user: string) => crew.some((person) => person.user === user && crewState(person) === "free");
  const free = doing || after ? one.others.filter((person) => isFree(person.user) && !after) : [];
  const [spare] = free;
  const standing = doing
    ? `กำลังทำ ${doing.machine_id} อยู่ จะไปงานนี้ได้เมื่อเสร็จ`
    : after
      ? `เป็นงานที่ 2 ต่อจาก ${after}`
      : "ว่างอยู่ตอนนี้";
  return (
    <section className="bd3-ask" aria-label="การตัดสินใจ">
      <div className="bd3-ask-facts">
        <div>
          <p className="label">{job?.finding_kind === "predicted" ? "ถ้าเครื่องหยุดตามที่คาด" : "ถ้ารอ"}</p>
          {lost === null ? (
            <p className="bd3-ask-v none">ผังสายยังบอกไม่ได้</p>
          ) : (
            <p className="bd3-ask-v">
              สายเสียราว <b className="mono">{lost}</b> คัน
            </p>
          )}
          {job?.eta_text && <p className="label">{job.eta_text}</p>}
        </div>
        <div>
          <p className="label">ระบบเสนอให้</p>
          <p className="bd3-ask-v bd3-person">
            {first && <Avatar name={first} size={28} />}
            {one.assignee_names.join(", ") || "ยังไม่มีชื่อ"}
          </p>
          <p className="label">
            {[standing, job?.required_skill_name && `มีทักษะ${job.required_skill_name}`, job && `งานใช้เวลาราว ${minutesText(job.estimated_minutes)}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="bd3-acts">
        <form method="post" action="/overview/confirm">
          <input type="hidden" name="ref" value={one.ref} />
          <button type="submit" className="btn primary bd3-confirm">
            {first ? `ยืนยันให้ ${first}` : "ยืนยัน"}
          </button>
        </form>
        {spare && (
          <form method="post" action="/overview/confirm">
            <input type="hidden" name="ref" value={one.ref} />
            <input type="hidden" name="assignee" value={spare.user} />
            <button type="submit" className="btn">{`ให้ ${spare.name} ที่ว่างอยู่`}</button>
          </form>
        )}
        {one.others.length > 0 && (
          <details className="bd3-menu">
            <summary className="btn">ให้คนอื่น</summary>
            <div className="bd3-menu-panel" role="group" aria-label="ให้คนอื่นทำ">
              <p className="label">ส่งงานนี้ให้คนอื่นในกะเดียวกันทันที</p>
              <ul>
                {one.others.map((person) => (
                  <li key={person.user}>
                    <form method="post" action="/overview/confirm">
                      <input type="hidden" name="ref" value={one.ref} />
                      <input type="hidden" name="assignee" value={person.user} />
                      <button type="submit" className="btn">
                        {`ให้ ${person.name}`}
                        <span className="label">{isFree(person.user) ? "ว่างอยู่" : "มีงานในมือ"}</span>
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )}
        {!asking && (
          <Link className="btn text" href={href({ wo: one.ref, do: "aside" })}>
            พักไว้ก่อน
          </Link>
        )}
        <p className="label bd3-ask-until">{`ถ้าไม่ตอบก่อน ${when(one.expires_at, tz, now)} ระบบจะจัดคนใหม่`}</p>
      </div>
      {asking && <AsideForm one={one} />}
    </section>
  );
}

/** Where a job that needs no answer stands: who has it, how far, and the lead's own move if there is one. */
function Standing({ row, note, tz, now }: { row: Row; note: string | null; tz: string; now: Date }) {
  const job = row.job;
  const names = people(row);
  const locks = job?.locks ?? [];
  if (row.kind === "held") return <ReleaseForm row={row} />;
  if (row.kind === "aside") {
    return (
      <form method="post" action="/overview/bring-back" className="bd3-ask bd3-inline">
        <input type="hidden" name="ref" value={row.ref} />
        <div>
          <p className="label">เหตุผลที่คุณพักไว้</p>
          <p>{row.why}</p>
        </div>
        <button type="submit" className="btn">
          <Undo2 size={16} aria-hidden="true" />
          นำกลับมา
        </button>
      </form>
    );
  }
  return (
    <section className="bd3-ask" aria-label="สถานะงาน">
      <div className="bd3-ask-facts">
        {names.length > 0 && (
          <div>
            <p className="label">{row.finished ? "ปิดงานโดย" : "ช่าง"}</p>
            <p className="bd3-ask-v bd3-person">
              <Avatar name={names[0]!} size={28} />
              {names.join(", ")}
            </p>
            {note && <p className="label">{note}</p>}
          </div>
        )}
        {row.kind === "unassigned" && (
          <div>
            <p className="label">ยังไม่มีคนรับ</p>
            <p>{row.why ?? note}</p>
          </div>
        )}
        {row.kind === "active" && (
          <div>
            <p className="label">{job?.started_at ? `เริ่ม ${when(job.started_at, tz, now)}` : "ความคืบหน้า"}</p>
            <p className="bd3-ask-v">{progress(job)}</p>
            {locks.length > 0 && (
              <p className="label">{`ล็อกอยู่ ${locks.length} จุด: ${locks.map((lock) => `${lock.point_id} กุญแจ ${lock.lock_no}`).join(", ")}`}</p>
            )}
          </div>
        )}
        {row.finished && (
          <div>
            <p className="label">{`ปิด ${row.finished.closed_when}`}</p>
            <p className="bd3-ask-v">{OUTCOME[row.finished.outcome] ?? row.finished.outcome}</p>
            {row.finished.note && <p className="label">{row.finished.note}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

/** Why the job exists and why it stands where it does, kept apart (ADR-005), each fact once. */
function Why({ job, priority, tz, now }: { job: Ticket; priority: string | null; tz: string; now: Date }) {
  // The cost of waiting is the decision's own figure above; it is not repeated here.
  const ranks = (priority ?? "").split(" · ").filter((one) => one && !/\d+ คัน/.test(one));
  return (
    <section className="bd3-sec" aria-labelledby="why-h">
      <h3 id="why-h">ทำไมต้องทำ</h3>
      <dl className="bd3-facts">
        <div>
          <dt>{ORIGIN[job.origin]}</dt>
          <dd>{job.origin === "condition" ? measured(job, tz, now) : job.reason}</dd>
        </div>
        {/* Since when, not "repeated 4 times": a door left open is read again every
            minute, and each reading is not a new event. */}
        {job.recurrence && job.finding_kind === "detected" && (
          <div>
            <dt>เป็นมาตั้งแต่</dt>
            <dd>{when(job.recurrence.detected_at, tz, now)}</dd>
          </div>
        )}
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
      <section className="bd3-sec" aria-labelledby="steps-h">
        <h3 id="steps-h">ขั้นตอนที่ช่างจะได้</h3>
        <p className="bd3-none-yet">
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
    <section className="bd3-sec" aria-labelledby="steps-h">
      <h3 id="steps-h">ขั้นตอนที่ช่างจะได้</h3>
      <p>
        {`${job.steps.length} ขั้นจากคู่มือหน้า ${pages.join(", ")}`}
        {cuts.length > 0 && <b className="bd3-cut">{` · ต้องตัดพลังงานที่ ${cuts.join(", ")}`}</b>}
        {job.approval && <span className="label">{` · อนุมัติโดย ${job.approval.approved_by}${job.approval.revision !== null ? ` ฉบับที่ ${job.approval.revision}` : ""}`}</span>}
      </p>
      <details className="bd3-more" open={open || undefined}>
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
    <section className="bd3-sec" aria-labelledby="hist-h">
      <h3 id="hist-h">ครั้งก่อนที่เครื่องนี้</h3>
      <ul className="bd3-history">
        {history.map((past) => (
          <li key={past.ref}>
            <span className="label bd3-when">{when(past.closed_at, tz, now)}</span>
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
    <div className="bd3-steps-body">
      {job.playbook_warning && (
        <p className="bd3-callout warn" role="note">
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
        <ol className="bd3-steps">
          {job.steps.map((step, index) => (
            <li key={index} className={(step.kind ?? "normal") !== "normal" ? "isolation" : undefined}>
              <span className="mono bd3-n">{index + 1}</span>
              <span className="bd3-step-text">
                {(step.kind ?? "normal") !== "normal" && (
                  <Pill tone="danger">{ENERGY[step.kind ?? ""] ?? "พลังงาน"}</Pill>
                )} {step.text_th ?? step.text}
                {(step.isolation_points ?? []).length > 0 && (
                  <span className="label">{` · จุดตัด ${(step.isolation_points ?? []).map((p) => p.label).join(", ")}`}</span>
                )}
              </span>
              <a className="bd3-page" href={`/manual/${encodeURIComponent(step.source_doc)}#page=${step.page}`}>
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

/** "พักไว้ก่อน" with the reason it asks for (ADR-059): agreeing explains itself, disagreeing does not. */
function AsideForm({ one }: { one: Proposal }) {
  return (
    <form method="post" action="/overview/reject" className="bd3-form aside">
      <input type="hidden" name="ref" value={one.ref} />
      <label>
        <span className="label">พักไว้ก่อน · ทำไมยังไม่ควรทำตอนนี้</span>
        <textarea className="input" name="reason" rows={2} required placeholder="เช่น รอหยุดสายตอนพักเที่ยง" />
      </label>
      <p className="label">ระบบจะไม่เสนองานนี้อีกจนจบกะ หรือจนกว่าคุณจะนำกลับมา</p>
      <button type="submit" className="btn">
        พักไว้ พร้อมเหตุผลนี้
      </button>
    </form>
  );
}

/** Releasing held work, which needs a reason (ADR-059). */
function ReleaseForm({ row }: { row: Row }) {
  return (
    <form method="post" action="/overview/release" className="bd3-ask bd3-form">
      <input type="hidden" name="ref" value={row.ref} />
      {row.why && <p>{row.why}</p>}
      <label>
        <span className="label">ปล่อยงานนี้เลย · ทำไมต้องปล่อยตอนนี้</span>
        <textarea className="input" name="reason" rows={2} required placeholder="เช่น สาย A หยุดรอชิ้นนี้อยู่" />
      </label>
      <button type="submit" className="btn">
        ปล่อยงาน พร้อมเหตุผลนี้
      </button>
    </form>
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

