import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";

import { cars, what } from "@/app/board/parts";
import type { FloorLine, FloorStation, MachineMark, PersonOnShift } from "@/lib/control";
import { minutesText } from "@/lib/display";
import { clock, freeAt, lay } from "@/lib/v3/shift";
import { when } from "@/lib/v3/format";
import type { Proposal, Ticket } from "@/lib/work";

export type Place = { machine: MachineMark; station: FloorStation; line: FloorLine };
export type Waiting = { one: Proposal; job: Ticket };

const SAYS: Readonly<Record<MachineMark["state"], string>> = {
  normal: "ปกติ",
  predicted: "คาดว่าจะเกินเกณฑ์",
  over_threshold: "เกินเกณฑ์แล้ว",
  reported: "มีคนแจ้งซ่อม",
};

type Hands = { free: boolean; until: number; on: string | null };

/** Is this person free on the shift's own clock, and if not, until about when. */
function hands(person: PersonOnShift | undefined, now: number): Hands {
  const busy = lay(person?.stretches ?? [], 0, Infinity, now).filter((one) => one.state === "now" || one.state === "held");
  return { free: busy.length === 0, until: busy.at(-1)?.until ?? now, on: busy[0]?.machine_id ?? null };
}

/** The machine picked on the floor, and the one question it asks, if it asks one. */
export function Ask({
  place,
  job,
  proposal,
  why, aside,
  people,
  at,
  timezone,
  asking,
  here,
}: {
  place: Place;
  job: Ticket | null;
  proposal: Proposal | null;
  /** Why nobody has been offered this job, as the round said it. */
  why: string | null;
  /** The lead put it aside this shift, so it is theirs to bring back. */
  aside: boolean;
  people: PersonOnShift[];
  at: string;
  timezone: string;
  asking: boolean;
  here: (change: { aside?: boolean }) => string;
}) {
  const { machine, station, line } = place;
  const now = Date.parse(at);
  const title = job ? what(job) : (machine.title ?? machine.machine_id);
  const named = title === machine.machine_id;
  return (
    <section className="ctl-ask" aria-labelledby="ask-h">
      <p className={`ctl-kind ${machine.state}`}>
        <span aria-hidden="true" />
        {SAYS[machine.state]}
        {job?.safety_critical && " · อุปกรณ์ความปลอดภัย"}
      </p>
      <h2 id="ask-h">{title}</h2>
      <p className="ctl-where">
        {[station.name, line.name && `สาย${line.name}`].filter(Boolean).join(" · ")}
        {!named && (
          <>
            {" · "}
            <Link href={`/machines/${encodeURIComponent(machine.machine_id)}`}>{machine.machine_id}</Link>
          </>
        )}
      </p>
      {/* A forecast is said with its give-or-take wherever it is said (ADR-020). */}
      {job?.eta_text && <p className="label ctl-eta">{job.eta_text.replace(" น.", "\u00a0น.")}</p>}
      {proposal ? (
        <Decide one={proposal} job={job} machine={machine} station={station} people={people} now={now} timezone={timezone} asking={asking} here={here} />
      ) : (
        job && <Under job={job} machine={machine} why={why} aside={aside} people={people} now={now} timezone={timezone} />
      )}
      <p className="ctl-foot">
        {job ? (
          <Link className="ctl-more" href={`/board?wo=${encodeURIComponent(job.ref)}`}>
            {job.steps.length > 0 ? "ดูใบงานและขั้นตอน" : "ดูใบงาน"}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          <Link className="ctl-more" href={`/machines/${encodeURIComponent(machine.machine_id)}`}>
            ดูประวัติและเกณฑ์ของเครื่อง
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
        {proposal && !asking && <span className="label">{`ข้อเสนอนี้ใช้ได้ถึง ${clock(Date.parse(proposal.expires_at), timezone)}`}</span>}
      </p>
    </section>
  );
}

function Decide({ one, job, machine, station, people, now, timezone, asking, here }: { one: Proposal; job: Ticket | null; machine: MachineMark; station: FloorStation; people: PersonOnShift[]; now: number; timezone: string; asking: boolean; here: (change: { aside?: boolean }) => string }) {
  const lost = cars(one);
  const bare = job?.steps.length === 0;
  const names = one.assignee_names.join(" และ ");
  const find = (user: string) => hands(people.find((person) => person.user === user), now);
  const crew = one.assignees.map((user, index) => ({ name: one.assignee_names[index] ?? user, ...find(user) }));
  const busy = crew.filter((person) => !person.free);
  // Whoever is free first comes first: that is what this list is opened to find.
  const others = one.others.map((person) => ({ ...person, ...find(person.user) })).sort((a, b) => Number(b.free) - Number(a.free) || a.until - b.until);
  const spare = busy.length > 0 && one.assignees.length === 1 ? others.find((person) => person.free) : undefined;
  const rest = others.filter((person) => person !== spare);
  return (
    <>
      <div className="ctl-cost">
        {lost === null ? (
          <p className="label">ผังสายยังบอกไม่ได้ว่าจะเสียกี่คัน</p>
        ) : (
          <div className="ctl-lost">
            <p>
              <b>{lost}</b> คัน
            </p>
            <p className="label">
              ที่จะเสีย ถ้าเครื่องหยุดจนซ่อมเสร็จ
              <br />
              {[job ? whole(minutesText(job.estimated_minutes)) : null, station.bottleneck && station.buffer_units === 0 ? "คอขวด ไม่มีบัฟเฟอร์" : null].filter(Boolean).join(" · ")}
              {bare && (
                <>
                  <br />
                  <span className="ctl-nosteps">{NO_STEPS}</span>
                </>
              )}
            </p>
          </div>
        )}
        {bare && lost === null && <p className="ctl-nosteps">{NO_STEPS}</p>}
      </div>
      {asking ? (
        <form method="post" action="/overview/reject" className="ctl-aside">
          <input type="hidden" name="ref" value={one.ref} />
          <input type="hidden" name="back" value="/overview" />
          <label>
            เหตุผลที่พักงาน
            <textarea className="input" name="reason" rows={3} required placeholder="เช่น รออะไหล่ หรือรอหยุดสายช่วงพัก" />
          </label>
          <p className="label">ระบบจะไม่เสนองานนี้อีกในกะนี้ งานจะยังขึ้นที่หน้านี้ และเรียกกลับได้ทุกเมื่อ</p>
          <button type="submit" className="btn primary ctl-go">
            พักไว้จนจบกะ
          </button>
          <div className="ctl-else">
            <Link className="btn" href={here({ aside: false })}>
              กลับ
            </Link>
          </div>
        </form>
      ) : (
        <>
          <div className="ctl-who">
            <svg viewBox="-9 -11 18 21" width={26} height={30} aria-hidden="true">
              <circle cy={-5.5} r={4.3} />
              <path d="M-7.5 9a7.5 7.8 0 0 1 15 0z" />
            </svg>
            <p>
              <b>{names || "ยังไม่มีชื่อ"}</b>
              <span className="label">
                {[
                  // The round only offers people who hold the skill; said, because it is the first thing asked about a name.
                  job?.required_skill_name ?? null,
                  busy.length === 0
                    ? "ว่างอยู่ตอนนี้"
                    : busy.map((person) => `${crew.length > 1 ? `${person.name} ` : ""}อยู่ที่ ${person.on} ${freeAt(person.until, now, timezone)}`).join(" · "),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </p>
          </div>
          <form method="post" action="/overview/confirm">
            <input type="hidden" name="ref" value={one.ref} />
            <input type="hidden" name="back" value="/overview" />
            {/* Who and where, on the button itself: the last thing read before the press. */}
            <button type="submit" className="btn primary ctl-go">
              <Check size={18} aria-hidden="true" />
              {names ? `ส่ง ${names} ไป ${machine.machine_id}` : `ยืนยันงาน ${machine.machine_id}`}
            </button>
          </form>
          <div className="ctl-else">
            {spare && <Give ref_={one.ref} user={spare.user} label={`ให้ ${spare.name} ที่ว่าง`} />}
            {rest.length > 0 && (
              <details className="ctl-menu">
                <summary className="btn">{spare ? "คนอื่น" : "ให้คนอื่น"}</summary>
                <div className="ctl-menu-panel" role="group" aria-label="ให้คนอื่นทำ">
                  <p className="label">{`${job?.required_skill_name ?? "ช่าง"}ในกะนี้`}</p>
                  {rest.map((person) => (
                    <Give key={person.user} ref_={one.ref} user={person.user} label={`ให้ ${person.name}`} note={person.free ? "ว่าง" : `อยู่ที่ ${person.on} ${freeAt(person.until, now, timezone)}`} />
                  ))}
                </div>
              </details>
            )}
            <Link className="btn" href={here({ aside: true })}>
              พักงานไว้
            </Link>
          </div>
        </>
      )}
    </>
  );
}

const NO_STEPS = "ยังไม่มีขั้นตอนซ่อมที่อนุมัติ";

/** "1 ชม. 30 นาที" is one amount: it is not split over two lines. */
const whole = (text: string) => text.replaceAll(" ", "\u00a0");

/** Undo a send while nobody has started it: the same question comes back (ADR-160). */
export function TakeBack({ ref_ }: { ref_: string }) {
  return (
    <form method="post" action="/overview/take-back">
      <input type="hidden" name="ref" value={ref_} />
      <button type="submit" className="btn">
        เรียกงานกลับ
      </button>
    </form>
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

/** A job that asks the lead nothing now: who has it and how far, or why nobody does. */
function Under({ job, machine, why, aside, people, now, timezone }: { job: Ticket; machine: MachineMark; why: string | null; aside: boolean; people: PersonOnShift[]; now: number; timezone: string }) {
  if (job.status === "in_progress") {
    const stretch = people.flatMap((person) => person.stretches).find((one) => one.ref === job.ref && one.state === "now");
    const total = job.steps.length;
    const number = Math.min(Math.max(job.step_reached ?? 1, 1), Math.max(total, 1));
    const step = job.steps[number - 1];
    const locks = job.locks ?? [];
    const until = stretch?.started_at ? Date.parse(stretch.started_at) + job.estimated_minutes * 60_000 : null;
    return (
      <div className="ctl-under">
        <p>
          <b>{machine.at_it.join(" และ ") || "กำลังซ่อม"}</b>
          <span className="label">
            {[
              stretch?.started_at ? `เริ่ม ${clock(Date.parse(stretch.started_at), timezone)}` : "กำลังซ่อม",
              until === null ? null : until <= now ? `เกินเวลาประเมิน ${minutesText(Math.max(1, Math.round((now - until) / 60_000)))}` : `น่าจะเสร็จราว ${clock(until, timezone)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </p>
        {step && (
          <div>
            <div className="ctl-steps" aria-hidden="true">
              {job.steps.map((_, index) => (
                <i key={index} className={index + 1 < number ? "done" : index + 1 === number ? "on" : undefined} />
              ))}
            </div>
            <p className="ctl-step">
              <span className="label">{`ขั้น ${number} จาก ${total}`}</span>
              {step.text_th ?? step.text}
            </p>
          </div>
        )}
        {locks.length > 0 && <p className="label">{`ล็อกอยู่ที่ ${locks.map((lock) => lock.point_id).join(", ")} ตั้งแต่ ${when(locks[0]!.applied_at, timezone, new Date(now))}`}</p>}
      </div>
    );
  }
  return (
    <div className="ctl-under">
      <p>
        <b>{job.status === "assigned" ? `ส่งให้ ${machine.sent_to.join(" และ ")} แล้ว` : "ยังไม่ได้ส่งให้ใคร"}</b>
        <span className="label">{job.status === "assigned" ? "รอช่างเริ่มงาน" : (why ?? "ระบบจะเสนอช่างให้ในรอบถัดไป")}</span>
      </p>
      {job.status === "assigned" && <TakeBack ref_={job.ref} />}
      {aside && (
        <form method="post" action="/overview/bring-back">
          <input type="hidden" name="ref" value={job.ref} />
          <input type="hidden" name="back" value="/overview" />
          <button type="submit" className="btn ctl-go">
            เรียกกลับมาให้ระบบเสนอช่าง
          </button>
        </form>
      )}
    </div>
  );
}

/** The other questions, most important first: what, where, and what each would cost. */
export function Queue({ waiting, selected, href }: { waiting: Waiting[]; selected: string | null; href: (ref: string) => string }) {
  return (
    <ol className="ctl-queue">
      {waiting.map(({ one, job }) => {
        const lost = cars(one);
        return (
          <li key={one.ref}>
            <Link href={href(one.ref)} aria-current={one.ref === selected ? "true" : undefined}>
              <span className={`ctl-dot ${job.finding_kind === "predicted" ? "predicted" : job.finding_kind === "detected" ? "over_threshold" : "reported"}`} aria-hidden="true" />
              <span className="ctl-queue-t">
                {what(job)}
                <span className="label">{[job.machine_id, job.station_name].filter(Boolean).join(" · ")}</span>
              </span>
              {lost !== null && (
                <span className="ctl-queue-n">
                  <b>{lost}</b>
                  <span className="label">คัน</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Open work nobody has been offered, with the round's reason: silence here would
 * read as "all clear". Several stand side by side by number, so they do not push
 * the questions off the card; the panel of each says its reason in full.
 */
export function Unsent({ rows, href }: { rows: { place: Place; why: string }[]; href: (machine: string) => string }) {
  return (
    <ul className={rows.length > 1 ? "ctl-unsent many" : "ctl-unsent"}>
      {rows.map(({ place, why }) => (
        <li key={place.machine.order_ref}>
          <Link href={href(place.machine.machine_id)} title={why}>
            {place.machine.state !== "normal" && <span className={`ctl-dot ${place.machine.state}`} aria-hidden="true" />}
            <b>{place.machine.machine_id}</b>
            <span className={rows.length > 1 ? "sr-only" : "label"}>{why}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
