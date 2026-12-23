import { CircleAlert, CircleCheck, Plus } from "lucide-react";
import Link from "next/link";

import { KeepFresh } from "@/app/ui/keep-fresh";
import { NotYours, Shell } from "@/app/ui/shell";
import { FirstVisit } from "@/app/ui/v2/guide";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { DeskShell } from "@/app/ui/v3/desk";
import { FilterChips, PageHeader, Tabs } from "@/app/ui/v3/parts";
import { callApi } from "@/lib/api";
import { bannerFor, type Pressed } from "@/lib/banners";
import { plantTime } from "@/lib/display";
import { technicians } from "@/lib/floor";
import { homeFor } from "@/lib/screens";
import { API_PARALLEL, mapLimit } from "@/lib/limit";
import { requireAccount } from "@/lib/session";
import { TAB_OF, matches, paginate, readFilter, readTab, type BoardTab, type Filter } from "@/lib/v3/board";
import { activeWork, currentRound, finishedThisShift, proposals, ticketAt, type Ticket } from "@/lib/work";

import { Crew } from "./crew";
import { Detail } from "./detail";
import { List } from "./list";
import { Pager } from "./pager";
import type { Machine, Row } from "./rows";
import "./board-v3.css";

/** The shift as the floor names it; the id where plant.yaml has one this list does not know. */
const SHIFT: Readonly<Record<string, string>> = { morning: "กะเช้า", afternoon: "กะบ่าย", night: "กะดึก" };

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
 * The shift lead's board (ADR-147, ADR-157): the piles on the left, one job on
 * the right, and on that job one question - send this person now, or lose this
 * many cars.
 *
 * Confirming is the one primary button; giving it to somebody else and setting it
 * aside with a reason are the other two answers (ADR-141, ADR-145). Held work is
 * released with a reason, set-aside work brought back. Nothing here ranks or
 * phrases anything: the queue is in the score's order and every sentence about a
 * job is the backend's (ADR-005, REQ-G-12).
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
        <NotYours home={homeFor(account.role)} what="หน้าใบงานเป็นของหัวหน้ากะ" />
      </Shell>
    );
  }
  const params = await searchParams;
  const tab = readTab(params.tab);
  const filter = readFilter(params.p);
  const view = params.view === "crew" ? "crew" : "list";

  const [round, waiting, active, finished, floor, crew] = await Promise.all([
    currentRound(),
    proposals(),
    activeWork(),
    finishedThisShift(),
    machines(),
    technicians().catch(() => null),
  ]);
  const tz = round.timezone;
  const now = new Date(round.at);

  // Most important first, by the score that ranked them; a tie goes by reference, as
  // it does on the technician's phone, so the two see one order (ADR-131).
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
    const base: Record<string, string | undefined> = { tab: params.tab, p: params.p, wo: params.wo, view: params.view, page: params.page, hpage: params.hpage };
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
  // The job this person is already offered above this one, so a second offer says so.
  const ahead = selected?.proposal
    ? queue.slice(0, queue.findIndex((one) => one.ref === selected.ref)).find((one) => one.assignees[0] === selected.proposal!.assignees[0])
    : undefined;
  const after = ahead ? (tickets.get(ahead.ref)?.machine_id ?? ahead.ref) : null;
  const chips: { label: string; value: Filter }[] = [
    { label: "ทั้งหมด", value: "all" },
    { label: "ด่วน", value: "urgent" },
    { label: "คาดการณ์", value: "predicted" },
    { label: "ตามรอบ PM", value: "pm" },
  ];

  return (
    <DeskShell account={account} current="/board" waiting={waiting.length}>
      <OfflineWatch />
      <KeepFresh />
      <p className="bd3-offline" role="status">
        {`ข้อมูลเมื่อ ${plantTime(round.at, tz)} · ระบบไม่ตอบ · ยังยืนยันงานไม่ได้จนกว่าจะเชื่อมต่อได้`}
      </p>
      <div className="bd3">
        <PageHeader
          title="ใบงาน"
          sub={`${shift} · อัปเดต ${plantTime(round.at, tz)}`}
        >
          <nav className="bd3-views" aria-label="มุมมอง">
            <Link href={href({ view: null })} aria-current={view === "list" ? "page" : undefined}>
              งาน
            </Link>
            <Link href={href({ view: "crew", wo: null })} aria-current={view === "crew" ? "page" : undefined}>
              ช่าง
            </Link>
          </nav>
          <Link className="btn" href="/report">
            <Plus size={16} aria-hidden="true" />
            แจ้งซ่อมเอง
          </Link>
        </PageHeader>

        <FirstVisit screen="board">ระบบเสนองานให้ช่างทุก 5 นาที แต่งานจะถึงมือช่างเมื่อคุณกดยืนยันเท่านั้น งานสำคัญที่สุดอยู่บนสุด</FirstVisit>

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
          <Crew rows={rows} crew={crew} round={round} />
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
                  href: href({ tab: key === "todo" ? null : key, wo: null, page: null, hpage: null }),
                  count: inTab(key).filter((row) => matches(filter, row.job)).length,
                  current: tab === key,
                }))}
              />
              {/* Filters earn their place on a long list only; one already set stays, so it can be cleared. */}
              {(inTab(tab).length > 8 || filter !== "all") && (
                <FilterChips
                  label="ตัวกรอง"
                  chips={chips.map((chip) => ({
                    label: chip.label,
                    href: href({ p: chip.value === "all" ? null : chip.value, wo: null, page: null, hpage: null }),
                    selected: filter === chip.value,
                  }))}
                />
              )}
              <List
                rows={listed.rows}
                tab={tab}
                waiting={queue.length}
                totals={Object.fromEntries((["proposal", "unassigned", "held", "aside"] as const).map((k) => [k, shown.filter((row) => row.kind === k).length]))}
                filtered={filter !== "all" && inTab(tab).length > 0}
                selected={selected?.ref}
                href={href}
                now={now}
              />
              {tab === "todo" && round.placed.length > 0 && (
                <p className="label">{`รอบถัดไป (ไม่เกิน 5 นาที) ระบบจะเสนออีก ${round.placed.length} งาน`}</p>
              )}
              <Pager what="งานรอ" paged={paged} param="page" href={href} />
              <Pager what="งานที่กันไว้และพักไว้" paged={heldPaged} param="hpage" href={href} />
            </section>
            {selected && (
              <Detail
                row={selected}
                after={after}
                crew={(crew ?? []).filter((one) => one.on_shift)}
                showSteps={params.pane === "playbook"}
                asking={params.do === "aside"}
                href={href}
                machine={selected.job ? floor.get(selected.job.machine_id) : undefined}
                tz={tz}
                now={now}
              />
            )}
          </div>
        )}
      </div>
    </DeskShell>
  );
}
