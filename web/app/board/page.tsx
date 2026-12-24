import Link from "next/link";
import { redirect } from "next/navigation";

import { Ask, type Place } from "@/app/overview/ask";
import { Said, type Pressed } from "@/app/overview/said";
import { ShiftClock } from "@/app/overview/shift-clock";
import { KeepFresh } from "@/app/ui/keep-fresh";
import { NotYours, Shell } from "@/app/ui/shell";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { DeskShell } from "@/app/ui/v3/desk";
import { floor as readFloor } from "@/lib/control";
import { machineDetail } from "@/lib/floor";
import { API_PARALLEL, mapLimit } from "@/lib/limit";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { TAB_OF, matches, paginate, readFilter, readTab, type BoardTab, type Filter } from "@/lib/v3/board";
import { activeWork, currentRound, finishedThisShift, proposals, ticketAt, type Ticket } from "@/lib/work";

import { Detail } from "./detail";
import { List } from "./list";
import { Pager } from "./pager";
import { Panel } from "./panel";
import type { Row } from "./rows";
import "@/app/overview/control.css";
import "./board-v3.css";

const TABS: readonly (readonly [BoardTab, string])[] = [
  ["todo", "ต้องทำ"],
  ["active", "กำลังซ่อม"],
  ["done", "เสร็จแล้ว"],
];
const FILTERS: readonly (readonly [Filter, string])[] = [
  ["all", "ทั้งหมด"],
  ["urgent", "ด่วน"],
  ["predicted", "คาดการณ์"],
  ["pm", "ตามรอบ PM"],
];

/**
 * Every job of the shift (ADR-147, ADR-163): the piles on the left, what stands
 * behind one job in the middle, and on the right the same panel the control room
 * asks its question in, so a lead learns one place to decide and not two.
 *
 * Nothing here ranks or phrases anything: the queue is in the score's order and
 * every sentence about a job is the backend's (ADR-005, REQ-G-12).
 */
