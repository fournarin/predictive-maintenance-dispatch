import { ArrowRight, OctagonAlert } from "lucide-react";
import Link from "next/link";

import { cars, what } from "@/app/board/parts";
import { PickGo } from "@/app/overview/pick-go";
import type { FloorLine, FloorStation, MachineMark, PersonOnShift } from "@/lib/control";
import { minutesText } from "@/lib/display";
import { clock, freeAt, lay, soon } from "@/lib/v3/shift";
import { when } from "@/lib/v3/format";
import type { Proposal, Ticket } from "@/lib/work";
import type { ReactNode } from "react";

export type Place = { machine: MachineMark; station: FloorStation; line: FloorLine };
/** The lead's two screens. A press on one comes back to it. */
export type Desk = "/overview" | "/board";
export type Waiting = { one: Proposal; job: Ticket };

const SAYS: Readonly<Record<MachineMark["state"], string>> = {
  normal: "ปกติ",
  predicted: "คาดว่าจะเกินเกณฑ์",
  over_threshold: "เกินเกณฑ์แล้ว",
  reported: "มีคนแจ้งซ่อม",
};

type Hands = { free: boolean; until: number; on: string | null; there: boolean; late: { step: number | null; steps: number } | null };

/** Is this person free on the shift's own clock, and if not, until about when. */
function hands(person: PersonOnShift | undefined, now: number): Hands {
  const busy = lay(person?.stretches ?? [], 0, Infinity, now).filter((one) => one.state === "now" || one.state === "held");
  return { free: busy.length === 0, until: busy.at(-1)?.until ?? now, on: busy[0]?.machine_id ?? null, there: busy[0]?.state === "now", late: busy[0]?.late ?? null };
}

/** Where a pair of hands is. Sent is not there yet, and on a cell with its door open that difference matters. */
function whereabouts(one: Hands, now: number, timezone: string): string {
  if (one.free) return "ว่างอยู่ตอนนี้";
  return `${one.there ? "อยู่ที่" : "รับงาน"} ${one.on}${one.there ? "" : " ไว้แล้ว"} ${free(one, now, timezone)}`;
}

/** When the hands are free; for a job past its estimate, how far it has got instead. */
const free = (one: Hands, now: number, timezone: string) => (one.until <= now && one.late?.step ? `เกินเวลา ขั้น ${one.late.step} จาก ${one.late.steps}` : freeAt(one.until, now, timezone));

/** The machine picked on the floor, and the one question it asks, if it asks one. */
export function Ask({
  place,
  job,
  proposal,
  why, aside,
  people,
  at,
  ends,
  timezone,
  asking,
  asked,
  desk,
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
  /** When this shift ends: work due after it is the next lead's to weigh as well. */
  ends: string | null;
  timezone: string;
  asking: boolean;
  desk: Desk;
  /** Who is already put forward for something else, and for which machine. */
  asked: ReadonlyMap<string, string>;
  here: (change: { aside?: boolean }) => string;
}) {
  const { machine, station, line } = place;
  const now = Date.parse(at);
  const title = job ? what(job) : (machine.title ?? machine.machine_id);
  const named = title === machine.machine_id;
  return (
    <section className="ctl-ask" aria-labelledby="ask-h">
      {/* On the board the job itself is beside this panel. */}
      {job && desk === "/overview" && (
        <Link className="ctl-more ctl-open" href={`/board?wo=${encodeURIComponent(job.ref)}`}>
          {job.steps.length > 0 ? "ใบงานและขั้นตอน" : "ใบงาน"}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}
      <p className={`ctl-kind ${machine.state}`}>
        <span aria-hidden="true" />
        {/* A door has no limit to cross: a switch that left its normal state has given a warning. */}
        {job?.reading?.unit === "bool" && machine.state === "over_threshold" ? "แจ้งเตือนแล้ว" : SAYS[machine.state]}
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
        <Decide one={proposal} job={job} machine={machine} station={station} people={people} now={now} ends={ends} timezone={timezone} asking={asking} asked={asked} desk={desk} here={here} />
      ) : (
        job && <Under desk={desk} job={job} machine={machine} why={why} aside={aside} people={people} now={now} timezone={timezone} />
      )}
      {!job && (
        <p>
          <Link className="ctl-more" href={`/machines/${encodeURIComponent(machine.machine_id)}`}>
            ดูประวัติและเกณฑ์ของเครื่อง
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </p>
      )}
    </section>
  );
}

