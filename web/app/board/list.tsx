import { CircleCheck } from "lucide-react";
import Link from "next/link";

import { howLong } from "@/app/overview/ask";
import { OUTCOME } from "@/lib/display";
import type { BoardTab, Kind } from "@/lib/v3/board";
import type { Ticket } from "@/lib/work";

import { cars } from "./parts";
import { machineOf, people, titleOf, type Href, type Row } from "./rows";

const GROUP: Readonly<Record<Kind, string>> = {
  proposal: "รอคุณตัดสินใจ",
  unassigned: "รอช่างว่าง",
  held: "ระบบกันไว้ก่อน",
  aside: "คุณพักไว้",
  active: "กำลังซ่อม",
  finished: "เสร็จแล้วในกะนี้",
};

/**
 * What kind of trouble a job is, as the floor draws it (ISA-101, REQ-G-04): over
 * its limit, heading for it, or in somebody's words. Work on a schedule has none.
 */
const kindOf = (job: Ticket | null) => (job?.finding_kind === "predicted" ? "predicted" : job?.finding_kind === "detected" ? "over_threshold" : job?.origin === "scheduled" ? "planned" : "reported");

/** The piles, in the order the lead answers them: what is wrong, where and since when, and what a stop would cost. */
export function List({
  rows,
  tab,
  totals,
  filtered,
  selected,
  href,
  now,
  ends,
  timezone,
}: {
  rows: Row[];
  tab: BoardTab;
  /** Each pile's length across pages, for its heading. */
  totals: Partial<Record<Kind, number>>;
  /** A filter is hiding rows this tab has. */
  filtered: boolean;
  selected: string | undefined;
  href: Href;
  now: number;
  ends: string | null;
  timezone: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="label bd-none">
        {filtered
          ? "ไม่มีงานที่ตรงกับตัวกรองนี้"
          : tab === "todo"
            ? "ไม่มีงานรอคุณตัดสินใจ งานใหม่จะขึ้นที่นี่เอง"
            : tab === "active"
              ? "ไม่มีงานที่กำลังซ่อมอยู่ตอนนี้"
              : "ยังไม่มีงานที่ปิดในกะนี้"}
      </p>
    );
  }
  const groups: Kind[] = tab === "todo" ? ["proposal", "unassigned", "held", "aside"] : tab === "active" ? ["active"] : ["finished"];
  const present = groups.filter((kind) => rows.some((row) => row.kind === kind));
  return present.map((kind) => (
    <section key={kind} aria-label={GROUP[kind]} className="bd-group">
      {/* A tab with one pile has said its name already. */}
      <h2 className={tab === "todo" && (present.length > 1 || kind !== "proposal") ? undefined : "sr-only"}>{`${GROUP[kind]} ${totals[kind] ?? ""}`}</h2>
      <ol className="ctl-queue">
        {rows
          .filter((row) => row.kind === kind)
          .map((row) => (
            <li key={`${row.kind}-${row.ref}`}>
              <Item row={row} selected={row.ref === selected} href={href} now={now} ends={ends} timezone={timezone} />
            </li>
          ))}
      </ol>
    </section>
  ));
}

function Item({ row, selected, href, now, ends, timezone }: { row: Row; selected: boolean; href: Href; now: number; ends: string | null; timezone: string }) {
  const { job } = row;
  const lost = row.proposal ? cars(row.proposal) : null;
  const names = people(row).join(" และ ");
  const says = row.finished
    ? [OUTCOME[row.finished.outcome] ?? row.finished.outcome, row.finished.closed_when, names]
    : row.kind === "active"
      ? [names, progress(job)]
      : row.why
        ? [row.why]
        : [job && howLong(job, now, ends, timezone)];
  return (
    <Link href={href({ wo: row.ref, do: null })} aria-current={selected ? "true" : undefined}>
      {row.finished ? <CircleCheck className="bd-done" size={16} aria-hidden="true" /> : <span className={`ctl-dot ${kindOf(job)}`} aria-hidden="true" />}
      <span className="ctl-queue-t">
        {titleOf(row)}
        <span className="label">{[machineOf(row), ...says].filter(Boolean).join(" · ")}</span>
      </span>
      {lost !== null && lost > 0 && (
        <span className="ctl-queue-n">
          <b>{lost}</b>
          <span className="label">คัน</span>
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
