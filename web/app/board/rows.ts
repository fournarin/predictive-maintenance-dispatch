import type { Kind } from "@/lib/v3/board";
import type { Active, Finished, Proposal, Ticket } from "@/lib/work";
import type { Photo } from "@/app/ui/v3/parts";

import { what } from "./parts";

/** One job in one pile, with whatever the pile knows about it. */
export type Row = {
  kind: Kind;
  ref: string;
  job: Ticket | null;
  proposal?: Proposal;
  why?: string;
  active?: Active;
  finished?: Finished;
};

export type Machine = { machine_id: string; model: string; line_id: string; line_name?: string | null; seq: number; station_name: string | null; photo?: Photo | null };

export type Href = (change: Record<string, string | null>) => string;

export function titleOf(row: Row): string {
  return row.job ? what(row.job) : (row.finished?.reason ?? row.active?.reason ?? row.ref);
}

/** Who the job is with, or is offered to. */
export function people(row: Row): string[] {
  return row.proposal?.assignee_names ?? row.active?.assignee_names ?? row.finished?.by_names ?? [];
}

export function machineOf(row: Row): string {
  return row.job?.machine_id ?? row.active?.machine_id ?? row.finished?.machine_id ?? "";
}
