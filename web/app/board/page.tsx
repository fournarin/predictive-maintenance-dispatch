import { CircleAlert, CircleCheck, Plus, Undo2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cars, place, what } from "@/app/board/parts";
import { CommentForm } from "@/app/ui/comment-form";
import { KeepFresh } from "@/app/ui/keep-fresh";
import { NotYours, Shell } from "@/app/ui/shell";
import { FirstVisit } from "@/app/ui/v2/guide";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { DeskShell } from "@/app/ui/v3/desk";
import {
  ActivityList,
  Avatar,
  EmptyState,
  FieldGrid,
  FilterChips,
  MachinePhoto,
  PageHeader,
  Panel,
  Pill,
  StatePill,
  StatusButtons,
  Tabs,
  WorkOrderCard,
  type Activity,
  type Photo,
} from "@/app/ui/v3/parts";
import { ReadingsTable } from "@/app/ui/v3/readings";
import { callApi } from "@/lib/api";
import { bannerFor, type Pressed } from "@/lib/banners";
import { OUTCOME, UNIT, bandFor, figure, minutesText, plantTime, seenLine } from "@/lib/display";
import { homeFor } from "@/lib/screens";
import { API_PARALLEL, mapLimit } from "@/lib/limit";
import { requireAccount } from "@/lib/session";
import {
  TAB_OF,
  dueLabel,
  matches,
  paginate,
  readFilter,
  readTab,
  slots,
  type BoardTab,
  type Filter,
  type Kind,
} from "@/lib/v3/board";
import { when } from "@/lib/v3/format";
import { priorityPill, statusPill } from "@/lib/v3/status";
import {
  activeWork,
  currentRound,
  finishedThisShift,
  proposals,
  ticketAt,
  toolNames,
  type Active,
  type Finished,
  type LockOn,
  type Proposal,
  type Ticket,
} from "@/lib/work";
import "./board-v3.css";

/** The shift as the floor names it; the id where plant.yaml has one this list does not know. */
const SHIFT: Readonly<Record<string, string>> = { morning: "กะเช้า", afternoon: "กะบ่าย", night: "กะดึก" };

const ORIGIN: Readonly<Record<Ticket["origin"], string>> = {
  condition: "ระบบตรวจพบจากสัญญาณ",
  scheduled: "ครบรอบบำรุงรักษา (PM)",
  manual: "มีคนแจ้งซ่อม",
};

/** The energy steps' signal words, as the technician's screen names them (ADR-135). */
const ENERGY: Readonly<Record<string, string>> = { isolation: "ตัดพลังงาน", verify: "ตรวจพลังงานเป็นศูนย์", restore: "คืนพลังงาน" };

const GROUP: Readonly<Record<Kind, string>> = {
  proposal: "รอคุณตัดสินใจ",
  unassigned: "รอช่างว่าง",
  held: "ระบบกันไว้ก่อน",
  aside: "คุณพักไว้",
  active: "กำลังซ่อม",
  finished: "เสร็จแล้วในกะนี้",
};

type Row = {
  kind: Kind;
  ref: string;
  job: Ticket | null;
  proposal?: Proposal;
  why?: string;
  active?: Active;
  finished?: Finished;
};

type Machine = { machine_id: string; model: string; line_id: string; seq: number; station_name: string | null; photo?: Photo | null };

async function machines(): Promise<Map<string, Machine>> {
  try {
    const response = await callApi("/machines");
    if (!response.ok) return new Map();
    return new Map(((await response.json()) as Machine[]).map((m) => [m.machine_id, m]));
  } catch {
    return new Map();
  }
}

/**
 * The shift lead's board in the third-generation look (ADR-147, PLAN M4): the
 * piles as a list on the left, one job on the right.
 *
 * The behaviour is the second generation's (ADR-140, ADR-141, ADR-145): confirm
 * is the one primary button; giving it to somebody else and setting it aside
 * with a reason are the two other answers; held work is released with a
 * reason, set-aside work brought back. The forms post to the same routes.
 * Nothing here ranks or phrases anything: the queue is in the score's order and
 * every sentence about a job is the backend's (ADR-005, REQ-G-12).
 */
