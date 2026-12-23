import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";

import { cars, what } from "@/app/board/parts";
import type { MachineMark, FloorLine, FloorStation, PersonOnShift } from "@/lib/control";
import { minutesText } from "@/lib/display";
import { clock, freeAt, lay } from "@/lib/v3/shift";
import { when } from "@/lib/v3/format";
import type { Proposal, Ticket } from "@/lib/work";

export type Place = { machine: MachineMark; station: FloorStation; line: FloorLine };
export type Waiting = { one: Proposal; job: Ticket };

const SAYS: Readonly<Record<MachineMark["state"], string>> = {
  normal: "ปกติ ไม่มีสัญญาณผิดปกติ",
  predicted: "คาดว่าจะเกินเกณฑ์",
  over_threshold: "เกินเกณฑ์แล้ว",
  reported: "มีคนแจ้งซ่อม",
};

/** Is this person free on the shift's own clock, and if not, until about when. */
function hands(person: PersonOnShift | undefined, now: number): { free: boolean; until: number | null; on: string | null } {
  const bars = lay(person?.stretches ?? [], 0, Infinity, now);
  const busy = bars.filter((one) => one.state === "now" || one.state === "held");
  const last = busy.at(-1);
  return { free: busy.length === 0, until: last?.until ?? null, on: busy[0]?.machine_id ?? null };
}

