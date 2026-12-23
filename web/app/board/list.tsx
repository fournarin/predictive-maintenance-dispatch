import { CalendarClock, CircleCheck, MessageSquareText, OctagonAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { EmptyState, StatePill } from "@/app/ui/v3/parts";
import { OUTCOME } from "@/lib/display";
import { dueLabel, type BoardTab, type Kind } from "@/lib/v3/board";
import { priorityPill } from "@/lib/v3/status";
import type { Ticket } from "@/lib/work";

import { cars } from "./parts";
import { machineOf, people, titleOf, type Href, type Row } from "./rows";

export const GROUP: Readonly<Record<Kind, string>> = {
  proposal: "รอคุณตัดสินใจ",
  unassigned: "รอช่างว่าง",
  held: "ระบบกันไว้ก่อน",
  aside: "คุณพักไว้",
  active: "กำลังซ่อม",
  finished: "เสร็จแล้วในกะนี้",
};

/**
 * What kind of trouble a job is, as a shape before a colour (ISA-101, REQ-G-04):
 * over its limit, heading for it, somebody's report, or planned work.
 */
export function KindMark({ job, size = 20 }: { job: Ticket | null; size?: number }) {
  if (!job) return null;
  if (job.finding_kind === "predicted") return <TriangleAlert className="bd3-mark warn" size={size} role="img" aria-label="คาดการณ์" />;
  if (job.finding_kind === "detected") return <OctagonAlert className="bd3-mark danger" size={size} role="img" aria-label="เกินเกณฑ์แล้ว" />;
  if (job.origin === "scheduled") return <CalendarClock className="bd3-mark" size={size} role="img" aria-label="งานตามรอบ" />;
  return <MessageSquareText className="bd3-mark" size={size} role="img" aria-label="มีคนแจ้ง" />;
}

/** The list on the left: one line of what, one of where, and what waiting costs. */
export function List({
  rows,
  tab,
  waiting,
  totals,
  filtered,
  selected,
  href,
  now,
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
  href: Href;
  now: Date;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState>
        {filtered
          ? "ไม่มีงานที่ตรงกับตัวกรองนี้ ลองกด \u201cทั้งหมด\u201d"
          : tab === "todo"
            ? "ไม่มีงานรอคุณตัดสินใจ ระบบเสนองานใหม่ทุก 5 นาที เมื่อมีงานจะขึ้นที่นี่"
            : tab === "active"
              ? "ไม่มีงานที่กำลังซ่อมอยู่ตอนนี้"
              : "ยังไม่มีงานที่ปิดในกะนี้"}
      </EmptyState>
    );
  }
  const groups: Kind[] = tab === "todo" ? ["proposal", "unassigned", "held", "aside"] : tab === "active" ? ["active"] : ["finished"];
  return (
    <div className="bd3-groups">
      {tab === "todo" && waiting === 0 && <p className="label bd3-none">ไม่มีงานรอคุณตัดสินใจ</p>}
      {groups.map((kind) => {
        const mine = rows.filter((row) => row.kind === kind);
        if (mine.length === 0) return null;
        return (
          <section key={kind} aria-label={GROUP[kind]} className="bd3-group">
            <h2 className="bd3-group-h">
              {GROUP[kind]} <span className="mono">{totals[kind] ?? mine.length}</span>
            </h2>
            <ul>
              {mine.map((row) => (
                <li key={`${row.kind}-${row.ref}`}>
                  <Card row={row} selected={row.ref === selected} href={href} now={now} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Card({ row, selected, href, now }: { row: Row; selected: boolean; href: Href; now: Date }) {
  const job = row.job;
  const lost = row.proposal ? cars(row.proposal) : null;
  const names = people(row);
  const due = job && row.kind !== "finished" ? dueLabel(job, now) : null;
  return (
    <Link href={href({ wo: row.ref, pane: null, do: null })} className={selected ? "bd3-card selected" : "bd3-card"} aria-current={selected ? "true" : undefined}>
      {row.kind === "finished" ? <CircleCheck className="bd3-mark ok" size={20} aria-hidden="true" /> : <KindMark job={job} />}
      <span className="bd3-card-main">
        <span className="bd3-card-title">{titleOf(row)}</span>
        <span className="label">
          {job?.station_name && `${job.station_name} · `}
          <span className="mono">{machineOf(row)}</span>
        </span>
        <span className="bd3-card-foot">
          {job && row.kind !== "finished" && <StatePill value={priorityPill(job)} />}
          {due && <span className="label">{due}</span>}
          {row.kind === "active" && (
            <span className="label">{[names.join(", "), progress(job)].filter(Boolean).join(" · ")}</span>
          )}
          {row.finished && (
            <span className="label">{`${OUTCOME[row.finished.outcome] ?? row.finished.outcome} · ${row.finished.closed_when} · ${names.join(", ")}`}</span>
          )}
        </span>
        {row.why && <span className="label bd3-card-why">{row.why}</span>}
      </span>
      {lost !== null && lost > 0 && (
        <span className="bd3-card-cost">
          <b className="mono">{lost}</b>
          <span className="label">คัน ถ้ารอ</span>
        </span>
      )}
    </Link>
  );
}

/** Where the technician has got to, from the record; nothing before the first step is reached. */
export function progress(job: Ticket | null): string | null {
  if (!job) return null;
  if (job.status === "assigned") return "ยังไม่เริ่ม";
  if (job.status === "handed_over") return "ส่งต่อ รอคนรับ";
  if (job.steps.length === 0) return "เริ่มแล้ว";
  return `ขั้น ${job.step_reached ?? 1}/${job.steps.length}`;
}