export default async function BoardPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    p?: string;
    wo?: string;
    pane?: string;
    view?: string;
    page?: string;
    hpage?: string;
    do?: string;
    released?: string;
    confirmed?: string;
    rejected?: string;
    brought?: string;
    given?: string;
    to?: string;
    error?: string;
  }>;
}) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/board">
        <NotYours home={homeFor(account.role)} what="กระดานงานเป็นของหัวหน้ากะ" />
      </Shell>
    );
  }
  const params = await searchParams;
  const tab = readTab(params.tab);
  const filter = readFilter(params.p);
  const view = params.view === "crew" ? "crew" : "list";

  const [round, waiting, active, finished, floor] = await Promise.all([
    currentRound(),
    proposals(),
    activeWork(),
    finishedThisShift(),
    machines(),
  ]);
  const tz = round.timezone;
  const now = new Date(round.at);

  // Most important first, by the score that ranked them (fourth trial).
  const queue = [...waiting].sort((a, b) => b.priority_score - a.priority_score || a.ref.localeCompare(b.ref));
  const skeleton: Omit<Row, "job">[] = [
    ...queue.map((one) => ({ kind: "proposal" as const, ref: one.ref, proposal: one })),
    ...round.unassigned.map((one) => ({ kind: "unassigned" as const, ref: one.ref, why: one.why })),
    // Set aside before held: the lead's own decisions are the fewer, and the
    // first a page break would otherwise push off.
    ...round.set_aside.map((one) => ({ kind: "aside" as const, ref: one.ref, why: one.why })),
    ...round.held.map((one) => ({ kind: "held" as const, ref: one.ref, why: one.why })),
    ...active.map((one) => ({ kind: "active" as const, ref: one.ref, active: one })),
    ...finished.map((one) => ({ kind: "finished" as const, ref: one.ref, finished: one })),
  ];
  const tickets = new Map<string, Ticket | null>(
    await mapLimit([...new Set(skeleton.map((row) => row.ref))], API_PARALLEL, async (ref) => [ref, await ticketAt(ref)] as const),
  );
  const rows: Row[] = skeleton.map((row) => ({ ...row, job: tickets.get(row.ref) ?? null }));
  const titleOf = (row: Row) => (row.job ? what(row.job) : row.finished?.reason ?? row.active?.reason ?? row.ref);

  const inTab = (t: BoardTab) => rows.filter((row) => TAB_OF[row.kind] === t);
  const shown = inTab(tab).filter((row) => matches(filter, row.job));
  // Held and set-aside work is paged on its own, so it is on the first page
  // whatever the number of proposals in front of it: a page break must never
  // hide what the system is holding back (ADR-093). Each pile is at most 50.
  const heldRows = shown.filter((row) => row.kind === "held" || row.kind === "aside");
  const pagedRows = shown.filter((row) => row.kind !== "held" && row.kind !== "aside");
  const paged = paginate(pagedRows, Number(params.page ?? 1));
  const heldPaged = paginate(heldRows, Number(params.hpage ?? 1));
  const listed = { ...paged, rows: [...paged.rows, ...heldPaged.rows] };
  const selected = shown.find((row) => row.ref === params.wo) ?? (params.wo ? rows.find((row) => row.ref === params.wo) : undefined) ?? listed.rows[0];

  const href = (change: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const base: Record<string, string | undefined> = { tab: params.tab, p: params.p, wo: params.wo, pane: params.pane, view: params.view, page: params.page, hpage: params.hpage };
    for (const [key, value] of Object.entries({ ...base, ...change })) {
      if (value) next.set(key, value);
    }
    const query = next.toString();
    return query ? `/board?${query}` : "/board";
  };

  // What was just pressed, named by machine and symptom (fourth trial, finding 8).
  const pressed = (
    [
      ["confirmed", params.confirmed],
      ["rejected", params.rejected],
      ["brought", params.brought],
      ["released", params.released],
    ] as const
  ).filter((one): one is readonly [Pressed, string] => one[1] !== undefined);
  const banners = await Promise.all(
    pressed.map(async ([verb, ref]) =>
      bannerFor(verb, ref, (await ticketAt(ref))?.title, active.find((one) => one.ref === ref)?.assignee_names ?? []),
    ),
  );
  if (params.given !== undefined) {
    const title = (await ticketAt(params.given))?.title;
    banners.push(`ส่ง${title ? `งาน ${title}` : ` ${params.given}`} ให้ ${params.to ?? "ช่างที่คุณเลือก"} แล้ว`);
  }

  const shift = round.shift_id ? (SHIFT[round.shift_id] ?? round.shift_id) : "นอกเวลากะ";
  const lines = new Set([...floor.values()].map((m) => m.line_id)).size;
  const chips: { label: string; value: Filter }[] = [
    { label: "ทั้งหมด", value: "all" },
    { label: "ด่วน", value: "urgent" },
    { label: "คาดการณ์", value: "predicted" },
    { label: "ตามรอบ PM", value: "pm" },
  ];

  return (
    <DeskShell account={account} current="/board" counts={{ "/board": waiting.length }}>
      <OfflineWatch />
      <KeepFresh />
      <p className="bd3-offline" role="status">
        {`ข้อมูลเมื่อ ${plantTime(round.at, tz)} · ระบบไม่ตอบ · ยังยืนยันงานไม่ได้จนกว่าจะเชื่อมต่อได้`}
      </p>
      <div className="bd3">
        <PageHeader
          title="ใบงาน"
          sub={`${shift} · ข้อมูลเมื่อ ${plantTime(round.at, tz)} น.`}
          below={
            <div className="bd3-filters">
              <nav className="bd3-views" aria-label="มุมมอง">
                <Link href={href({ view: null })} aria-current={view === "list" ? "page" : undefined}>
                  รายการ
                </Link>
                <Link href={href({ view: "crew" })} aria-current={view === "crew" ? "page" : undefined}>
                  ภาระงาน
                </Link>
              </nav>
              {view === "list" && (
                <FilterChips
                  label="ตัวกรองความสำคัญ"
                  chips={chips.map((chip) => ({
                    label: chip.label,
                    href: href({ p: chip.value === "all" ? null : chip.value, wo: null, page: null, hpage: null }),
                    selected: filter === chip.value,
                  }))}
                />
              )}
              {lines > 1 && <span className="meta">{`${lines} สายการผลิต`}</span>}
            </div>
          }
        >
          <Link className="btn" href="/report">
            <Plus size={16} aria-hidden="true" />
            เพิ่มงานเอง
          </Link>
        </PageHeader>

        <FirstVisit
          screen="board"
          title="หน้านี้คือกระดานงานของหัวหน้ากะ"
          lines={[
            "ระบบจัดงานซ่อมให้ช่างทุก 5 นาที แต่งานจะถึงมือช่างก็ต่อเมื่อคุณยืนยัน",
            "รายการทางซ้ายใต้ “รอคุณตัดสินใจ” เรียงงานที่สำคัญที่สุดไว้บนสุด",
            "เลือกงาน อ่านว่าเสนอให้ใครและทำไม แล้วกด “ยืนยันให้” ทางขวาบน",
          ]}
        />

        {(banners.length > 0 || params.error !== undefined) && (
          <div className="bd3-said">
            {banners.map((said) => (
              <p className="bd3-callout ok" role="status" key={said}>
                <CircleCheck size={18} aria-hidden="true" />
                <span>{said}</span>
              </p>
            ))}
            {params.error !== undefined && (
              <p className="bd3-callout bad" role="alert">
                <CircleAlert size={18} aria-hidden="true" />
                <span>{params.error}</span>
              </p>
            )}
          </div>
        )}

        {view === "crew" ? (
          <Crew rows={rows} waiting={waiting} active={active} summary={round.summary} tz={tz} titleOf={titleOf} />
        ) : (
          <div className={selected && params.wo ? "bd3-split has-detail" : "bd3-split no-pick"}>
            <section className="bd3-list" aria-label="รายการใบงาน">
              <Tabs
                label="กองงาน"
                tabs={(
                  [
                    ["todo", "ต้องทำ"],
                    ["active", "กำลังซ่อม"],
                    ["done", "เสร็จแล้ว"],
                  ] as const
                ).map(([key, label]) => ({
                  label,
                  href: href({ tab: key === "todo" ? null : key, wo: null, page: null, hpage: null, pane: null }),
                  count: inTab(key).filter((row) => matches(filter, row.job)).length,
                  current: tab === key,
                }))}
              />
              <List
                rows={listed.rows}
                tab={tab}
                waiting={queue.length}
                totals={Object.fromEntries((["proposal", "unassigned", "held", "aside"] as const).map((k) => [k, shown.filter((row) => row.kind === k).length]))}
                filtered={filter !== "all" && inTab(tab).length > 0}
                selected={selected?.ref}
                href={href}
                floor={floor}
                tz={tz}
                now={now}
                titleOf={titleOf}
              />
              {tab === "todo" && round.placed.length > 0 && (
                <p className="label">{`รอบถัดไป (ไม่เกิน 5 นาที) ระบบจะเสนออีก ${round.placed.length} งาน`}</p>
              )}
              {tab === "todo" && queue.length === 0 && <p className="label">{round.summary}</p>}
              <Pager what="งานรอ" paged={paged} param="page" href={href} />
              <Pager what="งานที่กันไว้และพักไว้" paged={heldPaged} param="hpage" href={href} />
              {(paged.pages > 1 || heldPaged.pages > 1) && <p className="meta bd3-count">{`รอบเสนอ ${plantTime(round.at, tz)} น.`}</p>}
            </section>
            {selected && (
              <Detail
                row={selected}
                pane={params.pane === "playbook" ? "playbook" : "details"}
                asking={params.do === "aside"}
                href={href}
                floor={floor}
                tz={tz}
                now={now}
                roundAt={round.at}
                titleOf={titleOf}
              />
            )}
          </div>
        )}
      </div>
    </DeskShell>
  );
}

