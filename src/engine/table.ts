import type { Forecast } from "./forecast.ts";
import { forecast, isWarning } from "./forecast.ts";

/** Somebody's own readings: a pasted or dropped table, whatever the separator, the decimal mark or the order of the date. */
export type Table = {
  names: string[];
  /** Minutes, always rising. Null when the file has no time in it. */
  time: number[] | null;
  /** The time is a bare number and nothing says what it counts, so it was taken for minutes. */
  unsure: boolean;
  columns: number[][];
};

/** Cells of a table with quotes, doubled quotes and line breaks inside them. */
function cells(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const end = () => (row.push(cell.trim()), (cell = ""));
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') (cell += '"'), i++;
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") (quoted = true), (cell = "");
    else if (c === sep) end();
    else if (c === "\n") (end(), rows.push(row), (row = []));
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) (end(), rows.push(row));
  return rows.filter((r) => r.some((c) => c !== ""));
}

/** How a column writes its numbers: whether a comma is the decimal mark. */
function commas(col: string[], sep: string): boolean {
  if (sep === "," && !col.some((c) => c.includes(","))) return false;
  if (col.some((c) => /,\d{3}(,\d{3})*\.\d/.test(c) || /^\d{1,3}(,\d{3}){2,}$/.test(c))) return false;
  if (col.some((c) => /,\d{1,2}\D*$|,\d{4,}|^[-+]?0,\d/.test(c))) return true;
  return sep === ";" && col.some((c) => /,\d{3}/.test(c));
}
const number = (s: string, comma: boolean): number => {
  const v = s.replace(/[\s\u00a0\u202f']/g, "");
  const m = /^([-+]?(?:\d[\d.,]*|[.,]\d+)(?:e[-+]?\d+)?)([a-z%\u00b0\u00b5\u0e00-\u0e7f][^\d]*)?$/i.exec(v);
  if (!m) return NaN;
  const n = comma ? m[1]!.replace(/\./g, "").replace(",", ".") : m[1]!.replace(/,/g, "");
  return Number(n);
};

const CLOCK = /(\d{1,2}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?\s*([ap]\.?m\.?)?/i;
const clockOf = (s: string): number => {
  const m = CLOCK.exec(s);
  if (!m) return NaN;
  const h = m[4] ? (Number(m[1]) % 12) + (/^p/i.test(m[4]) ? 12 : 0) : Number(m[1]);
  return h * 60 + Number(m[2]) + Number((m[3] ?? "0").replace(",", ".")) / 60;
};
const DATE = /^\s*(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?=$|[T\s,])/;
/** Read as written, whatever the time zone of the browser. Thai years count from 543 years earlier. */
const day = (s: string, dayFirst: boolean): number => {
  const m = DATE.exec(s);
  if (!m) return NaN;
  let [y, mo, d] = m[1]!.length === 4 ? [+m[1]!, +m[2]!, +m[3]!] : dayFirst ? [+m[3]!, +m[2]!, +m[1]!] : [+m[3]!, +m[1]!, +m[2]!];
  if (y < 100) y += 2000;
  if (y > 2400) y -= 543;
  return mo < 1 || mo > 12 || d < 1 || d > 31 ? NaN : Date.UTC(y, mo - 1, d) / 60000;
};
const steps = (t: number[]) => t.slice(1).map((v, i) => v - t[i]!).filter(Number.isFinite);
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? NaN;
/** How far a column wanders in all: the right order of day and month is the one that wanders least. */
const wander = (t: number[]) => (t.every(Number.isFinite) ? steps(t).reduce((a, b) => a + Math.abs(b), 0) : Infinity);

const COUNTS: [RegExp, number][] = [
  [/\bms\b|milli/i, 1 / 60000],
  [/\bmin|นาที/i, 1],
  [/\bs\b|\bsec|วินาที/i, 1 / 60],
  [/\bh\b|\bhrs?\b|\bhours?\b|ชั่วโมง|ชม/i, 60],
  [/\bdays?\b|\bd\b|วันที่|วัน/i, 1440],
];
const TIMELY = /time|date|stamp|เวลา|วัน/i;

/** The time of every row in minutes, and which columns it took. */
function timeOf(cols: string[][], names: string[]): { time: number[]; used: number[]; unsure: boolean } | null {
  const enough = (v: number[]) => v.filter(Number.isFinite).length > v.length * 0.9;
  const full = (test: RegExp, c: string[]) => c.filter((x) => test.test(x)).length > c.length * 0.9;
  for (let k = 0; k < Math.min(cols.length, 4); k++) {
    const c = cols[k]!;
    if (full(DATE, c)) {
      const [a, b] = [true, false].map((first) => c.map((s) => day(s, first)));
      const days = wander(a!) <= wander(b!) || !b!.every(Number.isFinite) && enough(a!) ? a! : b!;
      const inside = c.map((s) => clockOf(s.replace(DATE, "")));
      if (enough(inside)) return { time: days.map((d, i) => d + inside[i]!), used: [k], unsure: false };
      const beside = [k + 1, k - 1].find((j) => cols[j] && full(/^\s*\d{1,2}:\d{2}/, cols[j]!));
      return beside === undefined ? { time: days, used: [k], unsure: false } : { time: days.map((d, i) => d + clockOf(cols[beside]![i]!)), used: [k, beside], unsure: false };
    }
    if (full(/^\s*\d{1,2}:\d{2}/, c) && !(cols[k + 1] && full(DATE, cols[k + 1]!))) {
      // Only a clock: past midnight it goes on into the next day.
      let add = 0;
      const t = c.map(clockOf);
      const back = middle(steps(t)) < 0 ? -1 : 1;
      return { time: t.map((v, i) => (i && (v - t[i - 1]!) * back < -720 ? (add += 1440 * back) : 0, v + add)), used: [k], unsure: false };
    }
  }
  if (cols.length < 2) return null;
  const v = cols[0]!.map((s) => number(s, commas(cols[0]!, ";")));
  if (!v.every(Number.isFinite)) return null;
  const st = steps(v);
  if (!(st.every((d) => d >= 0) || st.every((d) => d <= 0)) || st.every((d) => d === 0)) return null;
  const top = Math.max(v[0]!, v.at(-1)!), name = names[0]!;
  const per = top > 1e17 ? 1 / 6e10 : top > 1e14 ? 1 / 6e7 : top > 1e11 ? 1 / 60000 : top > 1e9 ? 1 / 60 : TIMELY.test(name) && top > 30000 && top < 80000 ? 1440 : COUNTS.find(([r]) => r.test(name))?.[1];
  return { time: v.map((x) => x * (per ?? 1)), used: [0], unsure: per === undefined };
}

export function readTable(text: string): Table | null {
  const clean = text.replace(/^\uFEFF/, "").replace(/^sep=.\r?\n/i, "");
  const head = clean.split(/\r?\n/, 30).filter((l) => l.trim()).slice(1);
  if (!head.length) return null;
  // The separator that cuts most lines into the same number of cells.
  const sep = ["\t", ";", ",", "|"].find((s) => head.filter((l) => l.includes(s)).length > head.length * 0.8) ?? ",";
  const rows = cells(clean, sep);
  const wide = middle(rows.slice(0, 200).map((r) => r.length));
  const plain = (c: string) => c === "" || Number.isFinite(number(c, false)) || Number.isFinite(number(c, true)) || DATE.test(c) || /^\d{1,2}:\d{2}/.test(c);
  // Machines like to write a few lines about themselves first: the table begins where the rows are whole and hold numbers.
  const start = rows.findIndex((r, i) => r.length >= wide && r.some((c) => c !== "" && plain(c)) && (rows[i + 1]?.length ?? wide) >= wide && !(i === 0 && r.filter((c) => c !== "" && !plain(c)).length > r.filter((c) => c !== "" && plain(c)).length));
  if (start < 0) return null;
  const top = start > 0 && rows[start - 1]!.length >= wide ? rows[start - 1]! : null;
  const body = rows.slice(start).filter((r) => r.length >= wide);
  if (body.length < 20) return null;
  const raw = Array.from({ length: wide }, (_, k) => body.map((r) => r[k]!));
  const names = raw.map((_, k) => top?.[k] || `${k + 1}`);
  const when = timeOf(raw, names);
  const cols = raw.map((c, k) => (when?.used.includes(k) ? [] : ((m) => c.map((s) => number(s, m)))(commas(c, sep))));
  const keep = cols.map((_, k) => k).filter((k) => {
    const good = cols[k]!.filter(Number.isFinite);
    return good.length > body.length * 0.5 && !(when && /^(#|id|no\.?|nr\.?|index|row|ลำดับ.*)$/i.test(names[k]!));
  });
  if (!keep.length) return null;
  const all = { names: keep.map((k) => names[k]!), unsure: when?.unsure ?? false };
  if (!when) return { ...all, time: null, columns: keep.map((k) => cols[k]!) };

  // Oldest first, and rows that share a stamp spread over the time until the next one.
  const order = when.time.map((_, i) => i).filter((i) => Number.isFinite(when.time[i]!));
  if (middle(steps(when.time)) < 0 || when.time[order[0]!]! > when.time[order.at(-1)!]!) order.reverse();
  order.sort((a, b) => when.time[a]! - when.time[b]!);
  const time = order.map((i) => when.time[i]!);
  const beat = middle(steps(time).filter((d) => d > 0)) || 1;
  for (let i = 0; i < time.length; ) {
    let j = i;
    while (j < time.length && time[j] === time[i]) j++;
    const gap = Math.min(beat, (time[j] ?? Infinity) - time[i]!);
    for (let k = i + 1; k < j; k++) time[k] = time[i]! + (gap * (k - i)) / (j - i);
    i = j;
  }
  return { ...all, time, columns: keep.map((k) => order.map((i) => cols[k]![i]!)) };
}

/** The usual time between two readings. */
export const beatOf = (time: number[]) => middle(steps(time.slice(0, 5000)));

/** Whether the limit lies under the readings, so that the reading has to fall to get there. */
export const falls = (y: number[], limit: number): boolean => limit < middle(y.slice(0, Math.max(10, y.length >> 2)).filter(Number.isFinite));

/**
 * The forecaster looks at the last four hours of a reading taken every two
 * minutes. Readings on another beat are stretched to that and back again, and
 * a long file is averaged first, so that its last quarter is what counts.
 */
export function forecastAny(t: number[], y: number[], limit: number): { forecast: Forecast | null; warned: boolean } {
  const none = { forecast: null, warned: false };
  const ok = t.map((_, i) => i).filter((i) => Number.isFinite(t[i]) && Number.isFinite(y[i]));
  const each = Math.max(1, Math.floor(ok.length / 960));
  const pts: { t: number; y: number }[] = [];
  for (let i = ok.length; i > 0 && pts.length < 240; i -= each) {
    const part = ok.slice(Math.max(0, i - each), i);
    pts.unshift({ t: t[part.at(-1)!]!, y: part.reduce((a, k) => a + y[k]!, 0) / part.length });
  }
  if (pts.length < 20) return none;
  const end = pts.at(-1)!.t;
  const k = 240 / Math.max(1e-9, end - pts[0]!.t);
  const f = forecast({ t: pts.map((p) => (p.t - end) * k), y: pts.map((p) => p.y) }, limit, 0);
  if (!f) return none;
  return {
    warned: isWarning(f, 0),
    forecast: { ...f, draws: f.draws.map((d) => end + d / k), at: (x) => f.at((x - end) * k) },
  };
}
