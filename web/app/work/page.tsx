import { ArrowLeft, ArrowRight, ArrowRightLeft, BookOpen, Check, ChevronRight, CircleAlert, CircleCheck, History, Info, ListOrdered, Lock, Megaphone, MessageSquare, Printer, SquareCheck } from "lucide-react";
import Link from "next/link";
import { sameDay, when } from "@/lib/v3/format";
import type { ReactNode } from "react";

import { KeepFresh } from "@/app/ui/keep-fresh";
import { SheetClose } from "@/app/ui/v2/sheet-close";
import { DANGER, ENERGY_WORD, HAZARD_TITLE, SignalWord } from "@/app/work/[ref]/steps/energy";
import { NotYours, Shell } from "@/app/ui/shell";
import { Approved, Clock, Me, PhoneFrame, Row, Th } from "@/app/ui/v2/frame";
import { LockBar, Sign } from "@/app/ui/v2/signs";
import { PlaceHead } from "@/app/ui/v3/place";
import { linePlan } from "@/lib/control";
import { startWork } from "@/app/work/actions";
import { DisagreeForm } from "@/app/work/disagree-form";
import { CommentForm } from "@/app/ui/comment-form";
import { OUTCOME, UNIT, bandFor, figure, minutesText, plantDay, plantTime, seenLine } from "@/lib/display";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { currentRound, myLocks, myWork, proposals, toolNames, type IsolationPoint, type Reading, type Ticket } from "@/lib/work";
import { MyLocks } from "@/app/work/my-locks";
import { Badge } from "@/app/overview/floor-plan";
import { readJobTab, stepState, type JobTab } from "@/lib/v3/job";

/**
 * One job, not a menu - the way a ride-hailing app hands a driver one trip
 * (ADR-093). In the order somebody needs it: where to walk, what is wrong, what
 * can hurt there, what to carry, and one button (ADR-161).
 *
 * The scheduler has already decided the order, and offering a list would let a
 * technician take the easy one first, which is what the load gate exists to
 * prevent (ADR-011, ADR-058). What is queued behind it is shown and is not
 * selectable. Every sentence on it was written by the backend (ADR-005).
 */
