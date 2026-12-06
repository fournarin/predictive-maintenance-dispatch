/**
 * A technician's state in one word, from the record only (DATA-MAP 7): working
 * when a stretch of work is open, holding work otherwise, free when they hold
 * nothing, off shift when the roster does not have them now. There is no break
 * record, so no "on a break" (PLAN: leave it out).
 */
import type { Tone } from "./status.ts";

export type CrewState = "working" | "holding" | "free" | "off";

export function crewState(one: { on_shift: boolean; holding: { working_since: string | null }[] }): CrewState {
  if (one.holding.some((job) => job.working_since !== null)) return "working";
  if (one.holding.length > 0) return "holding";
  return one.on_shift ? "free" : "off";
}

export const CREW_PILL: Readonly<Record<CrewState, { label: string; tone: Tone }>> = {
  working: { label: "กำลังทำ", tone: "primary" },
  holding: { label: "มีงานค้าง", tone: "warn" },
  free: { label: "ว่าง", tone: "ok" },
  off: { label: "ไม่อยู่กะนี้", tone: "neutral" },
};

/**
 * "every 8,000 h" read as a person would: hours under two days, days under ten
 * weeks, else weeks. The cut-offs are display choices only (no source to cite):
 * they change the unit a PM interval is written in, never the interval.
 */
export function intervalText(hours: number): string {
  if (hours < 48) return `ทุก ${fmt(hours)} ชม.`;
  if (hours < 24 * 70) return `ทุก ${fmt(hours / 24)} วัน`;
  return `ทุก ${fmt(hours / (24 * 7))} สัปดาห์`;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(1);
}
