import type { Proposal, Ticket } from "@/lib/work";

/**
 * The job by what is wrong; its machine code stands on its own line (ADR-140
 * item 3: names first). The backend's title leads with the code; the reason
 * stands in for a ticket written before titles existed.
 */
export function what(job: Ticket): string {
  const title = job.title || job.reason;
  return title.startsWith(`${job.machine_id} `) ? title.slice(job.machine_id.length + 1) : title;
}

/** Cars lost if it waits, as the round counted them (ADR-021, ADR-141); null where the layout cannot say. */
export function cars(one: Proposal): number | null {
  return one.downtime_units === null || one.downtime_units === undefined ? null : Math.round(one.downtime_units);
}
