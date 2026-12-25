import { useMemo, useRef, useState } from "react";
import type { Forecast } from "../engine/forecast";
import { CREW, FAULTS, PREPARE, pauses, machineName } from "../engine/plant";
import { curve, tech, type Visit } from "../engine/plan";
import type { Risk, World } from "../engine/world";
import { clock, type Lang, type Words } from "./words";

const SPAN = 600;

/** The spread of a forecast as a smooth hill: where it is high, the robot is most likely to stop. */
function hill(f: Forecast, x: (t: number) => number, from: number, to: number, base: number, tall: number) {
  const step = 6;
  const wide = 9;
  const counts = new Array<number>(Math.ceil((to - from) / step) + 1).fill(0);
  for (const d of f.draws) {
    if (d > to + 60) continue;
    const c = (d - from) / step;
    for (let i = Math.max(0, Math.floor(c - 9)); i <= Math.min(counts.length - 1, c + 9); i++) counts[i]! += Math.exp(-(((i - c) * step) ** 2) / (2 * wide * wide));
  }
  const top = Math.max(...counts, f.draws.length * 0.08);
  const pts = counts.map((c, i) => [x(from + i * step), base - (c / top) * tall] as const);
  let d = `M${pts[0]![0].toFixed(1)},${base}`;
  for (const [px, py] of pts) d += `L${px.toFixed(1)},${py.toFixed(1)}`;
  return `${d}L${pts.at(-1)![0].toFixed(1)},${base}Z`;
}

type Props = {
  world: World;
  width: number;
  watching: number;
  lang: Lang;
  words: Words;
  onPick: (machine: number) => void;
  onMove: (r: Risk, v: Visit) => void;
};

const PAD_L = 74;
const PAD_R = 28;
const ROW = 30;
const TOP = 30;

/** The next ten hours: when the line rests, when each robot is likely to stop, and who gets there first. */
export function Timeline({ world, width, watching, lang, words, onPick, onMove }: Props) {
  const { now, risks } = world;
  const from = now;
  const to = now + SPAN;
  const x = (t: number) => PAD_L + ((t - from) / (to - from)) * (width - PAD_L - PAD_R);
  const back = (px: number) => from + ((px - PAD_L) / (width - PAD_L - PAD_R)) * (to - from);
  const rows = risks.slice(0, 5);
  const height = TOP + Math.max(3, rows.length) * ROW + 22;
  const rests = pauses(from, to);
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; start: number } | null>(null);
  const ticks: number[] = [];
  const every = width < 760 ? 120 : 60;
  for (let h = Math.ceil(from / every) * every; h < to - 10; h += every) ticks.push(h);
  const hills = useMemo(() => rows.map((r) => hill(r.forecast, x, from, to, 0, ROW - 7)), [world, width]);

  const free = (r: Risk, who: string) => curve(r, tech(who), now, [...world.risks.flatMap((o) => (o.id !== r.id && (o.visit ?? o.advice) ? [(o.visit ?? o.advice)!] : []))], SPAN);

  return (
    <svg ref={svg} className="timeline" width={width} height={height} role="group" aria-label={words.now}>
      <defs>
        <linearGradient id="ember" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb27a" />
          <stop offset=".45" stopColor="#ff5a1f" />
          <stop offset="1" stopColor="#ff3d0a" stopOpacity=".12" />
        </linearGradient>
      </defs>
      {rests.map((p) => {
        const a = Math.max(x(p.from), PAD_L), b = Math.min(x(p.to), width - PAD_R);
        return (
          <g key={p.from} className="rest">
            <rect x={a} y={TOP - 6} width={Math.max(2, b - a)} height={height - TOP - 16} rx={3} />
            <text x={a} y={14}>{words.pause[p.why]}</text>
          </g>
        );
      })}
      {ticks.map((t) => (
        <g key={t} className="tick">
          <text x={x(t)} y={height - 4} textAnchor="middle">{clock(t)}</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const y = TOP + i * ROW + ROW - 6;
        const v = r.visit ?? r.advice;
        const start = drag?.id === r.id ? drag.start : v?.start;
        return (
          <g key={r.id} className={`row${watching === r.machine ? " on" : watching >= 0 ? " off" : ""}`}>
            <rect className="hit" x={0} y={y - ROW + 6} width={width} height={ROW} onClick={() => onPick(r.machine)} />
            <text className="name" x={22} y={y - 4}>{machineName(r.machine)}</text>
            <line x1={PAD_L} x2={width - PAD_R} y1={y} y2={y} />
            <path d={hills[i]} transform={`translate(0 ${y})`} fill="url(#ember)" />
            {v && start !== undefined && start < to && (
              <g
                className={`visit${r.visit ? " agreed" : ""}`}
                transform={`translate(${x(start)} ${y - 21})`}
                onPointerDown={(e) => {
                  if (r.visit && r.visit.start <= now) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ id: r.id, start: v.start });
                }}
                onPointerMove={(e) => {
                  if (drag?.id !== r.id) return;
                  const px = e.clientX - svg.current!.getBoundingClientRect().left - 10;
                  setDrag({ id: r.id, start: Math.max(now + PREPARE, Math.min(to - 60, Math.round(back(px) / 5) * 5)) });
                }}
                onPointerUp={() => {
                  if (drag && drag.start !== v.start) {
                    const all = free(r, v.who);
                    const near = all.reduce<(typeof all)[number] | null>((a, b) => (!a || Math.abs(b.start - drag.start) < Math.abs(a.start - drag.start) ? b : a), null);
                    if (near) onMove(r, near);
                  } else onPick(r.machine);
                  setDrag(null);
                }}
              >
                <rect className="grip" x={-8} y={-7} width={Math.max(4, x(start + v.minutes) - x(start)) + 16} height={30} />
                <rect width={Math.max(4, x(start + v.minutes) - x(start))} height={16} rx={4} />
                <text x={Math.max(4, x(start + v.minutes) - x(start)) + 7} y={12}>{tech(v.who).name[lang]}{drag?.id === r.id ? ` ${clock(drag.start)}` : ""}</text>
              </g>
            )}
          </g>
        );
      })}
      <line className="now" x1={PAD_L} x2={PAD_L} y1={TOP - 6} y2={height - 20} />
    </svg>
  );
}