/** The list on the left: cards grouped by pile, in the order the round ranked them. */
function List({
  rows,
  tab,
  waiting,
  totals,
  filtered,
  selected,
  href,
  floor,
  tz,
  now,
  titleOf,
}: {
  rows: Row[];
  tab: BoardTab;
  /** Proposals waiting in all, whatever page or filter is showing. */
  waiting: number;
  /** Each pile's length across pages, for its heading. */
  totals: Partial<Record<Kind, number>>;
  /** A filter is hiding rows this tab has. */
  filtered: boolean;
  selected: string | undefined;
  href: (change: Record<string, string | null>) => string;
  floor: Map<string, Machine>;
  tz: string;
  now: Date;
  titleOf: (row: Row) => string;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState>
        {filtered
          ? "ไม่มีงานที่ตรงกับตัวกรองนี้ ลองกด \u201cทั้งหมด\u201d"
          : tab === "todo"
          ? "ไม่มีงานรอยืนยัน ระบบเสนองานใหม่ทุก 5 นาที เมื่อมีงานจะขึ้นที่นี่"
          : tab === "active"
            ? "ไม่มีงานที่กำลังซ่อมอยู่ตอนนี้"
            : "ยังไม่มีงานที่ปิดในกะนี้"}
      </EmptyState>
    );
  }
  const groups: Kind[] = tab === "todo" ? ["proposal", "unassigned", "held", "aside"] : tab === "active" ? ["active"] : ["finished"];
  return (
    <div className="bd3-groups">
      {tab === "todo" && waiting === 0 && <p className="label bd3-none">ไม่มีงานรอยืนยัน</p>}
      {groups.map((kind) => {
        const mine = rows.filter((row) => row.kind === kind);
        if (mine.length === 0) return null;
        return (
          <section key={kind} aria-label={GROUP[kind]} className="bd3-group">
            <h2 className="bd3-group-h">
              {GROUP[kind]} <span className="meta mono">{totals[kind] ?? mine.length}</span>
            </h2>
            <ul>
              {mine.map((row) => (
                <li key={`${row.kind}-${row.ref}`}>
                  <WorkOrderCard
                    href={href({ wo: row.ref, pane: null })}
                    selected={row.ref === selected}
                    photo={row.job ? floor.get(row.job.machine_id)?.photo : null}
                    title={titleOf(row)}
                    orderRef={row.ref}
                    where={
                      row.job ? (
                        <>
                          {placeShort(row.job)} · <span className="mono">{row.job.machine_id}</span>
                        </>
                      ) : (
                        <span className="mono">{row.active?.machine_id ?? row.finished?.machine_id ?? ""}</span>
                      )
                    }
                    pills={
                      <>
                        <StatePill value={pileState(row)} dot />
                        {row.job && <StatePill value={priorityPill(row.job)} />}
                      </>
                    }
                    due={row.job && row.kind !== "finished" ? dueLabel(row.job, tz, now) : row.finished ? row.finished.closed_when : null}
                    assignee={row.proposal?.assignee_names[0] ?? row.active?.assignee_names[0] ?? row.finished?.by_names[0] ?? null}
                  />
                  {row.why && <p className="bd3-why label">{row.why}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function pileState(row: Row) {
  if (row.kind === "proposal") return statusPill("proposed");
  if (row.kind === "unassigned") return { label: "รอช่างว่าง", tone: "neutral" as const };
  if (row.kind === "held") return { label: "ระบบกันไว้", tone: "warn" as const };
  if (row.kind === "aside") return { label: "คุณพักไว้", tone: "warn" as const };
  if (row.kind === "finished") return statusPill("closed");
  return statusPill(row.active?.status ?? row.job?.status ?? "assigned");
}

/** "สถานี 3 · ติดตั้งหลังคา" shortened for a card: the station's name, else its number. */
function placeShort(job: Ticket): string {
  return job.station_name ?? job.station ?? job.machine_id;
}

/** One job on the right: what, where, why now, who, and the answers the lead can give. */
function Detail({
  row,
  pane,
  asking,
  href,
  floor,
  tz,
  now,
  roundAt,
  titleOf,
}: {
  row: Row;
  pane: "details" | "playbook";
  asking: boolean;
  href: (change: Record<string, string | null>) => string;
  floor: Map<string, Machine>;
  tz: string;
  now: Date;
  roundAt: string;
  titleOf: (row: Row) => string;
}) {
  const job = row.job;
  const one = row.proposal;
  const first = one?.assignee_names[0];
  const machine = job ? floor.get(job.machine_id) : undefined;
  return (
    <section className="bd3-detail" aria-label={`ใบงาน ${row.ref}`}>
      <Link className="bd3-back" href={href({ wo: null, pane: null })}>
        ‹ กลับไปที่รายการ
      </Link>
      <header className="bd3-dhead">
        <div className="bd3-dtitle">
          <h2 className="bd3-h">{titleOf(row)}</h2>
          <p className="label">
            ใบงาน <span className="mono">#{row.ref}</span>
            {job && ` · ${ORIGIN[job.origin]}`}
            {one && ` · เสนอ ${when(one.proposed_at, tz, now)} · หมดเวลา ${when(one.expires_at, tz, now)}`}
          </p>
        </div>
        {one && (
          <div className="bd3-acts">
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
                          <button type="submit" className="btn">{`ให้ ${person.name}`}</button>
                        </form>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            )}
            <form method="post" action="/overview/confirm">
              <input type="hidden" name="ref" value={one.ref} />
              <button type="submit" className="btn primary bd3-confirm">
                <span className="w">{first ? `ยืนยันให้ ${first}` : "ยืนยัน"}</span>
              </button>
            </form>
          </div>
        )}
      </header>

      <Tabs
        label="รายละเอียดใบงาน"
        tabs={[
          { label: "รายละเอียด", href: href({ wo: row.ref, pane: null }), current: pane === "details" },
          { label: "Playbook ที่จะส่งให้ช่าง", href: href({ wo: row.ref, pane: "playbook" }), current: pane === "playbook" },
        ]}
      />

      {pane === "playbook" ? (
        job ? <Playbook job={job} tz={tz} /> : <EmptyState>อ่านใบงานนี้ไม่ได้ จึงไม่มีขั้นตอนให้แสดง</EmptyState>
      ) : (
        <div className="bd3-body">
          <StatusButtons
            label="สถานะใบงาน"
            buttons={slots(row.kind, row.active?.status ?? job?.status).map((slot) => ({
              key: slot.key,
              label: slot.label,
              tone: slot.tone,
              current: slot.current,
              disabledReason: slot.disabledReason,
              href: slot.action === "aside" ? href({ wo: row.ref, do: "aside" }) : undefined,
            }))}
          />

          {one && asking && <AsideForm one={one} />}
          {row.kind === "held" && <ReleaseForm row={row} />}
          {row.kind === "aside" && (
            <form method="post" action="/overview/bring-back" className="bd3-inline">
              <input type="hidden" name="ref" value={row.ref} />
              <p>{`เหตุผลที่พัก: ${row.why ?? ""}`}</p>
              <button type="submit" className="btn">
                <Undo2 size={16} aria-hidden="true" />
                นำกลับมา
              </button>
            </form>
          )}
          {row.kind === "unassigned" && row.why && <p className="bd3-note">{row.why}</p>}
          {row.finished && (
            <p className="bd3-note">
              {`ผล: ${OUTCOME[row.finished.outcome] ?? row.finished.outcome} · ปิด ${row.finished.closed_when}`}
              {row.finished.note && <span className="label">{` · บันทึกของช่าง: ${row.finished.note}`}</span>}
            </p>
          )}

          {job ? (
            <FieldGrid
              fields={[
                {
                  label: "ความสำคัญ",
                  value: (
                    <span className="bd3-pills">
                      <StatePill value={priorityPill(job)} />
                      <span>{bandFor(job).label}</span>
                    </span>
                  ),
                },
                {
                  label: "กำหนดเสร็จ",
                  value: (
                    <>
                      {job.eta_text ?? dueLabel(job, tz, now) ?? "ไม่ได้กำหนด"}
                      {one && cars(one) !== null && <span className="label">{` · ถ้ารอ สายเสียราว ${cars(one)} คัน`}</span>}
                    </>
                  ),
                },
                {
                  label: "ที่มา",
                  value: (
                    <>
                      {ORIGIN[job.origin]}
                      {job.reading?.measured_at && <span className="label">{` · ${when(job.reading.measured_at, tz, now)}`}</span>}
                    </>
                  ),
                },
                {
                  label: "เครื่อง",
                  value: (
                    <span className="bd3-machine">
                      <MachinePhoto photo={machine?.photo} size={32} alt="" />
                      <span>
                        {/* The machine's own page: its rules, history and manuals (PLAN M9). */}
                        <Link className="mono bd3-mlink" href={`/machines/${encodeURIComponent(job.machine_id)}`}>
                          {job.machine_id}
                        </Link>
                        {job.machine_model && <span className="label">{` · ${job.machine_model}`}</span>}
                      </span>
                    </span>
                  ),
                },
                { label: "สถานี", value: place(job) },
                { label: "ค่าที่อ่านได้", value: reading(job) },
              ]}
            />
          ) : (
            <EmptyState>อ่านรายละเอียดใบงานนี้จากระบบไม่ได้ตอนนี้</EmptyState>
          )}

          {machine?.photo?.sample && <p className="meta">{`ภาพเครื่องเป็นภาพตัวอย่าง · ${machine.photo.credit}`}</p>}

          <Assignee row={row} job={job} tz={tz} now={now} roundAt={roundAt} />

          {job && (
            <section className="bd3-text" aria-labelledby="why-h">
              <h3 id="why-h">คำอธิบาย</h3>
              <p>{job.reason}</p>
              {(one?.priority_reason ?? job.priority_reason) && (
                <>
                  <h3>ทำไมอยู่ลำดับนี้</h3>
                  <p>{one?.priority_reason ?? job.priority_reason}</p>
                </>
              )}
            </section>
          )}

          {job && (job.readings ?? []).length + unrecorded(job).length > 0 && (
            <Panel title="ค่าที่ช่างวัดได้" aside="จากขั้นตอนที่ให้บันทึกค่า" id="read-h">
              {(job.readings ?? []).length > 0 && <ReadingsTable rows={job.readings ?? []} timezone={tz} />}
              {/* A measured step with no value is said, not left out (ADR-148). */}
              {unrecorded(job).length > 0 && (
                <p className="meta">{`ยังไม่ได้บันทึกค่า: ขั้นที่ ${unrecorded(job).join(", ")}`}</p>
              )}
            </Panel>
          )}

          {job && <Context job={job} tz={tz} now={now} />}

          {job && (
            <Panel>
              <div className="bd3-pb">
                <div>
                  <p className="bd3-pb-title">
                    {job.steps.length > 0 ? `Playbook · ${job.steps.length} ขั้นตอน` : "ยังไม่มีขั้นตอนที่อนุมัติ"}
                  </p>
                  <p className="label">
                    {job.approval
                      ? [
                          job.approval.revision !== null ? `ฉบับที่ ${job.approval.revision}` : null,
                          `อนุมัติโดย ${job.approval.approved_by}`,
                          job.approval.manual,
                          pagesOf(job),
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : (job.playbook_warning ?? job.where_to_look_note ?? "ช่างจะเห็นที่ที่ควรเปิดดูในคู่มือแทน")}
                  </p>
                </div>
                <Link className="btn" href={href({ wo: row.ref, pane: "playbook" })}>
                  ดู playbook
                </Link>
              </div>
            </Panel>
          )}

          <section aria-labelledby="act-h" className="bd3-activity">
            <h3 id="act-h">กิจกรรม</h3>
            <ActivityList items={activity(row)} timezone={tz} now={now} />
            {row.job && row.kind !== "finished" && (
              <CommentForm workOrder={row.ref} back={href({ wo: row.ref })} />
            )}
          </section>
        </div>
      )}
    </section>
  );
}

/**
 * The rule's direction in the words the machine page uses: a rule that fires
 * above its threshold keeps the reading "ไม่เกิน" it, one that fires below keeps
 * it "ไม่ต่ำกว่า" it. Anything else is left out rather than shown in English.
 */
function limitWord(comparison: string | null): string {
  if (comparison === "above") return "ไม่เกิน";
  if (comparison === "below") return "ไม่ต่ำกว่า";
  return "";
}

/** The measurement behind a condition ticket, with its threshold and unit (DESIGN-SYSTEM 7). */
function reading(job: Ticket): ReactNode {
  const r = job.reading;
  if (!r || r.value === null) return <span className="label">ไม่มีค่าที่วัด</span>;
  const unit = r.unit ? (UNIT[r.unit] ?? r.unit) : "";
  return (
    <>
      <span className="mono">{`${figure(r.value)} ${unit}`.trim()}</span>
      {r.threshold !== null && (
        <span className="label">{` (${["เกณฑ์", limitWord(r.comparison), figure(r.threshold), unit].filter(Boolean).join(" ")})`}</span>
      )}
      {r.metric_title && <span className="label">{` · ${r.metric_title}`}</span>}
    </>
  );
}

function pagesOf(job: Ticket): string | null {
  const pages = [...new Set(job.steps.map((step) => step.page))].sort((a, b) => a - b);
  return pages.length ? `หน้า ${pages.join(", ")}` : null;
}

/** Who the round proposed, or who holds the job, and why them - the backend's sentence. */
function Assignee({ row, job, tz, now, roundAt }: { row: Row; job: Ticket | null; tz: string; now: Date; roundAt: string }) {
  const names = row.proposal?.assignee_names ?? row.active?.assignee_names ?? row.finished?.by_names ?? [];
  if (names.length === 0) return null;
  const label = row.proposal
    ? `ผู้รับผิดชอบ · ระบบเสนอในรอบ ${when(row.proposal.proposed_at ?? roundAt, tz, now)}`
    : row.finished
      ? "ผู้ปิดงาน"
      : "ผู้รับผิดชอบ";
  return (
    <div className="bd3-who">
      <Avatar name={names[0]!} size={40} />
      <div>
        <p className="label">{label}</p>
        <p>
          <b>{names.join(", ")}</b>
          {job?.required_skill_name && <span className="label">{` · ${job.required_skill_name}`}</span>}
          {job && <span className="label">{` · ราว ${minutesText(job.estimated_minutes)}`}</span>}
        </p>
        {row.proposal?.assigned_because && <p className="label">{`ได้งานนี้เพราะ ${row.proposal.assigned_because}`}</p>}
      </div>
    </div>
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

/** What the record holds about this machine besides the job: history, recurrence, other open work. */
function Context({ job, tz, now }: { job: Ticket; tz: string; now: Date }) {
  const seen = seenLine(job, tz);
  const history = job.history ?? [];
  const also = job.also_open ?? [];
  if (!seen && history.length === 0 && also.length === 0 && !job.handover_note) return null;
  return (
    <Panel title="ข้อมูลประกอบการซ่อม" aside="จากใบงานเดิมของเครื่องนี้" id="ctx-h">
      <div className="bd3-ctx">
        {seen && <p>{seen}</p>}
        {job.handover_note && (
          <p>
            <span className="label">ช่างคนก่อนส่งต่อ · </span>
            {job.handover_note}
          </p>
        )}
        {also.length > 0 && (
          <div>
            <p className="label">งานอื่นที่เปิดอยู่ที่เครื่องนี้</p>
            <ul>
              {also.map((other) => (
                <li key={other}>{other}</li>
              ))}
            </ul>
          </div>
        )}
        {history.length > 0 && (
          <div>
            <p className="label">ครั้งก่อน ๆ ที่เครื่องนี้</p>
            <ul className="bd3-history">
              {history.map((past) => (
                <li key={past.ref}>
                  <span className="meta mono">{when(past.closed_at, tz, now)}</span>
                  <span>
                    {past.title}
                    <span className="label">{` · ${OUTCOME[past.outcome] ?? past.outcome} · ${minutesText(past.minutes)} · ${past.by.join(", ")}`}</span>
                    {past.note && <span className="label">{` · ${past.note}`}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}

/** The steps the technician will get, from the snapshot, each with its page (principle 2). */
function Playbook({ job, tz }: { job: Ticket; tz: string }) {
  return (
    <div className="bd3-body">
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
            `อนุมัติโดย ${job.approval.approved_by} ${plantTime(job.approval.approved_at, tz)} น.`,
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
    <form method="post" action="/overview/release" className="bd3-form">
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
    const unit = job.reading.unit ? (UNIT[job.reading.unit] ?? job.reading.unit) : "";
    items.push({
      actor: "ระบบ",
      text: (
        <>
          อ่านค่า <span className="mono">{job.reading.metric_name}</span> {`${figure(job.reading.value)} ${unit}`}
        </>
      ),
      at: job.reading.measured_at,
    });
  }
  if (job?.recurrence && job.finding_kind !== "predicted") {
    items.push({ actor: "ระบบ", text: "ตรวจพบครั้งแรก", at: job.recurrence.detected_at });
  }
  // What people wrote on the job, under their own names (ADR-153).
  for (const one of job?.comments ?? []) items.push({ actor: one.author_name, text: one.text, at: one.at });
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** The workload view: who is on the shift, what they hold, what is proposed to them, and the padlocks on. */
async function Crew({
  rows,
  waiting,
  active,
  summary,
  tz,
  titleOf,
}: {
  rows: Row[];
  waiting: Proposal[];
  active: Active[];
  summary: string;
  tz: string;
  titleOf: (row: Row) => string;
}) {
  type Person = { user: string; name: string; jobs: Row[]; proposed: number };
  const people = new Map<string, Person>();
  const person = (user: string, name: string) => {
    if (!people.has(user)) people.set(user, { user, name, jobs: [], proposed: 0 });
    return people.get(user)!;
  };
  for (const one of active) {
    const row = rows.find((r) => r.kind === "active" && r.ref === one.ref)!;
    one.assignees.forEach((user, index) => person(user, one.assignee_names[index] ?? user).jobs.push(row));
  }
  for (const one of waiting) {
    one.assignees.forEach((user, index) => person(user, one.assignee_names[index] ?? user).proposed++);
    one.others.forEach((other) => person(other.user, other.name));
  }
  const crew = [...people.values()].sort((a, b) => a.jobs.length - b.jobs.length || a.name.localeCompare(b.name, "th"));
  const free = crew.filter((one) => one.jobs.length === 0).length;
  const locks: (LockOn & { title: string })[] = rows
    .filter((row) => row.kind === "active")
    .flatMap((row) => (row.job?.locks ?? []).map((lock) => ({ ...lock, title: titleOf(row) })));
  return (
    <div className="bd3-crew">
      <Panel title="ช่างในกะ" aside={`ว่าง ${free} จาก ${crew.length} คน`} id="crew-h">
        {crew.length === 0 ? (
          <EmptyState>ยังไม่เห็นช่างในกะนี้ ทั้งจากงานที่ทำอยู่และจากข้อเสนอของระบบ</EmptyState>
        ) : (
          <table className="bd3-table">
            <thead>
              <tr>
                <th scope="col">ช่าง</th>
                <th scope="col">สถานะ</th>
                <th scope="col">งานในมือ</th>
                <th scope="col">ระบบเสนอเพิ่ม</th>
              </tr>
            </thead>
            <tbody>
              {crew.map((one) => (
                <tr key={one.user}>
                  <td>
                    <span className="bd3-person">
                      <Avatar name={one.name} size={28} />
                      {one.name}
                    </span>
                  </td>
                  <td>{one.jobs.length === 0 ? <Pill tone="ok">ว่าง</Pill> : <Pill tone="primary">มีงาน</Pill>}</td>
                  <td>
                    {one.jobs.length === 0
                      ? "ยังไม่มีงานในมือ"
                      : one.jobs.map((row) => (
                          <span key={row.ref} className="bd3-sub">
                            <span className="mono">{row.ref}</span> {titleOf(row)}
                          </span>
                        ))}
                  </td>
                  <td className="mono">{one.proposed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="label bd3-foot">{`ภาระของกะ: ${summary}`}</p>
      </Panel>
      <Panel title="ล็อกอยู่" aside="เครื่องที่ตัดพลังงานและใส่กุญแจอยู่" id="locks-h">
        {locks.length === 0 ? (
          <EmptyState>ไม่มีเครื่องที่ล็อกอยู่ตอนนี้</EmptyState>
        ) : (
          <ul className="bd3-locks">
            {locks.map((lock) => (
              <li key={`${lock.work_order_ref}-${lock.point_id}-${lock.lock_no}`}>
                <b>
                  <span className="mono">{lock.lock_no}</span> · <span className="mono">{lock.point_id}</span> · {lock.owner_name}
                </b>
                <span className="label">{`${lock.title} · ตั้งแต่ ${plantTime(lock.applied_at, tz)} น.`}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** One pile's pager: shown only when the pile is longer than a page (PLAN 7.2). */
function Pager({
  what,
  paged,
  param,
  href,
}: {
  what: string;
  paged: { page: number; pages: number; from: number; to: number; total: number };
  param: "page" | "hpage";
  href: (change: Record<string, string | null>) => string;
}) {
  if (paged.pages <= 1) return null;
  return (
    <nav className="meta bd3-count" aria-label={`หน้าของ${what}`}>
      {`${what} ${paged.from}–${paged.to} จาก ${paged.total}`}
      {paged.page > 1 && (
        <>
          {" · "}
          <Link className="bd3-pager" href={href({ [param]: String(paged.page - 1), wo: null })}>
            ก่อนหน้า
          </Link>
        </>
      )}
      {paged.page < paged.pages && (
        <>
          {" · "}
          <Link className="bd3-pager" href={href({ [param]: String(paged.page + 1), wo: null })}>
            หน้าถัดไป
          </Link>
        </>
      )}
    </nav>
  );
}
