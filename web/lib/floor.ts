/**
 * The machine page and the crew list, read from the API (PLAN M9, ADR-147).
 * Shapes mirror src/pdm/api/floor.py; nothing here computes a figure.
 */
import { callApi } from "@/lib/api";
import type { StepReading } from "@/lib/work";

export type Photo = { src: string; credit: string; sample: boolean };

export type MachineOnTheFloor = {
  machine_id: string;
  model: string;
  station_id: string;
  line_id: string;
  seq: number;
  station_name: string | null;
  photo?: Photo | null;
};

export type Watched = {
  rule_id: string;
  component: string;
  title: string | null;
  metric_name: string;
  metric_title: string | null;
  comparison: string;
  threshold: number;
  severity: "low" | "medium" | "high" | "critical";
  safety_critical: boolean;
  live: { kind: "detected" | "predicted"; severity: string; detected_at: string; value: number | null; eta: string | null } | null;
};

export type OrderLine = {
  ref: string;
  title: string;
  status: string;
  severity: "low" | "medium" | "high" | "critical";
  origin: "condition" | "scheduled" | "manual";
  finding_kind: "detected" | "predicted" | null;
};

export type PastLine = { ref: string; title: string; closed_at: string; outcome: string; minutes: number; by: string[]; note: string | null };
export type PmLine = { pm_task_ref: string; title: string | null; interval_hours: number; due_at: string; last_done_at: string | null };
export type ManualLine = { document_id: string; title: string; edition: string | null; filename: string };

/** A measured step's latest value on one of the machine's orders (ADR-148); out of spec is the server's judgement. */
export type MeasuredOnMachine = StepReading & { ref: string };

/** One bucket of kept readings: its start, and their mean or null if there were none (ADR-152). */
export type TrendPoint = { t: string; v: number | null };

export type Trend = {
  metric_name: string;
  metric_title: string | null;
  unit: string | null;
  comparison: string;
  threshold: number;
  points: TrendPoint[];
  eta: string | null;
  /** The same crossing on the readings' own clock, where the chart draws it (ADR-152). */
  eta_on_chart: string | null;
  eta_confidence_minutes: number | null;
  /** When the newest reading was taken; absent from an older API. */
  last_at?: string | null;
  /** When the readings went past the limit, while they still are. */
  past_since?: string | null;
};

export type MachineDetail = {
  machine: MachineOnTheFloor;
  components: string[];
  watched: Watched[];
  open: OrderLine[];
  history: PastLine[];
  // The latest value of each measured step on this machine's orders, newest first (ADR-148).
  readings?: MeasuredOnMachine[];
  // Each watched quantity's kept readings (ADR-152); absent from an older API.
  trends?: Trend[];
  pm: PmLine[];
  manuals: ManualLine[];
};

export type Holding = {
  ref: string;
  title: string;
  status: string;
  machine_id: string;
  step_reached: number | null;
  steps: number;
  working_since: string | null;
};

export type TechnicianView = { user: string; name: string; skills: string[]; on_shift: boolean; holding: Holding[]; proposed: number };

/** One machine, or null when the layout has no such machine. */
export async function machineDetail(id: string): Promise<MachineDetail | null> {
  const response = await callApi(`/machines/${encodeURIComponent(id)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GET /machines/${id} answered ${response.status}`);
  return (await response.json()) as MachineDetail;
}

export async function machines(): Promise<MachineOnTheFloor[]> {
  const response = await callApi("/machines");
  if (!response.ok) throw new Error(`GET /machines answered ${response.status}`);
  return (await response.json()) as MachineOnTheFloor[];
}

export async function technicians(): Promise<TechnicianView[]> {
  const response = await callApi("/technicians");
  if (!response.ok) throw new Error(`GET /technicians answered ${response.status}`);
  return (await response.json()) as TechnicianView[];
}
