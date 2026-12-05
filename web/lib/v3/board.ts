/**
 * The board's arithmetic, kept apart from the page so it is tested (PLAN M4):
 * which pile a job is in, which filter shows it, which page of a long list it
 * falls on, which of the four status buttons is lit and why the others cannot
 * be pressed. No sentence about a job is written here (REQ-G-12); the reasons
 * a button is disabled describe the button, not the job.
 */
import { when } from "./format.ts";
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

export type Slot = { key: string; label: string; tone: Tone; current: boolean; disabledReason: string | null; action?: "aside" };

/**
 * The four status buttons as a shift lead sees them (MaintainX; PLAN M4: real
 * transitions only). The lead's own transitions are confirm (the primary
 * button beside these) and setting aside; starting and closing are the
 * technician's, from the phone, so those two are disabled and say so.
 */
export function slots(kind: Kind, status?: string): Slot[] {
  const first: Slot = { key: "open", label: "รอยืนยัน", tone: "neutral", current: false, disabledReason: null };
  const hold: Slot = { key: "hold", label: "พักไว้", tone: "warn", current: false, disabledReason: null };
  const work: Slot = { key: "work", label: "กำลังซ่อม", tone: "primary", current: false, disabledReason: "ช่างกดเริ่มงานเองจากมือถือ" };
  const done: Slot = { key: "done", label: "เสร็จ", tone: "ok", current: false, disabledReason: "ช่างปิดงานเองจากมือถือ" };
  switch (kind) {
    case "proposal":
      return [{ ...first, current: true }, { ...hold, action: "aside" }, work, done];
    case "unassigned":
      return [
        { ...first, label: "รอช่างว่าง", current: true },
        { ...hold, disabledReason: "ยังไม่มีข้อเสนอให้พัก" },
        work,
        done,
      ];
    case "held":
      return [{ ...first, disabledReason: "ระบบยังไม่เสนอ ปล่อยงานได้ด้านล่าง" }, { ...hold, label: "ระบบกันไว้", current: true }, work, done];
    case "aside":
      return [{ ...first, disabledReason: "นำกลับมาก่อน ระบบจึงจะเสนอใหม่" }, { ...hold, label: "คุณพักไว้", current: true }, work, done];
    case "finished":
      return [{ ...first, disabledReason: "ปิดงานแล้ว" }, { ...hold, disabledReason: "ปิดงานแล้ว" }, { ...work, disabledReason: "ปิดงานแล้ว" }, { ...done, current: true }];
    case "active": {
      const taken = "ยืนยันแล้ว";
      if (status === "in_progress") return [{ ...first, label: "มอบหมายแล้ว", disabledReason: taken }, { ...hold, disabledReason: "ช่างส่งต่องานเองจากมือถือ" }, { ...work, current: true }, done];
      if (status === "handed_over") return [{ ...first, label: "มอบหมายแล้ว", disabledReason: taken }, { ...hold, label: "ส่งต่อรอคนรับ", current: true }, work, done];
      return [{ ...first, label: "มอบหมายแล้ว", current: true }, { ...hold, disabledReason: "ช่างส่งต่องานเองจากมือถือ" }, work, done];
    }
  }
}

/** "ตอนนี้" for a fault already over its threshold, "ก่อน 16:20" for a forecast; null when nothing says when. */
export function dueLabel(job: Kindish & { eta?: string | null }, timezone: string, now: Date): string | null {
  if (job.finding_kind === "detected") return "ตอนนี้";
  if (job.finding_kind === "predicted" && job.eta) {
    return Date.parse(job.eta) <= now.getTime() ? "เลยเวลาที่คาด" : `ก่อน ${when(job.eta, timezone, now)}`;
  }
  return null;
}
