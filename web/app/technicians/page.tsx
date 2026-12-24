import Link from "next/link";

import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { Avatar, EmptyState, FilterChips, PageHeader, StatePill } from "@/app/ui/v3/parts";
import { plantTime } from "@/lib/display";
import { technicians, type TechnicianView } from "@/lib/floor";
import { API_PARALLEL, mapLimit } from "@/lib/limit";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { CREW_PILL, crewState, type CrewState } from "@/lib/v3/crew";
import { statusPill } from "@/lib/v3/status";
import { activeWork, currentRound, finishedThisShift, ticketAt, type LockOn, type Round } from "@/lib/work";
import "../floor.css";

const SHIFT: Readonly<Record<string, string>> = { morning: "กะเช้า", afternoon: "กะบ่าย", night: "กะดึก" };

/**
 * The crew, read-only (PLAN M9, DATA-MAP 7): who is on the shift now, what each
 * holds and whether a stretch of work is open, how many proposals wait on them,
 * what they closed this shift. No break state and no load percentage: nothing
 * records a break, and no figure here was measured as a load. No "assign"
 * button: work goes out through a round and the shift lead's answer (ADR-071).
 */
export default async function TechniciansPage({ searchParams }: { searchParams: Promise<{ who?: string; s?: string }> }) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/technicians">
        <NotYours home={homeFor(account.role)} what="หน้ารายชื่อช่างเป็นของหัวหน้ากะและวิศวกร" />
      </Shell>
    );
  }
  const { who, s } = await searchParams;
  const [crew, round, finished] = await Promise.all([technicians(), currentRound(), finishedThisShift()]);
  const locks = (await mapLimit(await activeWork(), API_PARALLEL, async (one) => ((await ticketAt(one.ref))?.locks ?? []).map((lock) => ({ ...lock, machine: one.machine_id, what: one.reason })))).flat();
  const tz = round.timezone;
  const states = new Map(crew.map((one) => [one.user, crewState(one)] as const));
  const filter = (["working", "holding", "free", "off"] as const).find((one) => one === s) ?? null;
  const shown = filter ? crew.filter((one) => states.get(one.user) === filter) : crew;
  const selected = crew.find((one) => one.user === who) ?? null;
  const onShift = crew.filter((one) => one.on_shift).length;
  const shift = round.shift_id ? (SHIFT[round.shift_id] ?? round.shift_id) : "นอกเวลากะ";
  const href = (change: { who?: string | null; s?: string | null }) => {
    const next = new URLSearchParams();
    const w = change.who === undefined ? who : change.who;
    const st = change.s === undefined ? s : change.s;
    if (st) next.set("s", st);
    if (w) next.set("who", w);
    const q = next.toString();
    return q ? `/technicians?${q}` : "/technicians";
  };
  const count = (state: CrewState) => crew.filter((one) => states.get(one.user) === state).length;

  return (
    <DeskShell account={account} current="/technicians">
      <div className="fl3">
        <PageHeader
          title="ช่าง"
          sub={`${shift} · อยู่กะนี้ ${onShift} จาก ${crew.length} คน · ข้อมูลเมื่อ ${plantTime(round.at, tz)} น.`}
          below={
            <FilterChips
              label="ตัวกรองสถานะ"
              chips={[
                { label: `ทั้งหมด ${crew.length}`, href: href({ s: null }), selected: filter === null },
                ...(["working", "holding", "free", "off"] as const).map((state) => ({
                  label: `${CREW_PILL[state].label} ${count(state)}`,
                  href: href({ s: state }),
                  selected: filter === state,
                })),
              ]}
            />
          }
        />
        <div className={selected ? "fl3-split wide" : "fl3-body"}>
          <div className="fl3-main">
            {shown.length === 0 ? (
              <EmptyState>{crew.length === 0 ? "ยังไม่มีช่างในระบบ" : "ไม่มีช่างในสถานะนี้"}</EmptyState>
            ) : (
              <section className="v3-panel" aria-label="รายชื่อช่าง">
                <table className="fl3-table">
                  <thead>
                    <tr>
                      <th scope="col">ช่าง</th>
                      <th scope="col">ทักษะ</th>
                      <th scope="col">สถานะ</th>
                      <th scope="col">งานในมือ</th>
                      <th scope="col">รอหัวหน้ากะยืนยัน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((one) => (
                      <tr key={one.user} className={one.user === who ? "selected" : undefined}>
                        <th scope="row">
                          <Link className="fl3-person" href={href({ who: one.user })} aria-current={one.user === who ? "true" : undefined}>
                            <Avatar name={one.name} size={28} />
                            {one.name}
                          </Link>
                        </th>
                        <td>{one.skills.join(", ") || "ไม่ได้ระบุ"}</td>
                        <td>
                          <StatePill value={CREW_PILL[states.get(one.user)!]} />
                          {!one.on_shift && states.get(one.user) !== "off" && <span className="label fl3-sub">ไม่อยู่กะนี้</span>}
                        </td>
                        <td>
                          {one.holding.length === 0
                            ? "ไม่มีงานในมือ"
                            : one.holding.map((job) => (
                                <span key={job.ref} className="fl3-sub">
                                  <span className="mono">{job.ref}</span> · {job.title}
                                </span>
                              ))}
                        </td>
                        <td className="mono">{one.proposed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            <p className="label">{`แสดง ${shown.length} จาก ${crew.length} · เลือกชื่อเพื่อดูว่ากำลังทำอะไร`}</p>
            <Load round={round} />
            <Locks locks={locks} tz={tz} />
          </div>
          {selected && <Person one={selected} state={states.get(selected.user)!} tz={tz} done={finished.filter((f) => f.by_names.includes(selected.name))} close={href({ who: null })} />}
        </div>
      </div>
    </DeskShell>
  );
}

/**
 * The load the gate decides on, said with what it counts. "งานเบา 20%" stood
 * beside "nobody is free" and read as a contradiction: one is minutes of the
 * whole shift, the other is hands at this moment.
 */
function Load({ round }: { round: Pick<Round, "load_ratio" | "committed_minutes" | "capacity_minutes"> }) {
  if (round.load_ratio === null) return null;
  const hours = (minutes: number) => (minutes / 60).toLocaleString("en-US", { maximumFractionDigits: 1 });
  return (
    <p className="label">
      {`งานที่เปิดอยู่ใช้เวลาราว ${hours(round.committed_minutes)} ชม. จากเวลาช่างทั้งกะ ${hours(round.capacity_minutes)} ชม. (${Math.round(round.load_ratio * 100)}%) นับงานที่กำลังซ่อม รอตัดสินใจ และพักไว้`}
    </p>
  );
}

/** Every lock on a machine right now, the machine first: a lock number alone reads like a machine number. */
function Locks({ locks, tz }: { locks: (LockOn & { machine: string; what: string })[]; tz: string }) {
  return (
    <section className="v3-panel" aria-labelledby="locks-h">
      <h2 id="locks-h" className="fl3-name">เครื่องที่ล็อกอยู่</h2>
      {locks.length === 0 ? (
        <p className="label">ไม่มีเครื่องที่ใส่กุญแจอยู่ตอนนี้</p>
      ) : (
        <table className="fl3-table">
          <thead>
            <tr>
              <th scope="col">เครื่อง</th>
              <th scope="col">จุดล็อก</th>
              <th scope="col">กุญแจ</th>
              <th scope="col">ของใคร</th>
              <th scope="col">ใส่เมื่อ</th>
            </tr>
          </thead>
          <tbody>
            {locks.map((lock) => (
              <tr key={`${lock.work_order_ref}-${lock.point_id}-${lock.lock_no}`}>
                <th scope="row">
                  <Link href={`/board?tab=active&wo=${lock.work_order_ref}`}>{lock.machine}</Link>
                  <span className="label fl3-sub">{lock.what}</span>
                </th>
                <td>{lock.point_id}</td>
                <td className="mono">{lock.lock_no}</td>
                <td>{lock.owner_name}</td>
                <td className="mono">{plantTime(lock.applied_at, tz)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Person({
  one,
  state,
  tz,
  done,
  close,
}: {
  one: TechnicianView;
  state: CrewState;
  tz: string;
  done: { ref: string; reason: string; closed_when?: string | null }[];
  close: string;
}) {
  return (
    <aside className="fl3-side fl3-person-pane" aria-label={`ช่าง ${one.name}`}>
      <div className="fl3-row">
        <span className="fl3-person">
          <Avatar name={one.name} size={48} dark />
          <span>
            <h2 className="fl3-name">{one.name}</h2>
            <span className="label fl3-sub">{[one.skills.join(", "), one.on_shift ? "อยู่กะนี้" : "ไม่อยู่กะนี้"].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
        <StatePill value={CREW_PILL[state]} />
      </div>
      {one.holding.length === 0 ? (
        <p className="label">ไม่มีงานในมือ</p>
      ) : (
        one.holding.map((job) => (
          <div key={job.ref} className="v3-panel fl3-now">
            <p className="label">{job.working_since ? "ตอนนี้" : "ถืออยู่ ยังไม่ได้ลงมือ"}</p>
            <p>
              <b>
                <span className="mono">{job.ref}</span> · {job.title}
              </b>
            </p>
            <p className="label fl3-pills">
              <StatePill value={statusPill(job.status)} />
              {job.steps > 0 && job.step_reached !== null && <span>{`ขั้นตอน ${job.step_reached} จาก ${job.steps}`}</span>}
              {job.working_since && <span className="mono">{`เริ่ม ${plantTime(job.working_since, tz)}`}</span>}
              <Link className="fl3-target" href={`/machines/${encodeURIComponent(job.machine_id)}`}>
                {job.machine_id}
              </Link>
            </p>
          </div>
        ))
      )}
      <dl className="fl3-facts">
        <div>
          <dt className="label">รอหัวหน้ากะยืนยัน</dt>
          <dd>{one.proposed === 0 ? "ไม่มี" : `${one.proposed} งาน`}</dd>
        </div>
        <div>
          <dt className="label">เสร็จกะนี้</dt>
          <dd>{done.length === 0 ? "ยังไม่มี" : `${done.length} งาน`}</dd>
        </div>
      </dl>
      {done.length > 0 && (
        <ul className="fl3-list">
          {done.map((job) => (
            <li key={job.ref}>
              <span className="mono">{job.ref}</span> · {job.reason}
              {job.closed_when && <span className="label">{` · ${job.closed_when}`}</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="label">
        การมอบงานทำผ่านรอบจัดงานและการยืนยันของหัวหน้ากะที่ <Link href="/board">ใบงาน</Link> เท่านั้น
      </p>
      <Link className="btn" href={close}>
        ปิด
      </Link>
    </aside>
  );
}