function Decide({ one, job, machine, station, people, now, ends, timezone, asking, asked, desk, here }: { one: Proposal; job: Ticket | null; machine: MachineMark; station: FloorStation; people: PersonOnShift[]; now: number; ends: string | null; timezone: string; asking: boolean; asked: ReadonlyMap<string, string>; desk: Desk; here: (change: { aside?: boolean }) => string }) {
  const lost = cars(one);
  const bare = job?.steps.length === 0;
  const names = one.assignee_names.join(" และ ");
  const find = (user: string) => hands(people.find((person) => person.user === user), now);
  const crew = one.assignees.map((user, index) => ({ name: one.assignee_names[index] ?? user, ...find(user) }));
  const busy = crew.filter((person) => !person.free);
  const trades = (user: string) => people.find((person) => person.user === user)?.skills.join(" · ") ?? "";
  // Whoever is free first comes first: that is what this list is opened to find. Nobody knows when a late one is.
  const unknown = (person: Hands) => !person.free && person.until <= now;
  const soonFirst = (a: Hands, b: Hands) => Number(b.free) - Number(a.free) || Number(unknown(a)) - Number(unknown(b)) || a.until - b.until;
  // Nothing names a trade for this job, so nobody is put forward as right for it (ADR-162).
  const pick = picks(one, job);
  const neighbour = sameCell(machine, station);
  const warned = (
    <>
      {bare && <Bare engineer={job?.engineer ?? null} />}
      {neighbour && (
        <Warn>
          {neighbour.who ? (
            <>
              <span className="ctl-whole">{`${neighbour.who} รับ ${neighbour.machine} ในเซลล์นี้อยู่`}</span> <span className="ctl-whole">ตกลงเรื่องล็อกกันก่อน</span>
            </>
          ) : (
            <>
              <span className="ctl-whole">{`${neighbour.machine} ในเซลล์เดียวกันแจ้งเตือนอยู่`}</span> <span className="ctl-whole">จัดการเครื่องนั้นก่อนให้ใครเข้าเซลล์</span>
            </>
          )}
        </Warn>
      )}
    </>
  );
  const others = one.others
    .map((person) => ({ ...person, ...find(person.user) }))
    .sort(soonFirst);
  // Somebody free now, or, where the one proposed is on a job with no known end, whoever's end is known.
  const stuck = crew.some(unknown);
  const spare = busy.length > 0 && one.assignees.length === 1 ? others.find((person) => person.free || (stuck && !unknown(person))) : undefined;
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
              ผลิตไม่ได้ ถ้าหยุดจนซ่อมเสร็จ
              <br />
              {job && <span className="ctl-whole">{minutesText(job.estimated_minutes)}</span>}
              {job?.estimate_is_fallback && <span className="ctl-whole"> ประเมินคร่าว ๆ</span>}
              {/* Nothing tells this system whether the robot is running (ADR-158), so an "if" is all it can say. */}
              {machine.state !== "predicted" && <span className="ctl-line">ระบบไม่รู้ว่าหยุดแล้วหรือยัง</span>}
            </p>
          </div>
        )}
      </div>
      {asking ? (
        <form method="post" action="/overview/reject" className="ctl-aside">
          <input type="hidden" name="ref" value={one.ref} />
          <input type="hidden" name="back" value={desk} />
          {job?.safety_critical && (
            <Warn>
              <span className="ctl-whole">อุปกรณ์ความปลอดภัยยังมีปัญหาอยู่</span> <span className="ctl-whole">แจ้งคนหน้าเครื่องก่อนพักงานนี้</span>
            </Warn>
          )}
          {/* One press for the reasons a lead gives most nights; the box is for the rest. */}
          <fieldset className="ctl-why">
            <legend>ทำไมยังไม่ส่ง</legend>
            {whyNot({ bare, busy: busy.length > 0, late: job !== null && afterShift(job, ends) }).map((one) => (
              <label key={one}>
                <input type="radio" name="because" value={one} />
                {one}
              </label>
            ))}
          </fieldset>
          <label>
            <span className="sr-only">เหตุผลอื่น</span>
            <textarea className="input" name="reason" rows={2} placeholder="หรือพิมพ์เหตุผลเอง" />
          </label>
          <p className="label">{`พักไว้จนจบกะ${ends ? ` ${clock(Date.parse(ends), timezone)}` : ""} ระบบไม่เตือนก่อนนั้น งานยังอยู่ที่หน้านี้ เรียกกลับได้`}</p>
          <button type="submit" className="btn primary ctl-go">
            พักไว้ก่อน
          </button>
          <div className="ctl-else">
            <Link className="btn" href={here({ aside: false })}>
              กลับ
            </Link>
          </div>
        </form>
      ) : (
        <>
          {pick ? (
            <Pick one={one} desk={desk} machine={machine.machine_id} warned={warned} asked={asked} aside={here({ aside: true })} rows={[...one.assignees.map((user, index) => ({ user, name: one.assignee_names[index] ?? user, ...find(user) })), ...others].sort(soonFirst)} trades={trades} now={now} timezone={timezone} />
          ) : (
          <>
          <div className="ctl-who">
            <svg viewBox="-9 -11 18 21" width={26} height={30} aria-hidden="true">
              <circle cy={-5.5} r={4.3} />
              <path d="M-7.5 9a7.5 7.8 0 0 1 15 0z" />
            </svg>
            <p>
              <span className="ctl-named">
                <b>{names || "ยังไม่มีชื่อ"}</b>
                <span className="label">{busy.length === 0 ? "ว่างอยู่ตอนนี้" : busy.map((person) => `${crew.length > 1 ? `${person.name} ` : ""}${whereabouts(person, now, timezone)}`).join(" · ")}</span>
              </span>
              {/* The round only offers people who hold the skill. With none on the job, the person's own trades stand here. */}
              <span className="label">{job?.required_skill_name ?? one.assignees.map(trades).filter(Boolean).join(" และ ")}</span>
            </p>
          </div>
          {warned}
          {/* The key makes a new button of every question: it takes no press for its first moment, so a
              double press on one job does not send the next. */}
          <form key={one.ref} method="post" action="/overview/confirm">
            <input type="hidden" name="ref" value={one.ref} />
            <input type="hidden" name="back" value={desk} />
            {/* Who and where, on the button itself: the last thing read before the press. */}
            <button type="submit" className="btn primary ctl-go">
              {/* Hands already on a job are not called off it: this one waits its turn behind. */}
              {!names ? `ส่งงาน ${machine.machine_id}` : busy.length > 0 ? `ให้ ${names} ทำ ${machine.machine_id} ต่อ` : `ส่ง ${names} ไป ${machine.machine_id}`}
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>
          </>
          )}
          {!pick && (
          <div className="ctl-else">
            {spare && <Give desk={desk} ref_={one.ref} user={spare.user} label={`ให้ ${spare.name} ${spare.free ? "ที่ว่าง" : "แทน"}`} />}
            {rest.length > 0 && (
              <details className="ctl-menu">
                <summary className="btn">{spare ? "คนอื่น" : "ให้คนอื่น"}</summary>
                <div className="ctl-menu-panel" role="group" aria-label="ให้คนอื่นทำ">
                  <p className="label">{`${job?.required_skill_name ?? "ช่าง"}ในกะนี้`}</p>
                  {rest.map((person) => (
                    <Give key={person.user} desk={desk} ref_={one.ref} user={person.user} label={`ให้ ${person.name}`} note={person.free ? "ว่าง ไปได้เลย" : `ต่อจาก ${person.on} ${free(person, now, timezone)}`} trades={job?.required_skill_name ? undefined : trades(person.user)} />
                  ))}
                </div>
              </details>
            )}
            <Link className="btn" href={here({ aside: true })}>
              พักไว้ก่อน
            </Link>
          </div>
          )}
        </>
      )}
    </>
  );
}

