/**
 * State to colour, fixed (DESIGN-SYSTEM 2, REQ-G-04): one table, so a work
 * order reads the same on every screen. Labels are the existing strings where
 * a screen already had one (board/page.tsx, display.ts).
 */
export type Tone = "neutral" | "danger" | "warn" | "primary" | "ok" | "pm";

export type Pill = { label: string; tone: Tone };

const ORDER_STATUS: Readonly<Record<string, Pill>> = {
  proposed: { label: "รอยืนยัน", tone: "neutral" },
  queued: { label: "รอจัดคิว", tone: "neutral" },
  assigned: { label: "มอบหมายแล้ว", tone: "neutral" },
  in_progress: { label: "กำลังทำ", tone: "primary" },
  handed_over: { label: "ส่งต่อรอคนรับ", tone: "warn" },
  held: { label: "พักไว้", tone: "warn" },
  closed: { label: "เสร็จ", tone: "ok" },
  cancelled: { label: "ยกเลิก", tone: "neutral" },
};

/** A work order's state as a pill; an unknown state shows its code, never a guess. */
export function statusPill(status: string): Pill {
  return ORDER_STATUS[status] ?? { label: status, tone: "neutral" };
}

export type Severity = "low" | "medium" | "high" | "critical";

/**
 * Priority as a pill. A predicted job is amber whatever its severity: a
 * machine not yet wrong is never dressed as one that is (ADR-020, display.ts).
 * Scheduled work is the muted PM blue.
 */
export function priorityPill(one: {
  severity: Severity;
  finding_kind?: "detected" | "predicted" | null;
  origin?: "condition" | "scheduled" | "manual";
}): Pill {
  if (one.origin === "scheduled") return { label: "PM", tone: "pm" };
  const label = { critical: "วิกฤต", high: "ความสำคัญสูง", medium: "ความสำคัญกลาง", low: "ไม่เร่ง" }[one.severity];
  if (one.finding_kind === "predicted") return { label: `คาดการณ์ · ${label}`, tone: "warn" };
  if (one.severity === "critical" || one.severity === "high") return { label, tone: "danger" };
  return { label, tone: "neutral" };
}
