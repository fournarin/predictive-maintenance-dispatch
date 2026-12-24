import { ArrowRight, CircleAlert, CircleCheck, X } from "lucide-react";
import Link from "next/link";

import { KeepFresh } from "@/app/ui/keep-fresh";
import { NotYours, Shell } from "@/app/ui/shell";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { DeskShell } from "@/app/ui/v3/desk";
import { Signal } from "@/app/ui/v3/signal";
import { floor as readFloor, type PersonOnShift } from "@/lib/control";
import { machineDetail } from "@/lib/floor";
import { API_PARALLEL, mapLimit } from "@/lib/limit";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { minutesText } from "@/lib/display";
import { clock, lay } from "@/lib/v3/shift";
import { currentRound, proposals, ticketAt } from "@/lib/work";

import { cars } from "@/app/board/parts";
import { Ask, Queue, Sent, TakeBack, Unsent, type Place, type Waiting } from "./ask";
import { FloorHover } from "./floor-hover";
import { Badge, FloorPlan, LineNames, Person } from "./floor-plan";
import { Rest } from "./rest";
import { Shift } from "./shift";
import "./control.css";

const SHIFT: Readonly<Record<string, string>> = { morning: "กะเช้า", afternoon: "กะบ่าย", night: "กะดึก" };

/**
 * The control room (ADR-158): the floor from above, the shift under it, and on
 * the right the one thing to decide. Choosing a machine on the floor turns the
 * panel and the chart to it, so where, what, who and what it costs are one look.
 *
 * Every figure is one the API returned: the floor and the shift from
 * `/overview/floor`, the questions from `/dispatch/proposals`, the readings from
 * the machine's own page. Nothing here ranks or phrases anything (ADR-005).
 */