/** The reasons that can be true of this job, the likeliest first. */
function whyNot({ bare, busy, late }: { bare: boolean; busy: boolean; late: boolean }): string[] {
  return [bare && "รอวิศวกรบอกจุดล็อก", late && "ให้กะหน้าทำ", "รออะไหล่", "รอหยุดสายช่วงพัก", busy && "รอช่างว่าง"].filter((one): one is string => typeof one === "string");
}

/** The earliest a forecast could arrive: the near end of its give-or-take (ADR-020). */
const soonest = (job: Ticket) => (job.eta ? Date.parse(job.eta) - (job.eta_confidence_minutes ?? 0) * 60_000 : null);
const afterShift = (job: Ticket, ends: string | null) => ends !== null && job.finding_kind === "predicted" && (soonest(job) ?? 0) > Date.parse(ends);

const picks = (one: Proposal, job: Ticket | null) => job !== null && !job.required_skill && one.assignees.length === 1;

/** Somebody else sent to the same station, or an alarm standing in it: whoever goes in shares that cell. */
function sameCell(machine: MachineMark, station: FloorStation): { machine: string; who: string } | null {
  const others = station.machines.filter((one) => one.machine_id !== machine.machine_id);
  const other = others.find((one) => one.at_it.length + one.sent_to.length > 0) ?? others.find((one) => one.state === "over_threshold");
  if (!other) return null;
  return { machine: other.machine_id, who: [...new Set([...other.at_it, ...other.sent_to])].join(" และ ") };
}