export default async function BoardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; p?: string; wo?: string; pane?: string; view?: string; page?: string; hpage?: string; do?: string } & Pressed>;
}) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/board">
        <NotYours home={homeFor(account.role)} what="หน้าใบงานเป็นของหัวหน้ากะ" />
      </Shell>
    );
  }
  const params = await searchParams;
  // Who is free had a second page here; it is the crew's own page now (ADR-163).
  if (params.view === "crew") redirect("/technicians");
  const tab = readTab(params.tab);
  const filter = readFilter(params.p);

  const [round, waiting, active, finished, floor] = await Promise.all([currentRound(), proposals(), activeWork(), finishedThisShift(), readFloor()]);
  const tz = floor.timezone;
  const now = Date.parse(floor.at);

  // Most important first: the server scores everything waiting together, now (ADR-159).
  const queue = [...waiting].sort((a, b) => a.rank - b.rank);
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

  const inTab = (t: BoardTab) => rows.filter((row) => TAB_OF[row.kind] === t);
  const shown = inTab(tab).filter((row) => matches(filter, row.job));
  // Held and set-aside work is paged on its own, so it is on the first page
  // whatever the number of proposals in front of it: a page break must never
  // hide what the system is holding back (ADR-093). Each pile is at most 50.
  const aside = (row: Row) => row.kind === "held" || row.kind === "aside";
  const paged = paginate(shown.filter((row) => !aside(row)), Number(params.page ?? 1));
  const heldPaged = paginate(shown.filter(aside), Number(params.hpage ?? 1));
  const listed = [...paged.rows, ...heldPaged.rows];
  const selected = shown.find((row) => row.ref === params.wo) ?? (params.wo ? rows.find((row) => row.ref === params.wo) : undefined) ?? listed[0];
  const machine = selected?.job?.machine_id ?? null;
  const detail = machine ? await machineDetail(machine).catch(() => null) : null;

  const place = floor.lines
    .flatMap((line) => line.stations.flatMap((station) => station.machines.map((one): Place => ({ machine: one, station, line }))))
    .find((one) => one.machine.machine_id === machine);
  // Who is put forward for a question other than this one, and for which machine.
  const asked = new Map(
    rows.filter((row) => row.proposal && row.job?.required_skill && row !== selected).flatMap((row) => row.proposal!.assignees.map((user) => [user, row.job!.machine_id] as const)),
  );

  const href = (change: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const base: Record<string, string | undefined> = { tab: params.tab, p: params.p, wo: params.wo, page: params.page, hpage: params.hpage };
    for (const [key, value] of Object.entries({ ...base, ...change })) if (value) next.set(key, value);
    const query = next.toString();
    return query ? `/board?${query}` : "/board";
  };
  const many = inTab(tab).length > 8 || filter !== "all";

  return (
    <DeskShell account={account} current="/board" waiting={waiting.length} status={<ShiftClock floor={floor} />}>
      <OfflineWatch />
      <KeepFresh />
      <div className={params.wo ? "ctl bd picked" : "ctl bd"}>
        <h1 className="sr-only">ใบงาน</h1>
        <Said params={params} people={floor.people} desk="/board" close={href({})} open={(ref) => `/board?tab=${params.confirmed || params.given ? "active" : "todo"}&wo=${encodeURIComponent(ref)}`} />
        <section className="ctl-next bd-list" aria-label="รายการใบงาน">
          <nav className="sig-tabs bd-tabs" aria-label="กองงาน">
            {TABS.map(([key, label]) => (
              <Link key={key} href={href({ tab: key === "todo" ? null : key, wo: null, page: null, hpage: null, do: null })} aria-current={tab === key ? "page" : undefined}>
                {label} <span>{inTab(key).filter((row) => matches(filter, row.job)).length}</span>
              </Link>
            ))}
          </nav>
          {/* Filters earn their place on a long list only; one already set stays, so it can be cleared. */}
          {many && (
            <nav className="bd-filters" aria-label="ตัวกรอง">
              {FILTERS.map(([key, label]) => (
                <Link key={key} href={href({ p: key === "all" ? null : key, wo: null, page: null, hpage: null })} aria-current={filter === key ? "true" : undefined}>
                  {label}
                </Link>
              ))}
            </nav>
          )}
          <List
            rows={listed}
            tab={tab}
            totals={Object.fromEntries((["proposal", "unassigned", "held", "aside"] as const).map((kind) => [kind, shown.filter((row) => row.kind === kind).length]))}
            filtered={filter !== "all" && inTab(tab).length > 0}
            selected={selected?.ref}
            href={href}
            now={now}
            ends={floor.shift_ends_at}
            timezone={tz}
          />
          <Pager what="งานรอ" paged={paged} param="page" href={href} />
          <Pager what="งานที่กันไว้และพักไว้" paged={heldPaged} param="hpage" href={href} />
        </section>
        {selected && (
          <>
            <Detail row={selected} line={place?.line ?? null} trends={detail?.trends} open={params.pane === "playbook"} href={href} tz={tz} now={new Date(floor.at)} />
            <aside className="bd-side" aria-label="สิ่งที่ต้องตัดสินใจ">
              {place && selected.job && !["held", "finished"].includes(selected.kind) ? (
                <Ask
                  place={place}
                  job={selected.job}
                  proposal={selected.proposal ?? null}
                  why={selected.why ?? null}
                  aside={selected.kind === "aside"}
                  people={floor.people}
                  at={floor.at}
                  ends={floor.shift_ends_at}
                  timezone={tz}
                  asking={params.do === "aside"}
                  asked={asked}
                  desk="/board"
                  here={({ aside: putting }) => href({ wo: selected.ref, do: putting ? "aside" : null })}
                />
              ) : (
                <Panel row={selected} />
              )}
            </aside>
          </>
        )}
      </div>
    </DeskShell>
  );
}
