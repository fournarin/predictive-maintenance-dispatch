import type { Forecast } from "./forecast.ts";
import { forecast, isWarning } from "./forecast.ts";

/** Somebody's own readings: a pasted or dropped table, whatever the separator. */
export type Table = { names: string[]; time: number[] | null; columns: number[][] };

const when = (s: string): number => {
  const v = s.trim().replace(/^"|"$/g, "");
  if (v === "") return NaN;
  if (!Number.isNaN(Number(v))) return Number(v);
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]) + Number(clock[3] ?? 0) / 60;
  const p = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(v);
  // Read as written, whatever the time zone of the browser.
  return p ? Date.UTC(+p[1]!, +p[2]! - 1, +p[3]!, +p[4]!, +p[5]!, +(p[6] ?? 0)) / 60000 : NaN;
};

export function readTable(text: string): Table | null {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const sep = ["\t", ";", ","].find((s) => lines[Math.min(2, lines.length - 1)]!.includes(s)) ?? ",";
  const rows = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
  const wide = rows[Math.min(2, rows.length - 1)]!.length;
  const headed = rows[0]!.some((c) => c !== "" && Number.isNaN(when(c)));
  const body = (headed ? rows.slice(1) : rows).filter((r) => r.length >= wide);
  const cols = Array.from({ length: wide }, (_, k) => body.map((r) => when(r[k]!)));
  const names = Array.from({ length: wide }, (_, k) => (headed && rows[0]![k]) || `${k + 1}`);
  const full = cols.map((c) => c.filter(Number.isFinite).length > body.length * 0.9);
  // Time is the first column that only ever goes up; anything else is a reading.
  const rises = (c: number[]) => c.every((v, i) => i === 0 || v > c[i - 1]!);
  const isTime = wide > 1 && full[0]! && rises(cols[0]!);
  const keep = cols.map((_, k) => k).filter((k) => full[k] && !(isTime && k === 0));
  if (!keep.length || body.length < 20) return null;
  return { names: keep.map((k) => names[k]!), time: isTime ? cols[0]! : null, columns: keep.map((k) => cols[k]!) };
}

/**
 * The forecaster looks at the last four hours of a reading taken every two
 * minutes. Readings on another beat are stretched to that and back again.
 */
export function forecastAny(t: number[], y: number[], limit: number): { forecast: Forecast | null; warned: boolean } {
  const ok = t.map((_, i) => i).filter((i) => Number.isFinite(t[i]) && Number.isFinite(y[i]));
  const last = ok.slice(-240);
  if (last.length < 20) return { forecast: null, warned: false };
  const end = t[last.at(-1)!]!;
  const k = 240 / Math.max(1e-9, end - t[last[0]!]!);
  const f = forecast({ t: last.map((i) => (t[i]! - end) * k), y: last.map((i) => y[i]!) }, limit, 0);
  if (!f) return { forecast: null, warned: false };
  return {
    warned: isWarning(f, 0),
    forecast: { ...f, draws: f.draws.map((d) => end + d / k), at: (x) => f.at((x - end) * k) },
  };
}
