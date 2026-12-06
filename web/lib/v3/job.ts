/**
 * The technician's four status buttons (PLAN M5, DATA-MAP 2): open, hand over,
 * working, done, mapped to the transitions the API has. "Accept and start" is
 * one tap (ADR-093), so the job is either waiting to start or under way; a
 * button with no transition from there is disabled and says why, never hidden.
 */
import type { Tone } from "./status.ts";

export type JobSlot = {
  key: "open" | "hand" | "work" | "done";
  label: string;
  tone: Tone;
  current: boolean;
  disabledReason: string | null;
  /** What pressing it does: start the job (a form), or open the hand-over or close screen. */
  does?: "start" | "handover" | "close";
};

export function jobSlots(status: string): JobSlot[] {
  const started = status === "in_progress";
  return [
    { key: "open", label: "เปิด", tone: "neutral", current: !started, disabledReason: started ? "เริ่มงานแล้ว" : null },
    started
      ? { key: "hand", label: "ส่งต่อ", tone: "warn", current: false, disabledReason: null, does: "handover" }
      : { key: "hand", label: "ส่งต่อ", tone: "warn", current: false, disabledReason: "เริ่มงานก่อน จึงส่งต่อได้" },
    started
      ? { key: "work", label: "กำลังทำ", tone: "primary", current: true, disabledReason: null }
      : { key: "work", label: "กำลังทำ", tone: "primary", current: false, disabledReason: null, does: "start" },
    started
      ? { key: "done", label: "เสร็จ", tone: "ok", current: false, disabledReason: null, does: "close" }
      : { key: "done", label: "เสร็จ", tone: "ok", current: false, disabledReason: "เริ่มงานก่อน จึงปิดได้" },
  ];
}

export type JobTab = "details" | "steps" | "history";

export function readJobTab(value: string | undefined): JobTab {
  return value === "steps" || value === "history" ? value : "details";
}

/** Where a step stands: done (the job has moved past it), the one to do now, or still ahead. */
export function stepState(n: number, reached: number | null | undefined, started: boolean): "done" | "current" | "todo" {
  const at = Math.max(reached ?? 1, 1);
  if (!started) return n === 1 ? "current" : "todo";
  return n < at ? "done" : n === at ? "current" : "todo";
}