/** Read before the press, and still there after it: nobody has said how to make this machine safe. */
function Bare({ engineer }: { engineer: string | null }) {
  return (
    <Warn>
      <span className="ctl-whole">ยังไม่มีขั้นตอนและจุดล็อกที่อนุมัติ</span> <span className="ctl-whole">ไปรอหน้าเครื่องได้ ห้ามเข้าเซลล์</span> <span className="ctl-whole">{`จนกว่าวิศวกร${engineer ? ` (${engineer})` : ""} บอกจุดล็อก`}</span>
    </Warn>
  );
}

function Warn({ children }: { children: ReactNode }) {
  return (
    <p className="ctl-bare">
      <OctagonAlert size={20} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * A job nothing names a trade for (ADR-162). A name on the button would read as
 * "this is the right person", which the system does not know, so the shift is
 * laid out with what each can do and when, and the lead says who.
 */
function Pick({ one, desk, machine, warned, asked, aside, rows, trades, now, timezone }: { one: Proposal; desk: Desk; machine: string; warned: ReactNode; asked: ReadonlyMap<string, string>; aside: string; rows: (Hands & { user: string; name: string })[]; trades: (user: string) => string; now: number; timezone: string }) {
  return (
    <form key={one.ref} method="post" action="/overview/confirm" className="ctl-pick">
      <input type="hidden" name="ref" value={one.ref} />
      <input type="hidden" name="back" value={desk} />
      <input type="hidden" name="proposed" value={one.assignees[0]} />
      <fieldset>
        <legend>ระบบไม่รู้ว่าต้องใช้ช่างสาขาไหน เลือกเอง</legend>
        {rows.map((person) => (
          <label key={person.user}>
            <input type="radio" name="assignee" value={person.user} required />
            <b>{person.name}</b>
            <span className="label">{person.free ? "ว่าง" : person.until <= now ? "เกินเวลา" : clock(soon(person.until), timezone)}</span>
            <span className="label ctl-trades">
              {/* Shortest first, each kept whole: three trades fit two lines. */}
              {trades(person.user)
                .replaceAll("ช่าง", "")
                .split(" · ")
                .sort((a, b) => a.length - b.length)
                .map((trade, index, all) => (
                  <span key={trade} className="ctl-whole">{`${trade}${index < all.length - 1 ? " ·" : ""}`}</span>
                ))}
            </span>
          </label>
        ))}
      </fieldset>
      {warned}
      <PickGo machine={machine} names={Object.fromEntries(rows.map((person) => [person.user, person.name]))} asked={Object.fromEntries(asked)}>
        <Link className="btn" href={aside}>
          พักไว้ก่อน
        </Link>
      </PickGo>
    </form>
  );
}

/** Undo a send while nobody has started it: the same question comes back (ADR-160). */
export function TakeBack({ ref_, desk }: { ref_: string; desk: Desk }) {
  return (
    <form method="post" action="/overview/take-back">
      <input type="hidden" name="ref" value={ref_} />
      <input type="hidden" name="back" value={desk} />
      <button type="submit" className="btn">
        เรียกงานกลับ
      </button>
    </form>
  );
}

function Give({ ref_, desk, user, label, note, trades }: { ref_: string; desk: Desk; user: string; label: string; note?: string; trades?: string }) {
  return (
    <form method="post" action="/overview/confirm">
      <input type="hidden" name="ref" value={ref_} />
      <input type="hidden" name="assignee" value={user} />
      <input type="hidden" name="back" value={desk} />
      <button type="submit" className="btn">
        <span>{label}</span>
        {note && <span className="label">{note}</span>}
        {trades && <span className="label ctl-trades">{trades}</span>}
      </button>
    </form>
  );
}

/** A job that asks the lead nothing now: who has it and how far, or why nobody does. */
function Under({ desk, job, machine, why, aside, people, now, timezone }: { desk: Desk; job: Ticket; machine: MachineMark; why: string | null; aside: boolean; people: PersonOnShift[]; now: number; timezone: string }) {
  if (job.status === "in_progress") {
    const stretch = people.flatMap((person) => person.stretches).find((one) => one.ref === job.ref && one.state === "now");
    const total = job.steps.length;
    const number = Math.min(Math.max(job.step_reached ?? 1, 1), Math.max(total, 1));
    const step = job.steps[number - 1];
    const locks = job.locks ?? [];
    const due = stretch?.started_at ? Date.parse(stretch.started_at) + job.estimated_minutes * 60_000 : null;
    // What is left as the round counts it, by the steps as well as by the clock (ADR-159).
    const until = due === null || due <= now || !stretch?.left_minutes ? due : now + stretch.left_minutes * 60_000;
    return (
      <div className="ctl-under">
        <p>
          <b>{machine.at_it.join(" และ ") || "กำลังซ่อม"}</b>
          <span className="label">
            {[
              stretch?.started_at ? `เริ่ม ${clock(Date.parse(stretch.started_at), timezone)}` : "กำลังซ่อม",
              stretch?.started_at ? `ผ่านไป ${minutesText(Math.max(1, Math.round((now - Date.parse(stretch.started_at)) / 60_000)))}` : null,
              until !== null && until > now ? `น่าจะเสร็จราว ${clock(soon(until), timezone)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {/* Past the estimate: how far it is over says less than how far it has got, which is right under this. */}
          {until !== null && until <= now && <b className="ctl-over">{`เกินเวลาประเมินมา ${minutesText(Math.max(1, Math.floor((now - until) / 60_000)))} ยังบอกเวลาเสร็จไม่ได้`}</b>}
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
      {job.steps.length === 0 && <Bare engineer={job.engineer ?? null} />}
      {job.status === "assigned" && <TakeBack ref_={job.ref} desk={desk} />}
      {aside && (
        <form method="post" action="/overview/bring-back">
          <input type="hidden" name="ref" value={job.ref} />
          <input type="hidden" name="back" value={desk} />
          <button type="submit" className="btn ctl-go">
            เรียกกลับมาให้ระบบเสนอช่าง
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * What a job can wait for, which the cars alone do not say: how long a crossing or
 * a report has been known, and the earliest a forecast could arrive (the near
 * end of its give-or-take, ADR-020).
 */
export function howLong(job: Ticket, now: number, ends: string | null, timezone: string): string | null {
  if (job.finding_kind === "predicted") {
    const at = soonest(job);
    if (at === null) return null;
    return at <= now ? "อาจถึงเกณฑ์ได้ทุกเมื่อ" : `เร็วสุดราว ${when(new Date(at).toISOString(), timezone, new Date(now))}${afterShift(job, ends) ? " หลังหมดกะ" : ""}`;
  }
  if (!job.opened_at) return null;
  // Counted from the reading that crossed, which is where the chart draws it from.
  const since = (job.finding_kind === "detected" && job.reading?.measured_at) || job.opened_at;
  const minutes = Math.max(1, Math.floor((now - Date.parse(since)) / 60_000));
  return `${job.finding_kind === "detected" ? "เตือนมา" : "แจ้งมา"} ${minutesText(minutes)}`;
}

/** The other questions, most important first: what, where, and what each would cost. */
export function Queue({ waiting, selected, at, ends, timezone, href }: { waiting: Waiting[]; selected: string | null; at: string; ends: string | null; timezone: string; href: (ref: string) => string }) {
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
                <span className="label">{[job.machine_id, howLong(job, Date.parse(at), ends, timezone) ?? job.station_name].filter(Boolean).join(" · ")}</span>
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

/** Sent and not started: still wrong on the floor, so it stays in sight until somebody is at it. */
export function Sent({ places, href }: { places: Place[]; href: (machine: string) => string }) {
  return (
    <p className="ctl-sent">
      <span className="label">ส่งแล้ว ยังไม่เริ่ม</span>
      {places.map(({ machine }) => (
        <Link key={machine.machine_id} href={href(machine.machine_id)}>
          <b>{machine.machine_id}</b> {machine.sent_to.join(" และ ")}
        </Link>
      ))}
    </p>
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