const BEFORE = 240;
const AFTER = 480;

/** One robot's reading: what it has done, where it is heading, and what each time to go would cost. */
export function Reading({ world, risk, series, width, height, words, onPlace }: { world: World; risk: Risk; series: { t: number[]; y: number[] }; width: number; height: number; words: Words; onPlace: (v: Visit) => void }) {
  const now = world.now;
  const f = FAULTS[risk.kind];
  const from = now - BEFORE, to = now + AFTER;
  const costH = 54;
  const top = 34, bottom = height - costH - 34;
  const x = (t: number) => PAD_L + ((t - from) / (to - from)) * (width - PAD_L - PAD_R);
  const low = Math.min(...series.y) - f.noise * 4;
  const y = (v: number) => bottom - ((v - low) / (f.limit * 1.06 - low)) * (bottom - top);
  const v = risk.visit ?? risk.advice;
  const who = v?.who ?? CREW[0]!.id;
  const [hover, setHover] = useState<number | null>(null);
  const fan = useMemo(() => {
    const ts: number[] = [];
    for (let t = now; t <= to; t += 8) ts.push(t);
    return ts.map((t) => [t, ...risk.forecast.at(t)] as const);
  }, [risk, now]);
  const cap = f.limit * 1.06;
  const band = [...fan.map(([t, a]) => [t, a]), ...[...fan].reverse().map(([t, , , c]) => [t, c])].map(([t, q], i) => `${i ? "L" : "M"}${x(t!).toFixed(1)},${y(Math.min(cap, Math.max(low, q!))).toFixed(1)}`).join("") + "Z";
  const mid: string[] = [];
  for (const [t, , b] of fan) {
    if (b > cap) break;
    mid.push(`${mid.length ? "L" : "M"}${x(t).toFixed(1)},${y(b).toFixed(1)}`);
  }
  const costs = useMemo(() => curve(risk, tech(who), now, world.risks.flatMap((o) => (o.id !== risk.id && (o.visit ?? o.advice) ? [(o.visit ?? o.advice)!] : [])), AFTER), [risk, who, world]);
  const most = Math.max(20, ...costs.map((c) => c.cost));
  const cy = (c: number) => height - 26 - (c / most) * (costH - 8);
  const line = costs.map((c, i) => `${i && c.start - costs[i - 1]!.start <= 5 ? "L" : "M"}${x(c.start).toFixed(1)},${cy(c.cost).toFixed(1)}`).join("");
  const near = (px: number) => costs.reduce<(typeof costs)[number] | null>((a, b) => (!a || Math.abs(x(b.start) - px) < Math.abs(x(a.start) - px) ? b : a), null);
  const shown = hover === null ? null : near(hover);
  const ticks: number[] = [];
  const every = width < 760 ? 180 : 60;
  for (let h = Math.ceil(from / every) * every; h < to - 10; h += every) ticks.push(h);
  return (
    <svg
      className="timeline reading"
      width={width}
      height={height}
      onPointerMove={(e) => setHover(e.clientX - e.currentTarget.getBoundingClientRect().left)}
      onPointerLeave={() => setHover(null)}
      tabIndex={0}
      role="slider"
      aria-label={words.costLabel}
      aria-valuenow={Math.round((shown ?? v)?.start ?? now)}
      aria-valuetext={shown ? `${clock(shown.start)}, ${words.cars(shown.cost)}` : v ? clock(v.start) : ""}
      onBlur={() => setHover(null)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -5, ArrowRight: 5, PageDown: -30, PageUp: 30 }[e.key];
        if (step) (e.preventDefault(), setHover(x((shown ?? v)!.start + step)));
        if (e.key === "Enter" && shown && !(risk.visit && risk.visit.start <= now)) onPlace(shown);
      }}
      onClick={() => shown && !(risk.visit && risk.visit.start <= now) && onPlace(shown)}
    >
      <defs>
        <clipPath id="plot"><rect x={PAD_L} y={top - 8} width={width - PAD_L - PAD_R} height={bottom - top + 8} /></clipPath>
        <linearGradient id="fan" x1="0" x2="1"><stop offset="0" stopColor="#ff5a1f" stopOpacity=".5" /><stop offset="1" stopColor="#ff5a1f" stopOpacity=".12" /></linearGradient>
      </defs>
      {pauses(now, to).map((p) => (
        <g key={p.from} className="rest">
          <rect x={x(Math.max(from, p.from))} y={top - 8} width={x(Math.min(to, p.to)) - x(Math.max(from, p.from))} height={height - top - 16} rx={3} />
          {<text x={x(p.from)} y={14}>{words.pause[p.why]}</text>}
        </g>
      ))}
      <text className="note" x={Math.max(20, x(from))} y={top + 2}>{words.reads[risk.kind]}</text>
      <line className="limit" x1={x(now)} x2={width - PAD_R} y1={y(f.limit)} y2={y(f.limit)} />
      <text className="limit" x={width - PAD_R} y={y(f.limit) - 7} textAnchor="end">{f.limit} {f.unit} · {words.limit}</text>
      <g clipPath="url(#plot)">
        <path d={band} fill="url(#fan)" />
        <path className="mid" d={mid.join("")} />
        <path className="trace" d={series.t.map((t, i) => `${i ? "L" : "M"}${x(t).toFixed(1)},${y(series.y[i]!).toFixed(1)}`).join("")} />
        <circle cx={x(now)} cy={y(risk.forecast.now)} r={4} fill="#fff" />
      </g>
      <text className="value" x={x(now) - 10} y={y(risk.forecast.now) - 12} textAnchor="end">{risk.forecast.now.toFixed(f.digits)} {f.unit}</text>
      <text className="note" x={x(now) + 10} y={height - costH - 32}>{words.costLabel}</text>
      <path className="cost" d={line} />
      {v && (
        <g className={`visit${risk.visit ? " agreed" : ""}`} transform={`translate(${x(v.start)} ${height - 40})`}>
          <rect width={Math.max(4, x(v.start + v.minutes) - x(v.start))} height={14} rx={4} />
        </g>
      )}
      {shown && (
        <g className="probe">
          <line x1={x(shown.start)} x2={x(shown.start)} y1={top} y2={height - 20} />
          <circle cx={x(shown.start)} cy={cy(shown.cost)} r={4} />
          <text x={x(shown.start) + 8} y={cy(shown.cost) - 8}>{clock(shown.start)} · {words.cars(shown.cost)}</text>
        </g>
      )}
      {ticks.map((t) => <g key={t} className="tick"><text x={x(t)} y={height - 4} textAnchor="middle">{clock(t)}</text></g>)}
      <line className="now" x1={x(now)} x2={x(now)} y1={top - 8} y2={height - 20} />
    </svg>
  );
}
