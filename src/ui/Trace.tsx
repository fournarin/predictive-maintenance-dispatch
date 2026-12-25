import { useId } from "react";
import type { Forecast } from "../engine/forecast";

type Props = {
  t: number[];
  y: number[];
  limit: number;
  unit: string;
  digits?: number;
  now: number;
  from: number;
  to: number;
  forecast: Forecast | null;
  /** When it really got there, if that is known. */
  truth?: number | null;
  /** Readings after `now`, drawn faintly once there is something to compare with. */
  after?: boolean;
  /** Where the drawing starts, when words stand beside it. */
  left?: number;
  width: number;
  height: number;
  ticks: { at: number; text: string }[];
  words: { limit: string; truth?: string };
};

/** The lowest and the highest of every pixel, so that nothing sharp gets lost. */
function thin(t: number[], y: number[], from: number, to: number, width: number): number[] {
  const at = new Map<number, [number, number]>();
  for (let i = 0; i < t.length; i++) {
    if (t[i]! < from || t[i]! > to || !Number.isFinite(y[i])) continue;
    const k = Math.floor(((t[i]! - from) / (to - from)) * width);
    const p = at.get(k);
    if (!p) at.set(k, [i, i]);
    else if (y[i]! < y[p[0]]!) p[0] = i;
    else if (y[i]! > y[p[1]]!) p[1] = i;
  }
  return [...new Set([...at.values()].flatMap(([a, b]) => (a < b ? [a, b] : [b, a])))];
}

/** A reading, its limit, and where it is heading. */
export function Trace({ t, y, limit, unit, digits = 1, now, from, to, forecast, truth, after, left = 20, width, height, ticks, words }: Props) {
  const id = useId();
  const L = left, R = 20, top = 30, bottom = height - 28;
  const seen = y.filter((v, i) => t[i]! <= now && t[i]! >= from && Number.isFinite(v));
  // One by one: a long file is more than a function takes as arguments.
  const least = seen.reduce((a, b) => Math.min(a, b), limit), most = seen.reduce((a, b) => Math.max(a, b), limit);
  const room = most - least || 1;
  const under = limit === least;
  const low = least - room * (under ? 0.08 : 0.12), cap = under ? most + room * 0.12 : Math.max(limit + room * 0.08, most);
  const X = (v: number) => L + ((v - from) / (to - from)) * (width - L - R);
  const Y = (v: number) => bottom - ((Math.min(cap, Math.max(low, v)) - low) / (cap - low)) * (bottom - top);
  const line = (keep: (x: number) => boolean) => {
    let pen = "M";
    let d = "";
    const all = t.length > 4 * width ? thin(t, y, from, to, width) : t.map((_, i) => i);
    for (const i of all) {
      if (!keep(t[i]!) || t[i]! < from || t[i]! > to) continue;
      if (!Number.isFinite(y[i])) { pen = "M"; continue; }
      d += `${pen}${X(t[i]!).toFixed(1)},${Y(y[i]!).toFixed(1)}`;
      pen = "L";
    }
    return d;
  };
  const fan: [number, number, number, number][] = [];
  if (forecast) for (let i = 0; i <= 60; i++) fan.push([now + ((to - now) * i) / 60, ...forecast.at(now + ((to - now) * i) / 60)]);
  const lastY = seen.at(-1);
  // The cone starts at the reading itself, not at the smoothed curve beside it.
  if (fan.length && lastY !== undefined) fan[0] = [now, lastY, lastY, lastY];
  const band = fan.length ? [...fan.map(([a, b]) => [a, b]), ...[...fan].reverse().map(([a, , , b]) => [a, b])].map(([a, b], i) => `${i ? "L" : "M"}${X(a!).toFixed(1)},${Y(b!).toFixed(1)}`).join("") + "Z" : "";
  const mid = fan.filter(([, , b]) => b < cap && b > low).map(([a, , b], i) => `${i ? "L" : "M"}${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join("");
  return (
    <svg className="timeline trace-plot" width={width} height={height} aria-hidden>
      <defs><linearGradient id={id} x1="0" x2="1"><stop offset="0" stopColor="#ff5a1f" stopOpacity=".55" /><stop offset="1" stopColor="#ff5a1f" stopOpacity=".12" /></linearGradient></defs>
      <line className="limit-line" x1={L} x2={width - R} y1={Y(limit)} y2={Y(limit)} />
      <text className="limit" x={L} y={Y(limit) - 8}>{limit} {unit} {words.limit}</text>
      {truth != null && truth <= to && (
        <g className="truth">
          <line x1={X(truth)} x2={X(truth)} y1={top - 8} y2={bottom} />
          <text x={X(truth) + (X(truth) > width - 160 ? -8 : 8)} textAnchor={X(truth) > width - 160 ? "end" : "start"} y={top - 14 + 8}>{words.truth}</text>
        </g>
      )}
      {band && <path d={band} fill={`url(#${id})`} />}
      {mid && <path className="mid" d={mid} />}
      {after && <path className="later" d={line((v) => v >= now)} />}
      <path className="trace" d={line((v) => v <= now)} />
      {lastY !== undefined && (
        <>
          <circle cx={X(now)} cy={Y(lastY)} r={4} fill="#fff" />
          <text className="value" x={X(now) + (X(now) < 110 ? 10 : -10)} y={Y(lastY) - 14} textAnchor={X(now) < 110 ? "start" : "end"}>{lastY.toFixed(digits)} {unit}</text>
        </>
      )}
      {ticks.map((k) => <g key={k.at} className="tick"><text x={X(k.at)} y={height - 6} textAnchor="middle">{k.text}</text></g>)}
    </svg>
  );
}
