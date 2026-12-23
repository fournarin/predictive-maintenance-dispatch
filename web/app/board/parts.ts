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

/** Cars the line does not build if the machine stops for this repair (ADR-021, ADR-157); null where the layout cannot say. */
export function cars(one: Proposal): number | null {
  return one.cars_lost === null || one.cars_lost === undefined ? null : Math.round(one.cars_lost);
}
