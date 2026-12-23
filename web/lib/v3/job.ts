/** The parts of a job a phone shows on their own page (ADR-161), and where a step stands. */
export type JobTab = "details" | "steps" | "history" | "talk";

export function readJobTab(value: string | undefined): JobTab {
  return value === "steps" || value === "history" || value === "talk" ? value : "details";
}

/** Where a step stands: done (the job has moved past it), the one to do now, or still ahead. */
export function stepState(n: number, reached: number | null | undefined, started: boolean): "done" | "current" | "todo" {
  const at = Math.max(reached ?? 1, 1);
  if (!started) return n === 1 ? "current" : "todo";
  return n < at ? "done" : n === at ? "current" : "todo";
}
