import { Lock } from "lucide-react";
import Link from "next/link";

import { Avatar, EmptyState, StatePill } from "@/app/ui/v3/parts";
import type { TechnicianView } from "@/lib/floor";
import { plantTime } from "@/lib/display";
import { CREW_PILL, crewState } from "@/lib/v3/crew";
import type { LockOn, Round } from "@/lib/work";

import { machineOf, titleOf, type Row } from "./rows";

/** The shift's people: who is free, who is where in which job, and which locks are on. */
export function Crew({ rows, crew, round }: { rows: Row[]; crew: TechnicianView[] | null; round: Round }) {
  const tz = round.timezone;
  const here = (crew ?? []).filter((one) => one.on_shift);
  const free = here.filter((one) => crewState(one) === "free").length;
  const locks: (LockOn & { row: Row })[] = rows
    .filter((row) => row.kind === "active")
    .flatMap((row) => (row.job?.locks ?? []).map((lock) => ({ ...lock, row })));
  return (
    <div className="bd3-crew">
      <section aria-labelledby="crew-h">
        <h2 id="crew-h" className="bd3-crew-h">{`ช่างว่าง ${free} จาก ${here.length} คน`}</h2>
        <Load round={round} />
        {here.length === 0 ? (
          <EmptyState>{crew === null ? "อ่านรายชื่อช่างจากระบบไม่ได้ตอนนี้" : "ยังไม่มีช่างอยู่ในตารางกะนี้"}</EmptyState>
        ) : (
          <ul className="bd3-people">
            {here.map((one) => (
              <li key={one.user}>
                <Avatar name={one.name} size={32} />
                <span className="bd3-people-name">
                  <b>{one.name}</b>
                  <span className="label">{one.skills.join(", ")}</span>
                </span>
                <StatePill value={CREW_PILL[crewState(one)]} />
                <span className="bd3-people-job">
                  {one.holding.map((job) => (
                    <Link key={job.ref} href={`/board?tab=active&wo=${job.ref}`}>
                      {job.title}
                      {job.working_since && job.steps > 0 && <span className="label">{` · ขั้น ${job.step_reached ?? 1}/${job.steps}`}</span>}
                    </Link>
                  ))}
                  {one.proposed > 0 && <span className="label">{`ระบบเสนอให้อีก ${one.proposed} งาน รอคุณตัดสินใจ`}</span>}
                  {one.holding.length === 0 && one.proposed === 0 && <span className="label">ไม่มีงานในมือ</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="locks-h">
        <h2 id="locks-h" className="bd3-crew-h">เครื่องที่ล็อกอยู่</h2>
        {locks.length === 0 ? (
          <p className="label">ไม่มีเครื่องที่ใส่กุญแจอยู่ตอนนี้</p>
        ) : (
          <ul className="bd3-people">
            {locks.map((lock) => (
              <li key={`${lock.work_order_ref}-${lock.point_id}-${lock.lock_no}`}>
                <Lock size={20} aria-hidden="true" />
                {/* The machine first: a lock number alone reads like a machine number. */}
                <span className="bd3-people-name">
                  <b className="mono">{machineOf(lock.row)}</b>
                  <span className="label">{titleOf(lock.row)}</span>
                </span>
                <span className="bd3-people-job">
                  <span>{`${lock.point_id} · กุญแจ ${lock.lock_no} ของ ${lock.owner_name}`}</span>
                  <span className="label">{`ตั้งแต่ ${plantTime(lock.applied_at, tz)}`}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * The load the gate decides on, said with what it counts. "งานเบา 20%" stood
 * beside "nobody is free" and read as a contradiction: one is minutes of the
 * whole shift, the other is hands at this moment.
 */
export function Load({ round }: { round: Pick<Round, "load_ratio" | "committed_minutes" | "capacity_minutes"> }) {
  if (round.load_ratio === null) return null;
  const hours = (minutes: number) => (minutes / 60).toLocaleString("en-US", { maximumFractionDigits: 1 });
  return (
    <p className="label bd3-load">
      {`งานที่เปิดอยู่ทั้งหมดใช้เวลาราว ${hours(round.committed_minutes)} ชม. จากเวลาช่างทั้งกะ ${hours(round.capacity_minutes)} ชม. (${Math.round(round.load_ratio * 100)}%) นับทั้งงานที่กำลังซ่อม รอตัดสินใจ และพักไว้`}
    </p>
  );
}
