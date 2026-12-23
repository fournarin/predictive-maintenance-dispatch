import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";

import { KeepFresh } from "@/app/ui/keep-fresh";
import { NotYours, Shell } from "@/app/ui/shell";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { DeskShell } from "@/app/ui/v3/desk";
import { Signal } from "@/app/ui/v3/signal";
import { bannerFor } from "@/lib/banners";
import { floor as readFloor } from "@/lib/control";
import { machineDetail } from "@/lib/floor";
import { API_PARALLEL, mapLimit } from "@/lib/limit";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { clock } from "@/lib/v3/shift";
import { currentRound, proposals, ticketAt } from "@/lib/work";

import { Ask, Queue, type Place, type Waiting } from "./ask";
import { FloorHover } from "./floor-hover";
import { FloorPlan } from "./floor-plan";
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
  searchParams: Promise<{ m?: string; do?: string; confirmed?: string; rejected?: string; given?: string; to?: string; error?: string }>;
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
  const jobs = await mapLimit(offered, API_PARALLEL, async (one) => ({ one, job: await ticketAt(one.ref) }));
  const waiting = jobs
    .filter((row): row is Waiting => row.job !== null)
    .sort((a, b) => a.one.rank - b.one.rank);

  const places = new Map<string, Place>(
    floor.lines.flatMap((line) => line.stations.flatMap((station) => station.machines.map((machine) => [machine.machine_id, { machine, station, line }] as const))),
  );
  // The one asked for; else the first question; else the worst thing on the floor.
  const worst = [...places.values()].find((place) => place.machine.state === "over_threshold") ?? [...places.values()].find((place) => place.machine.state !== "normal");
  const id = (params.m && places.has(params.m) ? params.m : null) ?? waiting.find((row) => places.has(row.job.machine_id))?.job.machine_id ?? worst?.machine.machine_id ?? null;
  const place = id ? places.get(id)! : null;
  const asked = waiting.find((row) => row.job.machine_id === id) ?? null;
  const [detail, job] = await Promise.all([
    id ? machineDetail(id).catch(() => null) : null,
    asked ? asked.job : place?.machine.order_ref ? ticketAt(place.machine.order_ref) : null,
  ]);

  // An offer nobody has answered has no time yet: the most important would go first.
  const turn = new Map(waiting.map((row, index) => [row.one.ref, index]));
  const people = floor.people.map((person) => ({
    ...person,
    stretches: [...person.stretches].sort((a, b) => (a.state === "offered" && b.state === "offered" ? (turn.get(a.ref) ?? 0) - (turn.get(b.ref) ?? 0) : 0)),
  }));

  const href = (machine: string) => `/overview?m=${encodeURIComponent(machine)}`;
  const free = floor.people.filter((person) => !person.stretches.some((one) => one.state === "now" || one.state === "held")).length;
  const left = floor.shift_ends_at ? Math.max(0, Math.round((Date.parse(floor.shift_ends_at) - Date.parse(floor.at)) / 60_000)) : null;
  const down = [...places.values()].filter((one) => one.machine.state === "over_threshold").length;

  const said: string[] = [];
  for (const [verb, ref] of [["confirmed", params.confirmed], ["rejected", params.rejected]] as const) {
    if (!ref) continue;
    const ticket = await ticketAt(ref);
    const at = ticket ? places.get(ticket.machine_id) : undefined;
    const names = floor.people.filter((person) => person.stretches.some((one) => one.ref === ref)).map((person) => person.name);
    said.push(bannerFor(verb, ref, at ? ticket?.title : undefined, names));
  }
  if (params.given) {
    const ticket = await ticketAt(params.given);
    said.push(`ส่ง${ticket ? `งาน ${ticket.title}` : ` ${params.given}`} ให้ ${params.to ?? "ช่างที่คุณเลือก"} แล้ว`);
  }

  return (
    <DeskShell account={account} current="/overview" waiting={waiting.length}>
      <OfflineWatch />
      <KeepFresh seconds={60} />
      <div className="ctl">
        <h1 className="sr-only">ภาพรวม</h1>
        <div className="ctl-main">
          <section className="ctl-floor" aria-label="ผังสายการผลิต">
            <header className="ctl-head">
              <p>
                <b>{floor.shift_id ? (SHIFT[floor.shift_id] ?? floor.shift_id) : "นอกเวลากะ"}</b>
                {left !== null && <span className="label">{` เหลือ ${Math.floor(left / 60)} ชม. ${left % 60} นาที`}</span>}
              </p>
              <ul className="ctl-legend" aria-label="ความหมายของสัญลักษณ์">
                <li><span className="ctl-dot over_threshold" aria-hidden="true" />{`เกินเกณฑ์ ${down}`}</li>
                <li><span className="ctl-dot predicted" aria-hidden="true" />{`คาดว่าจะเกิน ${count(places, "predicted")}`}</li>
                <li><span className="ctl-dot reported" aria-hidden="true" />{`มีคนแจ้ง ${count(places, "reported")}`}</li>
                <li><span className="ctl-dot tight" aria-hidden="true" />คอขวดของสาย</li>
              </ul>
            </header>
            <FloorHover machines={Object.fromEntries([...places].map(([key, one]) => [key, { machine: one.machine, station: one.station.name }]))}>
              <FloorPlan floor={floor} selected={id} href={href} />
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
              />
            ) : (
              <>
                <h2 id="sig-h">สัญญาณเครื่อง</h2>
                <p className="label">เลือกเครื่องบนผังเพื่อดูค่าที่วัดได้</p>
              </>
            )}
          </section>

          <section className="ctl-card" aria-labelledby="shift-h">
            <h2 id="shift-h">
              ช่างในกะ <span className="label">{`ว่าง ${free} จาก ${floor.people.length}`}</span>
            </h2>
            <Shift floor={{ ...floor, people }} href={href} />
          </section>
        </div>

        <aside className="ctl-side" aria-label="สิ่งที่ต้องตัดสินใจ">
          {said.map((one) => (
            <p className="bd3-callout ok" role="status" key={one}>
              <CircleCheck size={18} aria-hidden="true" />
              <span>{one}</span>
            </p>
          ))}
          {params.error && (
            <p className="bd3-callout bad" role="alert">
              <CircleAlert size={18} aria-hidden="true" />
              <span>{params.error}</span>
            </p>
          )}
          {place ? (
            <Ask
              place={place}
              job={job}
              proposal={asked?.one ?? null}
              people={floor.people}
              at={floor.at}
              timezone={tz}
              asking={params.do === "aside"}
              here={({ aside }) => `${href(place.machine.machine_id)}${aside ? "&do=aside" : ""}`}
            />
          ) : (
            <section className="ctl-ask">
              <h2>ทุกเครื่องปกติ</h2>
              <p className="label">{`ไม่มีเรื่องรอคุณตัดสินใจ ข้อมูลเมื่อ ${clock(Date.parse(floor.at), tz)}`}</p>
            </section>
          )}
          <section className="ctl-next" aria-labelledby="next-h">
            <h2 id="next-h">{waiting.length > 0 ? `รอคุณตัดสินใจ ${waiting.length} เรื่อง` : "ไม่มีเรื่องรอคุณตัดสินใจ"}</h2>
            <Queue waiting={waiting} selected={id} href={href} />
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

function count(places: Map<string, Place>, state: Place["machine"]["state"]): number {
  return [...places.values()].filter((one) => one.machine.state === state).length;
}