export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; wo?: string; do?: string; confirmed?: string; rejected?: string; brought?: string; back?: string; given?: string; to?: string; error?: string }>;
}) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/overview">
        <NotYours home={homeFor(account.role)} what="หน้านี้เป็นของหัวหน้ากะและวิศวกร" />
      </Shell>
    );
  }
  const params = await searchParams;
  const [floor, offered, round] = await Promise.all([readFloor(), proposals(), currentRound()]);
  const tz = floor.timezone;
  const now = Date.parse(floor.at);
  const jobs = await mapLimit(offered, API_PARALLEL, async (one) => ({ one, job: await ticketAt(one.ref) }));
  const waiting = jobs
    .filter((row): row is Waiting => row.job !== null)
    .sort((a, b) => a.one.rank - b.one.rank);

  const places = new Map<string, Place>(
    floor.lines.flatMap((line) => line.stations.flatMap((station) => station.machines.map((machine) => [machine.machine_id, { machine, station, line }] as const))),
  );
  // The question asked for, or the machine; else the first question; else the worst thing on the floor.
  const worst = [...places.values()].find((place) => place.machine.state === "over_threshold") ?? [...places.values()].find((place) => place.machine.state !== "normal");
  const asked =
    waiting.find((row) => row.one.ref === params.wo) ??
    (params.m ? waiting.find((row) => row.job.machine_id === params.m) : waiting.find((row) => places.has(row.job.machine_id))) ??
    null;
  const id = asked?.job.machine_id ?? (params.m && places.has(params.m) ? params.m : null) ?? worst?.machine.machine_id ?? null;
  const place = id ? (places.get(id) ?? null) : null;
  const [detail, job] = await Promise.all([
    id ? machineDetail(id).catch(() => null) : null,
    asked ? asked.job : place?.machine.order_ref ? ticketAt(place.machine.order_ref) : null,
  ]);

  // Open work nobody has been offered: held by the gate, put aside, or no hands for it.
  const reasons = new Map([...round.unassigned, ...round.set_aside.map((one) => ({ ...one, why: `คุณพักไว้ ${one.why}` })), ...round.held].map((one) => [one.ref, one.why]));
  const unsent = [...places.values()].flatMap((one) => {
    const why = one.machine.order_status === "queued" && one.machine.order_ref ? reasons.get(one.machine.order_ref) : undefined;
    return why ? [{ place: one, why }] : [];
  });
  // What has crossed its limit first: put aside is not put right.
  unsent.sort((a, b) => Number(b.place.machine.state === "over_threshold") - Number(a.place.machine.state === "over_threshold"));

  const sent = [...places.values()].filter((one) => one.machine.sent_to.length > 0 && one.machine.at_it.length === 0);

  // An offer nobody has answered has no time yet: the most important would go first.
  const turn = new Map(waiting.map((row, index) => [row.one.ref, index]));
  const busy = (person: PersonOnShift) => lay(person.stretches, 0, Infinity, now).filter((one) => one.state === "now" || one.state === "held");
  // Where nothing names the trade nobody is put forward, so no row holds a place for it either (ADR-162).
  const anybodys = new Set(waiting.filter((row) => !row.job.required_skill).map((row) => row.one.ref));
  const askedFor = new Map(waiting.filter((row) => row.job.required_skill && row !== asked).flatMap((row) => row.one.assignees.map((user) => [user, row.job.machine_id] as const)));
  const people = floor.people
    .map((person) => ({
      ...person,
      stretches: person.stretches.filter((one) => one.state !== "offered" || !anybodys.has(one.ref)).sort((a, b) => (a.state === "offered" && b.state === "offered" ? (turn.get(a.ref) ?? 0) - (turn.get(b.ref) ?? 0) : 0)),
    }))
    // By name, so nobody moves when a job is sent and each is found where they were.
    .sort((a, b) => a.name.localeCompare(b.name, "th"));
  const drawn = (state: PersonOnShift["stretches"][number]["state"]) => people.some((person) => person.stretches.some((one) => one.state === state));
  const free = people.filter((person) => busy(person).length === 0).length;

  const href = (machine: string) => `/overview?m=${encodeURIComponent(machine)}`;
  const open = (ref: string) => `/overview?wo=${encodeURIComponent(ref)}`;
  const here = asked ? open(asked.one.ref) : id ? href(id) : "/overview";
  const left = floor.shift_ends_at ? Math.max(0, Math.round((Date.parse(floor.shift_ends_at) - now) / 60_000)) : null;
  const lost = asked ? cars(asked.one) : null;
  const stopped = asked && lost && place ? { machine: asked.job.machine_id, cars: lost, state: place.machine.state } : null;

  // What the last press did, by machine and by name, with the way to it.
  const done = params.given ?? params.confirmed ?? params.rejected ?? params.brought ?? params.back ?? null;
  const about = done ? await ticketAt(done) : null;
  const to = people.filter((person) => person.stretches.some((one) => one.ref === done)).map((person) => person.name);
  const said =
    done === null
      ? null
      : params.rejected
        ? `พัก ${about?.machine_id ?? done} ไว้ก่อน`
        : params.back
          ? `เรียกงาน ${about?.machine_id ?? done} กลับแล้ว`
        : params.brought
          ? `เรียกงาน ${about?.machine_id ?? done} กลับแล้ว รอระบบเสนอช่าง`
        : `ส่ง ${about?.machine_id ?? done} ให้ ${params.to ?? (to.join(" และ ") || "ช่าง")} แล้ว${about?.steps.length === 0 ? " ต้องได้จุดล็อกก่อนเข้าเซลล์" : ""}`;

  return (
    <DeskShell
      account={account}
      current="/overview"
      waiting={waiting.length}
      status={
        <p className="ctl-clock">
          <b>
            <i>{`${floor.shift_id ? (SHIFT[floor.shift_id] ?? floor.shift_id) : "นอกเวลากะ"} `}</i>
            {clock(now, tz)}
          </b>
          {left !== null && <span>{`เหลือ ${minutesText(left)}`}</span>}
        </p>
      }
    >
      <OfflineWatch />
      <KeepFresh seconds={60} />
      <div className="ctl">
        <h1 className="sr-only">ภาพรวม</h1>
        {/* In the bar, so nothing on the page moves under the next press. */}
        {(said || params.error) && (
          <div className={params.error ? "ctl-said bad" : "ctl-said"} role={params.error ? "alert" : "status"}>
            {params.error ? <CircleAlert size={20} aria-hidden="true" /> : <CircleCheck size={20} aria-hidden="true" />}
            <p>
              {params.error ?? (about && places.has(about.machine_id) ? <Link href={href(about.machine_id)}>{said}</Link> : said)}
            </p>
            {about?.status === "assigned" && !params.error && <TakeBack ref_={about.ref} />}
            <Link className="v3-iconbtn" href={here} aria-label="ปิดข้อความ">
              <X size={18} aria-hidden="true" />
            </Link>
          </div>
        )}
        <div className="ctl-main">
          <section className="ctl-floor" aria-labelledby="floor-h">
            <header className="ctl-head">
              <h2 id="floor-h" className="sr-only">ผังสายการผลิต</h2>
              <ul className="ctl-legend" aria-label="ความหมายของสัญลักษณ์">
                <li><Mark state="over_threshold" />{`แจ้งเตือนแล้ว ${count(places, "over_threshold")}`}</li>
                <li><Mark state="predicted" />{`คาดว่าจะเกินเกณฑ์ ${count(places, "predicted")}`}</li>
                <li><Mark state="reported" />{`มีคนแจ้ง ${count(places, "reported")}`}</li>
                <li><span className="ctl-dot tight" aria-hidden="true" />คอขวด</li>
                <li>
                  <svg viewBox="-9 -11 18 21" width={14} height={16} aria-hidden="true">
                    <Person />
                  </svg>
                  ช่างอยู่ที่เครื่อง
                </li>
                {[...places.values()].some((one) => one.machine.sent_to.length > 0 && one.machine.at_it.length === 0) && (
                  <li>
                    <svg viewBox="-9 -11 18 21" width={14} height={16} aria-hidden="true">
                      <Person waiting />
                    </svg>
                    ส่งแล้ว ยังไม่เริ่ม
                  </li>
                )}
                {stopped && <li><span className={`ctl-key dry ${stopped.state}`} aria-hidden="true" />ขาดงานถ้าเครื่องหยุด</li>}
              </ul>
            </header>
            <FloorHover selected={id} machines={Object.fromEntries([...places].map(([key, one]) => [key, { machine: one.machine, station: one.station.name }]))}>
              <LineNames floor={floor} stopped={stopped} />
              <FloorPlan floor={floor} selected={id} stopped={stopped} href={href} />
            </FloorHover>
          </section>

          <section className="ctl-card" aria-labelledby="sig-h">
            {id && detail ? (
              <Signal
                key={id}
                title={
                  <h2 id="sig-h">
                    สัญญาณของ <Link href={`/machines/${encodeURIComponent(id)}`}>{id}</Link>
                  </h2>
                }
                trends={detail.trends ?? []}
                first={job?.reading?.metric_name ?? null}
                timezone={tz}
                now={floor.at}
              />
            ) : (
              <>
                <h2 id="sig-h">สัญญาณเครื่อง</h2>
                <p className="label">เลือกเครื่องบนผังเพื่อดูค่าที่วัดได้</p>
              </>
            )}
          </section>

          <section className="ctl-card" aria-labelledby="shift-h">
            <header className="ctl-head">
              <h2 id="shift-h">
                ช่างในกะ <span className="label">{`ว่าง ${free} จาก ${people.length}`}</span>
              </h2>
              <ul className="ctl-legend" aria-label="ความหมายของแถบ">
                <li><span className="ctl-key now" aria-hidden="true" />กำลังทำ</li>
                {drawn("held") && <li><span className="ctl-key sent" aria-hidden="true" />ส่งแล้ว</li>}
                {drawn("offered") && <li><span className="ctl-key offered" aria-hidden="true" />รอคุณกดส่ง</li>}
              </ul>
            </header>
            <Shift floor={{ ...floor, people }} href={href} />
          </section>
        </div>

        <aside className="ctl-side" aria-label="สิ่งที่ต้องตัดสินใจ">
          {place ? (
            <Ask
              place={place}
              job={job}
              proposal={asked?.one ?? null}
              why={job ? (reasons.get(job.ref) ?? null) : null}
              aside={job !== null && round.set_aside.some((one) => one.ref === job.ref)}
              people={people}
              at={floor.at}
              ends={floor.shift_ends_at}
              timezone={tz}
              asking={params.do === "aside"}
              asked={askedFor}
              here={({ aside }) => `${here}${aside ? "&do=aside" : ""}`}
            />
          ) : (
            <section className="ctl-ask">
              <h2>ทุกเครื่องปกติ</h2>
              <p className="label">{`ไม่มีเรื่องรอคุณตัดสินใจ ข้อมูลเมื่อ ${clock(now, tz)}`}</p>
            </section>
          )}
          <section className="ctl-next" aria-labelledby="next-h">
            <header>
              <h2 id="next-h">{waiting.length > 0 ? `รอคุณตัดสินใจ ${waiting.length} เรื่อง` : "ไม่มีเรื่องรอคุณยืนยัน"}</h2>
              <Link className="ctl-more" href="/board">
                <Rest all="ใบงานทั้งหมด" />
              </Link>
            </header>
            <Queue waiting={waiting} selected={asked?.one.ref ?? null} at={floor.at} ends={floor.shift_ends_at} timezone={tz} href={open} />
            {sent.length > 0 && <Sent places={sent} href={href} />}
            {unsent.length === 1 && <Unsent rows={unsent} href={href} />}
            {unsent.length > 1 && (
              <>
                <h3>{`${unsent.every((row) => row.why.startsWith("คุณพักไว้")) ? "พักไว้" : "ยังไม่มีช่าง"} ${unsent.length} งาน`}</h3>
                <Unsent rows={unsent} href={href} />
              </>
            )}
            {round.held.length > 0 && (
              <Link className="ctl-held" href="/board">
                <span>
                  {`ระบบกันไว้ก่อน ${round.held.length} งาน`}
                  <span className="label">{round.summary}</span>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </section>
        </aside>

      </div>
    </DeskShell>
  );
}

/** The mark as the floor draws it. */
function Mark({ state }: { state: Place["machine"]["state"] }) {
  return (
    <svg viewBox="-14 -14 28 28" width={18} height={18} aria-hidden="true">
      <Badge state={state} />
    </svg>
  );
}

function count(places: Map<string, Place>, state: Place["machine"]["state"]): number {
  return [...places.values()].filter((one) => one.machine.state === state).length;
}
