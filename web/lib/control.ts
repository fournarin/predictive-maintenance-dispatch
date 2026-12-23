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
