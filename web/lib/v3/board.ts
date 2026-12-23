/**
 * The board's arithmetic, kept apart from the page so it is tested (PLAN M4):
 * which pile a job is in, which filter shows it, which page of a long list it
 * falls on, and what its state is called. No sentence about a job is written
 * here (REQ-G-12).
 */
import type { Tone } from "./status.ts";

export type Kind = "proposal" | "unassigned" | "held" | "aside" | "active" | "finished";
export type BoardTab = "todo" | "active" | "done";

export const TAB_OF: Readonly<Record<Kind, BoardTab>> = {
  proposal: "todo",
  unassigned: "todo",
  held: "todo",
  aside: "todo",
  active: "active",
  finished: "done",
};

export type Filter = "all" | "urgent" | "predicted" | "pm";

type Kindish = {
  severity: "low" | "medium" | "high" | "critical";
  finding_kind?: "detected" | "predicted" | null;
  origin?: "condition" | "scheduled" | "manual";
};

/** Whether a job is shown under a priority chip. Unknown ticket (null) shows only under "all". */
export function matches(filter: Filter, job: Kindish | null | undefined): boolean {
  if (filter === "all") return true;
  if (!job) return false;
  if (filter === "pm") return job.origin === "scheduled";
  if (filter === "predicted") return job.finding_kind === "predicted";
  return job.finding_kind !== "predicted" && job.origin !== "scheduled" && (job.severity === "high" || job.severity === "critical");
}

export function readFilter(value: string | undefined): Filter {
  return value === "urgent" || value === "predicted" || value === "pm" ? value : "all";
}

export function readTab(value: string | undefined): BoardTab {
  return value === "active" || value === "done" ? value : "todo";
}

/** Page size beyond which a list paginates (PLAN section 7.2). */
export const PAGE_SIZE = 50;

export function paginate<T>(rows: readonly T[], asked: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const n = Number.isInteger(asked) && asked >= 1 && asked <= pages ? asked : 1;
  const from = (n - 1) * size;
  return { rows: rows.slice(from, from + size), page: n, pages, from: rows.length ? from + 1 : 0, to: Math.min(from + size, rows.length), total: rows.length };
}

/**
 * A job's state in one pill, and what the lead may do about it in one line. The
 * lead's own moves are confirm, give to somebody else and set aside; starting
 * and closing are the technician's, from the phone. The board used to draw all
 * four as equal buttons, two of which a lead could never press (ADR-157).
 */
export function stateOf(kind: Kind, status?: string): { label: string; tone: Tone; note: string | null } {
  switch (kind) {
    case "proposal":
      return { label: "รอคุณตัดสินใจ", tone: "neutral", note: null };
    case "unassigned":
      return { label: "รอช่างว่าง", tone: "neutral", note: "ระบบจะเสนอเองเมื่อมีช่างที่รับได้" };
    case "held":
      return { label: "ระบบกันไว้ก่อน", tone: "warn", note: null };
    case "aside":
      return { label: "คุณพักไว้", tone: "warn", note: null };
    case "finished":
      return { label: "เสร็จแล้ว", tone: "ok", note: null };
    case "active":
      if (status === "in_progress") return { label: "กำลังซ่อม", tone: "primary", note: "ช่างปิดงานเองจากมือถือ" };
      if (status === "handed_over") return { label: "ส่งต่อ รอคนรับ", tone: "warn", note: "รอช่างคนถัดไปกดเริ่มจากมือถือ" };
      return { label: "มอบหมายแล้ว", tone: "neutral", note: "รอช่างกดเริ่มจากมือถือ" };
  }
}

/** How far ahead, as a person would say it: minutes under two hours, else whole hours. */
export function ahead(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes < 120 ? `${minutes} นาที` : `${Math.round(minutes / 60)} ชม.`;
}

/** "เกินเกณฑ์แล้ว" for a fault, "อีกราว 13 ชม." for a forecast; null when nothing says when. */
export function dueLabel(job: Kindish & { eta?: string | null }, now: Date): string | null {
  if (job.finding_kind === "detected") return "เกินเกณฑ์แล้ว";
  if (job.finding_kind === "predicted" && job.eta) {
    const left = Date.parse(job.eta) - now.getTime();
    return left <= 0 ? "เลยเวลาที่คาด" : `อีกราว ${ahead(left)}`;
  }
  return null;
}
