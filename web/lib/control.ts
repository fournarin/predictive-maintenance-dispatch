/** The floor and the shift as the control room draws them; shapes mirror src/pdm/api/control.py. */
import { callApi } from "@/lib/api";

export type MachineState = "normal" | "predicted" | "over_threshold" | "reported";

export type MachineMark = {
  machine_id: string;
  model: string;
  state: MachineState;
  severity: "low" | "medium" | "high" | "critical" | null;
  order_ref: string | null;
  order_status: string | null;
  title: string | null;
  at_it: string[];
  /** Who it has been sent to and has not started. */
  sent_to: string[];
};

export type FloorStation = {
  station_id: string;
  seq: number;
  name: string | null;
  buffer_units: number;
  bottleneck: boolean;
  machines: MachineMark[];
};

export type FloorLine = {
  line_id: string;
  name: string | null;
  takt_seconds: number;
  carries: "underbody" | "body" | "closures" | null;
  /** The station of another line this one delivers into. */
  feeds: string | null;
  stations: FloorStation[];
};

export type Stretch = {
  ref: string;
  machine_id: string;
  title: string;
  state: "done" | "now" | "held" | "offered";
  started_at: string | null;
  ended_at: string | null;
  estimated_minutes: number;
  /** How far a running one has got, and of how many steps. */
  step?: number | null;
  steps?: number;
  /** About how many minutes of a running one are left, as the round counts them; null when nothing says. */
  left_minutes?: number | null;
};

export type PersonOnShift = { user: string; name: string; skills: string[]; stretches: Stretch[] };

export type Floor = {
  at: string;
  timezone: string;
  shift_id: string | null;
  shift_starts_at: string | null;
  shift_ends_at: string | null;
  lines: FloorLine[];
  people: PersonOnShift[];
};

export async function floor(): Promise<Floor> {
  const response = await callApi("/overview/floor");
  if (!response.ok) throw new Error(`GET /overview/floor answered ${response.status}`);
  return (await response.json()) as Floor;
}

/** Where every machine stands, for any role: no orders and nobody's name (`/line/plan`). */
export type PlanLine = {
  line_id: string;
  name: string | null;
  carries: FloorLine["carries"];
  stations: { station_id: string; seq: number; name: string | null; buffer_units: number; bottleneck: boolean; machines: { machine_id: string; model: string; state: MachineState }[] }[];
};

/** Null when it cannot be read: the job page says where to go in words either way. */
export async function linePlan(): Promise<PlanLine[] | null> {
  try {
    const response = await callApi("/line/plan");
    return response.ok ? ((await response.json()) as { lines: PlanLine[] }).lines : null;
  } catch {
    return null;
  }
}