/** The machine picked on the floor, and the one question it asks, if it asks one. */
export function Ask({
  place,
  job,
  proposal,
  people,
  at,
  timezone,
  asking,
  here,
}: {
  place: Place;
  job: Ticket | null;
  proposal: Proposal | null;
  people: PersonOnShift[];
  at: string;
  timezone: string;
  asking: boolean;
  here: (change: { aside?: boolean }) => string;
}) {
  const { machine, station, line } = place;
  const now = Date.parse(at);
  const title = job ? what(job) : (machine.title ?? SAYS[machine.state]);
  return (
    <section className="ctl-ask" aria-labelledby="ask-h">
      <p className={`ctl-kind ${machine.state}`}>
        <span aria-hidden="true" />
        {job?.safety_critical ? "เกินเกณฑ์ และเป็นอุปกรณ์ความปลอดภัย" : machine.state === "normal" ? "ปกติ" : SAYS[machine.state]}
      </p>
      <h2 id="ask-h">{machine.state === "normal" && !job ? machine.machine_id : title}</h2>
      <p className="ctl-where">
        {[station.name, line.name && `สาย${line.name}`].filter(Boolean).join(" · ")}
        {(job || machine.state !== "normal") && (
          <>
            {" · "}
            <Link href={`/machines/${encodeURIComponent(machine.machine_id)}`}>{machine.machine_id}</Link>
          </>
        )}
      </p>
      {/* A forecast is said with its give-or-take wherever it is said (ADR-020). */}
      {job?.eta_text && <p className="label">{job.eta_text}</p>}
      {proposal ? (
        <Decide one={proposal} job={job} station={station} people={people} now={now} timezone={timezone} asking={asking} here={here} />
      ) : (
        job && <Under job={job} machine={machine} people={people} now={now} timezone={timezone} />
      )}
      {!job && (
        <Link className="ctl-more" href={`/machines/${encodeURIComponent(machine.machine_id)}`}>
          ดูประวัติและเกณฑ์ของเครื่อง
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function Decide({ one, job, station, people, now, timezone, asking, here }: { one: Proposal; job: Ticket | null; station: FloorStation; people: PersonOnShift[]; now: number; timezone: string; asking: boolean; here: (change: { aside?: boolean }) => string }) {
  const lost = cars(one);
  const first = one.assignee_names[0] ?? null;
  const chosen = hands(people.find((person) => person.user === one.assignees[0]), now);
  const others = one.others.map((person) => ({ ...person, ...hands(people.find((two) => two.user === person.user), now) }));
  const spare = chosen.free ? undefined : others.find((person) => person.free);
  const rest = others.filter((person) => person !== spare);
  const forecast = job?.finding_kind === "predicted";
  return (
    <>
      <div className="ctl-cost">
        {lost === null ? (
          <p className="label">ผังสายยังบอกไม่ได้ว่าจะเสียกี่คัน</p>
        ) : (
          <p>
            <b>{lost}</b> คัน
            <span className="label">{forecast ? "ที่จะเสีย ถ้าเครื่องหยุดตามที่คาด" : "ที่จะเสีย ถ้าเครื่องหยุดจนซ่อมเสร็จ"}</span>
          </p>
        )}
        {station.bottleneck && station.buffer_units === 0 && <p className="label">สถานีนี้เป็นคอขวดและไม่มีรถสำรองให้สถานีถัดไป</p>}
      </div>

      <div className="ctl-who">
        <svg viewBox="-9 -10 18 19" width={26} height={28} aria-hidden="true">
          <circle cy={-5} r={3.8} />
          <path d="M-6.5 7.5a6.5 6.5 0 0 1 13 0z" />
        </svg>
        <p>
          <b>{one.assignee_names.join(", ") || "ยังไม่มีชื่อ"}</b>
          <span className="label">
            {chosen.free ? "ว่างอยู่ตอนนี้" : `อยู่ที่ ${chosen.on} ${freeAt(chosen.until!, now, timezone)}`}
            {job && ` · ซ่อมราว ${minutesText(job.estimated_minutes)}`}
          </span>
        </p>
      </div>

      <form method="post" action="/overview/confirm">
        <input type="hidden" name="ref" value={one.ref} />
        <input type="hidden" name="back" value="/overview" />
        <button type="submit" className="btn primary ctl-go">
          <Check size={18} aria-hidden="true" />
          {first ? `ยืนยันให้ ${first}` : "ยืนยัน"}
        </button>
      </form>
      <div className="ctl-else">
        {spare && <Give ref_={one.ref} user={spare.user} label={`ให้ ${spare.name} ที่ว่าง`} />}
        {rest.length > 0 && (
          <details className="ctl-menu">
            <summary className="btn">{spare ? "คนอื่น" : "ให้คนอื่น"}</summary>
            <div className="ctl-menu-panel" role="group" aria-label="ให้คนอื่นทำ">
              {rest.map((person) => (
                <Give key={person.user} ref_={one.ref} user={person.user} label={`ให้ ${person.name}`} note={person.free ? "ว่าง" : freeAt(person.until!, now, timezone)} />
              ))}
            </div>
          </details>
        )}
        {!asking && (
          <Link className="btn" href={here({ aside: true })}>
            พักไว้
          </Link>
        )}
      </div>
      {asking && (
        <form method="post" action="/overview/reject" className="ctl-aside">
          <input type="hidden" name="ref" value={one.ref} />
          <input type="hidden" name="back" value="/overview" />
          <label>
            <span className="label">ทำไมยังไม่ควรทำตอนนี้</span>
            <textarea className="input" name="reason" rows={2} required placeholder="เช่น รอหยุดสายตอนพักเที่ยง" />
          </label>
          <div className="ctl-else">
            <button type="submit" className="btn">
              พักไว้จนจบกะ
            </button>
            <Link className="btn text" href={here({ aside: false })}>
              ยกเลิก
            </Link>
          </div>
        </form>
      )}
      <Link className="ctl-more" href={`/board?wo=${encodeURIComponent(one.ref)}`}>
        ดูใบงานและขั้นตอน
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </>
  );
}

function Give({ ref_, user, label, note }: { ref_: string; user: string; label: string; note?: string }) {
  return (
    <form method="post" action="/overview/confirm">
      <input type="hidden" name="ref" value={ref_} />
      <input type="hidden" name="assignee" value={user} />
      <input type="hidden" name="back" value="/overview" />
      <button type="submit" className="btn">
        {label}
        {note && <span className="label">{note}</span>}
      </button>
    </form>
  );
}

/** A job somebody already has: who, how far, until about when. Nothing here to press. */
function Under({ job, machine, people, now, timezone }: { job: Ticket; machine: MachineMark; people: PersonOnShift[]; now: number; timezone: string }) {
  const on = people.find((person) => person.stretches.some((one) => one.ref === job.ref && one.state === "now"));
  const busy = hands(on, now);
  const total = job.steps.length;
  const step = job.step_reached ?? 1;
  const locks = job.locks ?? [];
  return (
    <>
      {job.status === "in_progress" ? (
        <div className="ctl-under">
          <p>
            <b>{machine.at_it.join(", ") || on?.name}</b>
            <span className="label">{busy.until === null ? "กำลังซ่อม" : busy.until <= now ? "กำลังซ่อม เกินเวลาที่คาด" : `กำลังซ่อม น่าจะเสร็จราว ${clock(busy.until, timezone)}`}</span>
          </p>
          {total > 0 && (
            <div className="ctl-steps" role="img" aria-label={`ขั้น ${step} จาก ${total}`}>
              {job.steps.map((_, index) => (
                <i key={index} className={index + 1 < step ? "done" : index + 1 === step ? "on" : undefined} />
              ))}
              <span>{`ขั้น ${step}/${total}`}</span>
            </div>
          )}
          {locks.length > 0 && (
            <p className="label">{`ล็อกอยู่ที่ ${locks.map((lock) => lock.point_id).join(", ")} ตั้งแต่ ${when(locks[0]!.applied_at, timezone, new Date(now))}`}</p>
          )}
        </div>
      ) : (
        <p className="label">{job.status === "assigned" ? "ส่งให้ช่างแล้ว ยังไม่เริ่ม" : "ยังไม่ได้ส่งให้ใคร"}</p>
      )}
      <Link className="ctl-more" href={`/board?wo=${encodeURIComponent(job.ref)}`}>
        ดูใบงานและขั้นตอน
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </>
  );
}

/** The other questions, most important first: what, where, and what each would cost. */
export function Queue({ waiting, selected, href }: { waiting: Waiting[]; selected: string | null; href: (machine: string) => string }) {
  return (
    <ol className="ctl-queue">
      {waiting.map(({ one, job }) => {
        const lost = cars(one);
        return (
          <li key={one.ref}>
            <Link href={href(job.machine_id)} aria-current={job.machine_id === selected ? "true" : undefined}>
              <span className={`ctl-dot ${job.finding_kind === "predicted" ? "predicted" : job.finding_kind === "detected" ? "over_threshold" : "reported"}`} aria-hidden="true" />
              <span className="ctl-queue-t">
                {what(job)}
                <span className="label">{[job.machine_id, job.station_name].filter(Boolean).join(" · ")}</span>
              </span>
              {lost !== null && (
                <span className="ctl-queue-n">
                  <b>{lost}</b>
                  <span className="label">{job.finding_kind === "predicted" ? "ถ้าหยุด" : "คัน"}</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