export default async function WorkPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string; ref?: string; tab?: string }>;
}) {
  const account = await requireAccount();
  const { error, done, ref, tab: asked } = await searchParams;
  const tab: JobTab = readJobTab(asked);
  if (account.role !== "technician") {
    return (
      <Shell account={account} current="/work">
        <NotYours home={homeFor(account.role)} what="หน้านี้เป็นหน้างานของช่าง" />
      </Shell>
    );
  }

  const [round, mine, plan, locksOn] = await Promise.all([currentRound(), myWork(), linePlan(), myLocks()]);
  const now = new Date();
  const top = (
    <>
      <p className="tk-title">งานของฉัน</p>
      <Clock now={now} timezone={round.timezone} date={false} />
    </>
  );
  const me = <Me account={account} />;
  // What the last button did, said once (ADR-126).
  const doneLine =
    done === "closed"
      ? `ปิดงาน ${ref ?? ""} แล้ว หัวหน้ากะเห็นผลและบันทึกของคุณแล้ว`
      : done === "handed"
        ? `ส่งต่องาน ${ref ?? ""} แล้ว หัวหน้ากะจะส่งให้ช่างคนอื่น`
        : done === "unlocked"
          ? "บันทึกว่าปลดกุญแจแล้ว ทะเบียนอัปเดตแล้ว"
          : null;
  const recorded = doneLine && (
    <div className="callout is-ok v-note" role="status">
      <CircleCheck size={20} aria-hidden />
      <div>
        <Th>{doneLine}</Th>
      </div>
    </div>
  );

  if (mine.length === 0) {
    // "Nothing yet" and "waiting for your shift lead" are different sentences (ADR-005, ADR-071 §7).
    const waiting = (await proposals()).filter((one) => one.assignees.includes(account.user));
    return (
      <PhoneFrame top={top} end={me}>
        {recorded}
        <MyLocks locks={locksOn} timezone={round.timezone} />
        <div className="v-card" style={{ marginTop: 16 }}>
          <h1 className="sym">{waiting.length > 0 ? "มีงานรอหัวหน้ากะยืนยัน" : "ยังไม่มีงานที่ส่งถึงคุณ"}</h1>
          <p style={{ marginTop: 8 }}>
            <Th>
              {waiting.length > 0
                ? `ระบบจัดงานให้คุณแล้ว ${waiting.length} งาน พอหัวหน้ากะยืนยัน งานจะขึ้นที่หน้านี้`
                : "เมื่อมีงานใหม่ จะขึ้นที่หน้านี้ทันที"}
            </Th>
          </p>
        </div>
        <nav className="sec rows" aria-label="ทางเลือกอื่น">
          <Row icon={<Megaphone size={24} aria-hidden />} label="แจ้งซ่อมเครื่องที่เจอปัญหา" sub="เลือกสถานีและเครื่อง ไม่ต้องพิมพ์" href="/report" />
        </nav>
      </PhoneFrame>
    );
  }

  const [job, ...next] = mine as [Ticket, ...Ticket[]];
  if (tab === "steps")
    return (
      <Part title="ทุกขั้น" job={job}>
        <StepList job={job} at={Math.min(Math.max(job.step_reached ?? 1, 1), Math.max(job.steps.length, 1))} started={job.status === "in_progress"} />
      </Part>
    );
  if (tab === "history")
    return (
      <Part title="เคยซ่อมอะไร" job={job}>
        <HistoryList job={job} timezone={round.timezone} />
      </Part>
    );
  if (tab === "talk")
    return (
      <Part title="ข้อความในงานนี้" job={job}>
        <Talk job={job} timezone={round.timezone} />
      </Part>
    );
  const seen = seenLine(job, round.timezone);
  const inProgress = job.status === "in_progress";
  const total = job.steps.length;
  // Where the steps have got to: the last mark, or the first step (ADR-134).
  const at = Math.min(Math.max(job.step_reached ?? 1, 1), Math.max(total, 1));
  const base = `/work/${encodeURIComponent(job.ref)}`;
  const steps = `${base}/steps`;
  // The title is the backend's "MC-012 มอเตอร์สายพาน..."; the machine is the heading above it.
  const symptom = job.title ? job.title.replace(job.machine_id, "").trim() : job.reason;
  // The same trouble on this machine before says more than whatever was repaired last.
  const again = job.history?.find((past) => job.title !== undefined && past.title === job.title);
  const points = lockPoints(job.steps);
  const kit = [...(points.length > 0 ? [`แม่กุญแจล็อก ${points.length} ตัว`] : []), ...toolNames(job)];
  const now_ = job.steps[at - 1]?.kind ?? "normal";
  const doing = ENERGY_WORD[now_];

  return (
    <PhoneFrame top={top} end={me}>
      <KeepFresh />
      <LockBar locks={job.locks ?? []} you={account.user} timezone={round.timezone} />
      {recorded}
      {error !== undefined && (
        <div className="callout is-bad v-note" role="alert">
          <CircleAlert size={24} aria-hidden />
          <div>
            <Th>{error}</Th>
          </div>
        </div>
      )}
      <div className="tk-card">
        <PlaceHead job={job} plan={plan} />
        <section aria-labelledby="job-h">
          <h1 className="tk-what" id="job-h">
            <Th>{symptom}</Th>
          </h1>
          <p className="tk-why">
            <svg viewBox="-14 -14 28 28" width={24} height={24} aria-hidden="true">
              <Badge state={job.finding_kind === "predicted" ? "predicted" : job.finding_kind === "detected" ? "over_threshold" : "reported"} />
            </svg>
            <span>
              <Th>{bandFor(job).label}</Th>
            </span>
          </p>
          {/* The interval always with the time (ADR-123). */}
          {job.eta && job.eta_confidence_minutes !== null && (
            <p>
              <Th>{`ถึงเกณฑ์ราว${sameDay(job.eta, now, round.timezone) ? "วันนี้ " : " "}${when(job.eta, round.timezone, now)} น. (±${withinText(job.eta_confidence_minutes)})`}</Th>
            </p>
          )}
        </section>
      </div>

      {/* What can hurt somebody, before the walk and never behind a tap (REQ-H-05, ADR-142). */}
      {job.missing_verify && (
        <div className="callout is-bad v-note" role="alert">
          <CircleAlert size={24} aria-hidden />
          <div>
            <b>ขาดการตรวจยืนยันพลังงานเป็นศูนย์</b> แจ้งหัวหน้ากะก่อนเริ่ม
          </div>
        </div>
      )}
      {job.playbook_warning !== null && (
        <div className="callout is-bad v-note">
          <CircleAlert size={24} aria-hidden />
          <div>
            <b>คู่มือของเครื่องนี้เพิ่งถูกเปลี่ยน</b> ขั้นตอนชุดนี้รอวิศวกรตรวจใหม่ ให้เทียบกับคู่มือก่อนลงมือ
          </div>
        </div>
      )}
      {job.recurrence?.status === "superseded" && (
        <div className="callout is-bad v-note">
          <CircleAlert size={24} aria-hidden />
          <div>
            <b>สถานะล่าสุด:</b> อาการนี้เกินเกณฑ์แล้ว ไม่ใช่แค่คาดการณ์ ให้ถือเป็นงานด่วน
          </div>
        </div>
      )}
      {total === 0 ? <NothingApproved engineer={job.engineer ?? null} /> : <Dangers steps={job.steps} points={points} locks={job.locks ?? []} you={account.user} />}
      {job.handover_note && (
        <div className="callout v-note">
          <Info size={24} aria-hidden />
          <div>
            <b>ช่างคนก่อนทำไว้ถึงตรงนี้</b>
            <p>
              <Th>{job.handover_note}</Th>
            </p>
          </div>
        </div>
      )}
      {/* What the reporter saw, before the walk to the machine (trial-kong, ADR-142). */}
      {job.photo && (
        <a className="mref v-note" href={`${base}/photo`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- served through this origin from the API; nothing to optimise */}
          <img className="thumb" src={`${base}/photo`} alt="" />
          <span className="t">
            รูปจากคนแจ้ง
            <small>แตะเพื่อดูเต็มจอ</small>
          </span>
        </a>
      )}

      <dl className="tk-card tk-kit">
        {kit.length > 0 && (
          <div>
            <dt>เอาไปด้วย</dt>
            <dd>
              <ul>
                {kit.map((one) => (
                  <li key={one}>
                    <Th>{one}</Th>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {/* Written by the backend when the job was created, never here; the
            "<symptom> ที่เครื่อง <machine> · " it opens with is the heading above.
            A forecast's is the heading and the line under it once more. Below the
            danger, because where it was found is not what can hurt somebody. */}
        {!job.eta && (
          <div>
            <dt>ที่มา</dt>
            <dd>
              <Th>{withoutHeading(job.reason, symptom)}</Th>
              {seen !== null && <Th>{` ${seen}`}</Th>}
            </dd>
          </div>
        )}
        <div>
          <dt>ใช้เวลา</dt>
          <dd>
            {`ราว ${minutesText(job.estimated_minutes)}`}
            {job.estimate_is_fallback && " ประเมินคร่าว ๆ"}
            {job.required_technicians > 1 && ` · ${job.required_technicians} คน`}
          </dd>
        </div>
      </dl>

      {/* Held at the thumb's edge of the screen, so it is there wherever the page has been scrolled to. */}
      <div className="tk-act">
        {inProgress ? (
          <Link className="btn pri" href={total > 0 ? `${steps}?step=${at}` : steps}>
            {total > 0 ? `ทำต่อขั้น ${at}${doing ? ` ${doing}` : ""}` : "ดูว่าคู่มือหน้าไหน"}
            <ArrowRight size={24} aria-hidden />
          </Link>
        ) : (
          <form action={startWork.bind(null, job.ref)}>
            <button type="submit" className="btn pri">
              {total > 0 ? "รับงานและเริ่มทำ" : "รับงาน"}
              <ArrowRight size={24} aria-hidden />
            </button>
          </form>
        )}
      </div>

      {job.reading && <ReadingBox reading={job.reading} forecast={job.eta ? null : job.eta_text} />}

      <nav className="sec rows" aria-label="ทางเลือกอื่น">
        <Row
          icon={total > 0 ? <ListOrdered size={24} aria-hidden /> : <BookOpen size={24} aria-hidden />}
          label={total > 0 ? "ดูทุกขั้น" : "ดูว่าคู่มือหน้าไหน"}
          sub={total > 0 ? `${total} ขั้น${inProgress && job.step_reached ? ` ทำแล้ว ${at - 1} ต่อไปขั้น ${at}` : ""}` : "ยังไม่มีขั้นตอนที่อนุมัติ"}
          href={total > 0 ? "/work?tab=steps" : steps}
        />
        <Row icon={<MessageSquare size={24} aria-hidden />} label="ข้อความในงานนี้" sub={(job.comments ?? []).length > 0 ? `${job.comments!.length} ข้อความ` : "ยังไม่มีใครเขียน"} href="/work?tab=talk" />
        <Row icon={<History size={24} aria-hidden />} label="เครื่องนี้เคยซ่อมอะไร" sub={again ? `อาการนี้เคยซ่อม ${plantDay(again.closed_at, round.timezone)} ${OUTCOME[again.outcome] ?? again.outcome}` : job.history?.[0] ? `ล่าสุด ${plantDay(job.history[0].closed_at, round.timezone)} ${OUTCOME[job.history[0].outcome] ?? job.history[0].outcome}` : "ยังไม่มีงานที่ปิดแล้ว"} href="/work?tab=history" />
        {inProgress && <Row icon={<ArrowRightLeft size={24} aria-hidden />} label="ส่งต่องาน" sub="ให้คนอื่นทำต่อ" href={`${base}/handover${total > 0 ? `?reached=${at}` : ""}`} />}
        {inProgress && <Row icon={<SquareCheck size={24} aria-hidden />} label="ปิดงาน" sub="ตอบผลและนาทีที่ต้องรอ" href={`${base}/close${total > 0 ? `?reached=${at - 1}` : ""}`} />}
        <DisagreeForm
          workOrder={job.ref}
          timezone={round.timezone}
          priorityReason={job.priority_reason === "" ? "ยังไม่ได้จัดลำดับ" : <Th>{job.priority_reason}</Th>}
        />
        <Row icon={<Megaphone size={24} aria-hidden />} label="แจ้งซ่อมเครื่องอื่น" sub="เครื่องที่เจอปัญหาระหว่างทาง" href="/report" />
        <Row icon={<Printer size={24} aria-hidden />} label="พิมพ์ใบงาน" sub="A4 หน้าเดียว ขาวดำได้" href={`${base}/print`} />
      </nav>

      {next.length > 0 && (
        <section className="sec" id="queue" aria-labelledby="queue-h">
          {/* Shown and not selectable: nothing in this list is a link (ADR-011). */}
          <h2 id="queue-h">{`ถัดไป ${next.length} งาน · ตามลำดับที่ระบบจัด`}</h2>
          {next.map((one) => (
            <div className="qrow" key={one.ref}>
              <span className="t">
                <b className="code">{one.machine_id}</b> <Th>{one.title ? one.title.replace(one.machine_id, "").trim() : one.reason}</Th>
              </span>
            </div>
          ))}
          <p className="muted" style={{ marginTop: 8 }}>
            ปิดงานนี้แล้วงานถัดไปจะขึ้นมาเอง
          </p>
        </section>
      )}

      <MyLocks locks={locksOn.filter((one) => one.work_order_ref !== job.ref)} timezone={round.timezone} />
      {job.approval && <Approved approval={job.approval} timezone={round.timezone} />}
      <p className="upd">{`${job.machine_model ? `${job.machine_model} · ` : ""}${job.ref} · อัปเดต ${new Intl.DateTimeFormat("th-TH", { timeZone: round.timezone, timeStyle: "medium" }).format(now)}`}</p>
    </PhoneFrame>
  );
}

/** Every point the steps isolate, once each: how many locks to carry, and where they go. */
function lockPoints(steps: Ticket["steps"]): IsolationPoint[] {
  const seen = new Map<string, IsolationPoint>();
  for (const step of steps) {
    if (step.kind === "isolation") for (const point of step.isolation_points ?? []) seen.set(point.point_id, point);
  }
  return [...seen.values()];
}

/**
 * What the approved steps say can hurt (ADR-135): the signs the engineer put on
 * them and the points to lock, gathered before the walk. Marks only: nothing
 * here is read out of the words of a step (REQ-H-02).
 */
function Dangers({ steps, points, locks, you }: { steps: Ticket["steps"]; points: IsolationPoint[]; locks: NonNullable<Ticket["locks"]>; you: string }) {
  const hazards = [...new Set(steps.flatMap((step) => step.hazards ?? []))];
  if (hazards.length === 0 && points.length === 0) return null;
  const danger = hazards.some((code) => DANGER.has(code));
  const mine = (point: string) => locks.find((lock) => lock.point_id === point && lock.owner === you);
  return (
    <section className="tk-card tk-danger" aria-labelledby="dan-h">
      {/* What to lock is in the band, so the shortest phone says it in the first look. */}
      {hazards.length > 0 && <SignalWord danger={danger} says={points.length === 0 ? undefined : `${points.length === 1 ? `ล็อก ${points[0]!.point_id}` : `ล็อก ${points.length} จุด`} ${points.every((one) => mine(one.point_id)) ? "ไว้จนจบงาน" : "ก่อน"}`} />}
      <div className="tk-doing">
        <div className="tk-signs">
          {points.length > 0 && <Sign code="M021" />}
          {hazards.map((code) => (
            <Sign key={code} code={code} />
          ))}
        </div>
      </div>
      <h2 id="dan-h" className={hazards.length > 0 && points.length > 0 ? "sr-only" : undefined}>{points.length > 0 ? `ล็อก ${points.length} จุดก่อนแตะเครื่อง` : "ระวังก่อนแตะเครื่อง"}</h2>
      {points.length > 0 && (
        <ul>
          {points.map((point) => (
            <li key={point.point_id}>
              <Lock size={20} aria-hidden />
              <span>
                <b className="code">{point.point_id}</b> <Th>{point.label.replace(point.point_id, "").trim()}</Th>
                {mine(point.point_id) && <b className="tk-on">{`กุญแจของคุณ ${mine(point.point_id)!.lock_no} ล็อกอยู่`}</b>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * No approved steps means no approved lock points either, and a page without a
 * danger card reads as a safe job. This says what is not known and what not to
 * do until somebody says; it never fills the gap (REQ-H-08).
 */
function NothingApproved({ engineer }: { engineer: string | null }) {
  return (
    <section className="tk-card tk-danger" aria-labelledby="dan-h">
      <SignalWord danger />
      <h2 id="dan-h">
        <Th>ยังไม่มีขั้นตอนและจุดล็อกที่อนุมัติ</Th>
      </h2>
      <p>
        <Th>{`รับงานไปดูจากนอกรั้วได้ แต่อย่าเปิดตู้หรือเข้าเซลล์ จนกว่า${engineer ? `วิศวกร (${engineer}) ` : "วิศวกร"}หรือหัวหน้ากะจะบอกจุดล็อก`}</Th>
      </p>
    </section>
  );
}

/** One part of the job on a page of its own, with the way back. */
function Part({ title, job, children }: { title: string; job: Ticket; children: ReactNode }) {
  return (
    <PhoneFrame
      top={
        <>
          <Link className="back" href="/work" aria-label="กลับไปหน้างาน">
            <ArrowLeft size={24} aria-hidden />
          </Link>
          <div className="tk-title">
            <h1>{title}</h1>
            <small>{[job.machine_id, job.station_name].filter(Boolean).join(" ")}</small>
          </div>
        </>
      }
    >
      {children}
    </PhoneFrame>
  );
}

/**
 * The reading behind the ticket, as its Finding recorded it (ADR-134). A box the
 * Finding did not carry is left out rather than filled with a figure.
 */
function ReadingBox({ reading, forecast }: { reading: Reading; forecast: string | null }) {
  const unit = reading.unit ? (UNIT[reading.unit] ?? reading.unit) : "";
  const rows: { label: string; value: number | string; unit: string }[] = [];
  // A switch has two positions and no unit: said in the words its chart uses.
  const onOff = reading.unit === "bool";
  if (reading.value !== null) rows.push(onOff ? { label: "ตอนนี้", value: reading.value === reading.threshold ? "ปกติ" : "แจ้งเตือน", unit: "" } : { label: "ตอนนี้", value: reading.value, unit });
  if (reading.threshold !== null && !onOff) rows.push({ label: "เกณฑ์", value: reading.threshold, unit });
  if (reading.slope_per_hour !== null) {
    rows.push({ label: reading.slope_per_hour >= 0 ? "เพิ่มขึ้น" : "ลดลง", value: Math.abs(reading.slope_per_hour), unit: `${unit}/ชม.` });
  }
  if (rows.length === 0 && !forecast) return null;
  return (
    <section className="sec" aria-labelledby="sig-h">
      <h2 id="sig-h">
        <span>
          <Th>{reading.metric_title ?? reading.metric_name}</Th>
        </span>
      </h2>
      {/* A row a value: three across was wider than the phone. */}
      <dl className="tk-card tk-reads">
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>
              <b>{typeof row.value === "number" ? figure(Math.abs(row.value) >= 1000 ? Math.round(row.value) : row.value) : row.value}</b> {row.unit}
            </dd>
          </div>
        ))}
      </dl>
      {forecast && (
        <p className="muted v-note">
          <Th>{forecast}</Th>
        </p>
      )}
    </section>
  );
}

/** The backend's reason without the "<symptom> ที่เครื่อง <machine> · " the heading already says. */
function withoutHeading(reason: string, symptom: string): string {
  const cut = reason.indexOf(" · ");
  return cut > 0 && reason.startsWith(symptom) ? reason.slice(cut + 3) : reason;
}

/** "2 ชม." / "45 นาที" for the give-or-take beside a forecast time. */
function withinText(minutes: number): string {
  return minutes >= 120 ? `${Math.round(minutes / 60)} ชม.` : `${minutes} นาที`;
}

/** What people wrote on this job, and the line to add one (ADR-153). */
function Talk({ job, timezone }: { job: Ticket; timezone: string }) {
  const said = job.comments ?? [];
  return (
    <section className="v-note" aria-label="ข้อความในงานนี้">
      {said.length > 0 ? (
        <ol className="v-comments">
          {said.map((one, index) => (
            <li key={index}>
              <b>{one.author_name}</b> <small>{`${plantTime(one.at, timezone)} น.`}</small>
              <p>
                <Th>{one.text}</Th>
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">ยังไม่มีใครเขียนอะไรในงานนี้</p>
      )}
      <CommentForm workOrder={job.ref} back="/work?tab=talk" />
    </section>
  );
}

/** The lock line a close writes is in the first person; read by somebody else, "mine" would be the wrong lock. */
const ofThem = (note: string) => note.replace("กุญแจของฉัน", "กุญแจของตัวเอง");

/** The machine's finished jobs, newest first (PLAN M5 tab ประวัติ; ADR-139 sheets). */
function HistoryList({ job, timezone }: { job: Ticket; timezone: string }) {
  const history = job.history ?? [];
  return (
      <section className="v-note" aria-label="ครั้งก่อนที่เครื่องนี้">
        {history.length > 0 ? (
          // Two lines a job; what the last person wrote opens in a sheet (Q13, ADR-139).
          <div className="rows">
            {history.map((past) => (
              <details className="sheet" key={past.ref}>
                <summary>
                  <History size={24} aria-hidden />
                  <span className="t">
                    <Th>{past.title.replace(job.machine_id, "").trim()}</Th>
                    <small>{`${OUTCOME[past.outcome] ?? past.outcome} · ${plantDay(past.closed_at, timezone)}`}</small>
                    <small>{`${minutesText(past.minutes)}${past.by.length > 0 ? ` · ${past.by.join(", ")}` : ""}`}</small>
                    {past.note && <small className="tk-note">{ofThem(past.note)}</small>}
                  </span>
                  <ChevronRight size={24} aria-hidden />
                </summary>
                <div className="panel">
                  <div className="grab">
                    <b>{`ครั้งก่อน · ${plantDay(past.closed_at, timezone)}`}</b>
                    <SheetClose />
                  </div>
                  <dl className="v-facts" style={{ padding: 0 }}>
                    <div>
                      <dt>ผล</dt>
                      <dd>{OUTCOME[past.outcome] ?? past.outcome}</dd>
                    </div>
                    <div>
                      <dt>ใช้เวลา</dt>
                      <dd>{minutesText(past.minutes)}</dd>
                    </div>
                    {past.by.length > 0 && (
                      <div>
                        <dt>ช่าง</dt>
                        <dd>{past.by.join(", ")}</dd>
                      </div>
                    )}
                    {past.page !== null && (
                      <div>
                        <dt>คู่มือ</dt>
                        <dd>{`หน้า ${past.page}`}</dd>
                      </div>
                    )}
                    <div>
                      <dt>ใบงาน</dt>
                      <dd className="code">{past.ref}</dd>
                    </div>
                  </dl>
                  {past.note && (
                    <p style={{ marginTop: 12 }}>
                      <q>
                        <Th>{ofThem(past.note)}</Th>
                      </q>
                    </p>
                  )}
                </div>
              </details>
            ))}
          </div>
        ) : (
          <p className="v-card">ยังไม่มีงานที่ปิดแล้วบนเครื่องนี้</p>
        )}
      </section>
  );
}

/**
 * Every step as a card, from the snapshot (principle 2): its page, where the
 * job has got to, and isolation steps in red. Doing a step happens on the
 * one-step screen, which keeps the lock flow (ADR-135); a card opens it.
 */
function StepList({ job, at, started }: { job: Ticket; at: number; started: boolean }) {
  const steps = `/work/${encodeURIComponent(job.ref)}/steps`;
  if (job.steps.length === 0) {
    return (
      <div className="callout is-bad v-note">
        <CircleAlert size={20} aria-hidden />
        <div>
          <b>ยังไม่มีขั้นตอนที่อนุมัติ</b> · ระบบจะไม่เดาขั้นตอนให้{" "}
          <Link href={steps}>ดูว่าคู่มือหน้าไหน</Link>
        </div>
      </div>
    );
  }
  return (
    <ol className="v3-stepcards" aria-label="ขั้นตอนทั้งหมด">
      {job.steps.map((step, index) => {
        const n = index + 1;
        const state = stepState(n, at, started);
        const kind = step.kind ?? "normal";
        const energy = kind === "isolation" || kind === "verify" || kind === "restore";
        const hazards = step.hazards ?? [];
        const signal = energy
          ? { word: ENERGY_WORD[kind]!, tone: "sig-danger" }
          : kind === "hazard" || hazards.length > 0
            ? {
                word: HAZARD_TITLE[hazards[0] ?? ""] ?? "ขั้นที่มีอันตราย",
                tone: hazards.some((code) => DANGER.has(code)) ? "sig-danger" : "sig-caution",
              }
            : null;
        return (
          <li key={n} className={`v3-stepcard ${state}${signal?.tone === "sig-danger" ? " danger" : ""}`}>
            <div className="v3-stepcard-h">
              <span className="v3-stepcard-n">
                {n}
                {state === "done" && <Check size={22} strokeWidth={2.5} aria-label="ทำแล้ว" />}
                {/* One place for the signs down the whole list, so the eye finds the dangerous steps by them. */}
                {[...(kind === "isolation" ? ["M021"] : []), ...hazards].map((code) => (
                  <Sign key={code} code={code} />
                ))}
              </span>
              <span className="v3-stepcard-t">
                {signal && <span className={`sig ${signal.tone}`}>{signal.word}</span>}
                <Th>{step.text_th ?? step.text}</Th>
              </span>
              <a className="v3-stepcard-p" href={`/work/${encodeURIComponent(job.ref)}/manual?doc=${encodeURIComponent(step.source_doc)}&page=${step.page}&step=${n}`}>
                {`หน้า ${step.page}`}
              </a>
            </div>
            {state === "current" && started && (
              <div className="v3-stepcard-s">
                <Link className="btn pri" href={`${steps}?step=${n}`}>
                  {`ทำขั้นที่ ${n}`}
                  <ArrowRight size={20} aria-hidden />
                </Link>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
