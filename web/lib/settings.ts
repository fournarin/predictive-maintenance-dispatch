/**
 * The configuration as the API loaded it, read-only (PHASE-2 item 4, ADR-151).
 * The shapes follow `GET /settings` in `src/pdm/api/settings.py`.
 */
import { callApi } from "@/lib/api";

export type ConfigFile = { name: string; text: string; sha256: string; as_loaded: boolean; readable: boolean };

export type Settings = {
  timezone: string;
  files: ConfigFile[];
  valid: boolean;
  problems: string[];
  machines: { machine_id: string; model: string; station_id: string; station_name: string | null; line_id: string }[];
  shifts: { shift_id: string; starts_at: string; ends_at: string }[];
  skills: { skill: string; name: string | null }[];
  rules: {
    rule_id: string;
    machine_model: string;
    component: string;
    metric: string;
    comparison: "above" | "below";
    threshold: number;
    for_seconds: number;
    severity: string;
    safety_critical: boolean;
  }[];
  measure_attempts: number;
  destination: string;
};

/** The three files, in the order the loader reads them, by the screen's path segment. */
export const SECTIONS = [
  { section: "plant", file: "plant.yaml", label: "ผังโรงงาน กะ และทักษะ" },
  { section: "rules", file: "rules.yaml", label: "กฎและเกณฑ์" },
  { section: "policy", file: "policy.yaml", label: "นโยบาย" },
] as const;

export type Section = (typeof SECTIONS)[number]["section"];

export function sectionOf(value: string): (typeof SECTIONS)[number] | undefined {
  return SECTIONS.find((one) => one.section === value);
}

export async function settings(): Promise<Settings> {
  const response = await callApi("/settings");
  if (!response.ok) throw new Error(`GET /settings answered ${response.status}`);
  return (await response.json()) as Settings;
}

/** What `POST /settings/{file}/check` answers about an edited file (ADR-154). */
export type DraftCheck = {
  name: string;
  valid: boolean;
  problems: string[];
  sha256: string;
  base_is_current: boolean;
  diff: string;
  changes: { path: string; before: string | null; after: string | null; safety: boolean }[];
};
