import { useMemo, useRef, useState } from "react";
import type { Forecast } from "../engine/forecast";
import { CREW, DAY, FAULTS, PLANT, PREPARE, machineName, nameOf, pauses, shiftStart } from "../engine/plant";
import { curve, tech, type Choice, type Visit } from "../engine/plan";
import type { Risk, World } from "../engine/world";
import { clock, type Lang, type Words } from "./words";

const SPAN = 600;

/** The spread of a forecast as a smooth hill: where it is high, the machine is most likely to stop. */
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

/** Everybody else's time, as far as one machine is concerned. */
export const othersOf = (w: World, r: Risk): Visit[] => [...w.booked.filter((v) => v.id !== r.id), ...w.risks.flatMap((o) => (o.id !== r.id && !o.visit && o.advice ? [o.advice] : []))];

export type Mode = "machine" | "person";
type Props = {
  world: World;
  width: number;
  /** The most rows there is room for. */
  most: number;
  mode: Mode;
  /** The line that is looked at, or -1: the others step back. */
  line: number;
  lang: Lang;
  words: Words;
  onPick: (machine: number) => void;
  onMove: (r: Risk, v: Visit) => void;
};

const pads = (width: number) => (width < 760 ? { l: 62, r: 20 } : { l: 126, r: 40 });
export const ROW = 32;
export const TOP = 30;
export const BELOW = 24;
/** Rows the timeline shows, so that the page knows how much room it takes. */
export const rowsOf = (w: World, mode: Mode, most: number) => (mode === "person" ? CREW.length : Math.max(3, Math.min(most, w.risks.length + w.down.length)));

/** The next ten hours: when the plant rests, when each machine is likely to stop, and who gets there first. */
export function Timeline({ world, width, most, mode, line, lang, words, onPick, onMove }: Props) {
  const { now, risks } = world;
  const phone = width < 760;
  const pad = pads(width);
  const from = now;
  const to = now + (phone ? 420 : SPAN);
  const x = (t: number) => pad.l + ((t - from) / (to - from)) * (width - pad.l - pad.r);
  const back = (px: number) => from + ((px - pad.l) / (width - pad.l - pad.r)) * (to - from);
  const count = rowsOf(world, mode, most);
  const height = TOP + count * ROW + BELOW;
  const rests = pauses(from, to);
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; to: Choice; all: Choice[] } | null>(null);
  const every = phone ? 120 : 60;
  const ticks: number[] = [];
  for (let h = Math.ceil((from + 15) / every) * every; h < to - 10; h += every) ticks.push(h);
  // What stands still comes first: it stays on the page until it runs again.
  const down = world.down.slice(0, count);
  const rows = risks.slice(0, count - down.length);
  const hills = useMemo(() => rows.map((r) => hill(r.forecast, x, from, to, 0, ROW - 9)), [world, width]);
  const apart = (m: number) => (line >= 0 && PLANT[m]!.line !== line ? " apart" : "");
  const wide = (a: number, minutes: number) => Math.max(4, x(Math.min(to, a + minutes)) - x(Math.max(from, a)));
  const nearest = (all: Choice[], t: number) => all.reduce<Choice | null>((a, b) => (!a || Math.abs(b.start - t) < Math.abs(a.start - t) ? b : a), null);

  return (
    <svg ref={svg} className="timeline" width={width} height={height} role="group" aria-label={mode === "machine" ? words.byMachine : words.byPerson}>
      <defs>
        <linearGradient id="ember" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb27a" />
          <stop offset=".45" stopColor="#ff5a1f" />
          <stop offset="1" stopColor="#ff3d0a" stopOpacity=".12" />
        </linearGradient>
      </defs>
      {rests.map((p) => {
        const a = Math.max(x(p.from), pad.l), b = Math.min(x(p.to), width - pad.r);
        return (
          <g key={p.from} className="rest">
            <rect x={a} y={TOP - 6} width={Math.max(2, b - a)} height={count * ROW + 6} rx={3} />
            <text x={a} y={14}>{words.pause[p.why]}</text>
          </g>
        );
      })}
      {ticks.map((t) => <g key={t} className="tick"><text x={x(t)} y={height - 5} textAnchor="middle">{clock(t)}</text></g>)}

      {mode === "machine" && down.map((d, i) => {
        const y = TOP + i * ROW + ROW - 6;
        return (
          <g key={`d${d.id}`} className={`row down${apart(d.machine)}`}>
            <rect className="hit" x={0} y={y - ROW + 6} width={width} height={ROW} onClick={() => onPick(d.machine)} />
            <text className="name" x={phone ? 20 : 40} y={y - 5}>{machineName(d.machine)}</text>
            <line x1={pad.l} x2={width - pad.r} y1={y} y2={y} />
            <rect className={d.tripped ? "broken" : "mending"} x={pad.l} y={y - 21} width={wide(now, d.to - now)} height={16} rx={4} />
            <text x={pad.l + wide(now, d.to - now) + 8} y={y - 8}>{nameOf(d.who, now, lang)} {clock(d.to)}</text>
          </g>
        );
      })}
      {mode === "machine" && rows.map((r, k) => {
        const i = k + down.length;
        const y = TOP + i * ROW + ROW - 6;
        const v = r.visit ?? r.advice;
        const held = drag?.id === r.id ? drag.to : null;
        const start = held?.start ?? v?.start;
        const w = v && start !== undefined ? wide(start, v.minutes) : 0;
        const late = start !== undefined && x(start) + w > width - pad.r - 130;
        return (
          <g key={r.id} className={`row${apart(r.machine)}`}>
            <rect className="hit" x={0} y={y - ROW + 6} width={width} height={ROW} onClick={() => onPick(r.machine)} />
            <text className="name" x={phone ? 20 : 40} y={y - 5}>{machineName(r.machine)}</text>
            <line x1={pad.l} x2={width - pad.r} y1={y} y2={y} />
            <path d={hills[k]} transform={`translate(0 ${y})`} fill="url(#ember)" />
            {v && start !== undefined && start < to && (
              <g
                className={`visit${r.visit ? " agreed" : ""}${held ? " held" : ""}`}
                transform={`translate(${x(Math.max(now, start))} ${y - 21})`}
                onPointerDown={(e) => {
                  if (r.visit && r.visit.start - PREPARE <= now) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const all = curve(r, tech(v.who), now, othersOf(world, r), to - now);
                  const at = nearest(all, v.start);
                  if (at) setDrag({ id: r.id, to: at, all });
                }}
                onPointerMove={(e) => {
                  if (drag?.id !== r.id) return;
                  const at = nearest(drag.all, back(e.clientX - svg.current!.getBoundingClientRect().left - 10));
                  if (at) setDrag({ ...drag, to: at });
                }}
                onPointerUp={() => {
                  if (drag && drag.to.start !== v.start) onMove(r, drag.to);
                  else onPick(r.machine);
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
              >
                <rect className="grip" x={-8} y={-7} width={w + 16} height={30} />
                <rect width={w} height={16} rx={4} />
                <text x={late ? -8 : w + 8} y={13} textAnchor={late ? "end" : "start"}>
                  {nameOf(v.who, start, lang)}{held || !phone ? ` ${clock(start)}` : ""}{held ? `, ${words.cars(held.cost)}` : ""}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {mode === "person" && CREW.map((c, i) => {
        const y = TOP + i * ROW + ROW - 6;
        const mine = [...world.booked.filter((v) => v.who === c.id).map((v) => ({ v, sent: true })), ...risks.flatMap((r) => (!r.visit && r.advice?.who === c.id ? [{ v: r.advice as Visit, sent: false }] : []))];
        const small = world.work.given.filter((e) => e.who === c.id);
        const change = shiftStart(now) + DAY / 3;
        return (
          <g key={c.id} className="row">
            <text className="name" x={phone ? 20 : 40} y={y - 5}>{nameOf(c.id, now, lang)}</text>
            <line x1={pad.l} x2={width - pad.r} y1={y} y2={y} />
            {change < to - 60 && <text className="next" x={x(change) + 6} y={y - 5}>{nameOf(c.id, change, lang)}</text>}
            {small.map((e) => (
              <g key={e.id} className="errand" onClick={() => onPick(e.machine)}>
                <rect x={x(Math.max(now, e.start))} y={y - 15} width={wide(e.start, e.minutes) - 2} height={8} rx={2}><title>{`${words.chore[e.chore.what]} ${machineName(e.machine)}, ${clock(e.start)}`}</title></rect>
              </g>
            ))}
            {mine.filter(({ v }) => v.start < to).map(({ v, sent }) => (
              <g key={v.id} className={`visit still${sent ? " agreed" : ""}`} transform={`translate(${x(Math.max(now, v.start))} ${y - 21})`} onClick={() => onPick(v.machine)}>
                <rect width={wide(v.start, v.minutes)} height={18} rx={4} />
                {wide(v.start, v.minutes) > 34 ? <text className="in" x={wide(v.start, v.minutes) / 2} y={13.5} textAnchor="middle">{machineName(v.machine)}</text> : <text x={wide(v.start, v.minutes) + 6} y={13.5}>{machineName(v.machine)}</text>}
              </g>
            ))}
          </g>
        );
      })}
      <line className="now" x1={pad.l} x2={pad.l} y1={TOP - 6} y2={height - BELOW + 2} />
    </svg>
  );
}

const AFTER = 480;

/** One machine's reading: what it has done, where it is heading, and what each time to go would cost. */
export function Reading({ world, risk, series, width, height, words, onPlace }: { world: World; risk: Risk; series: { t: number[]; y: number[] }; width: number; height: number; words: Words; onPlace: (v: Visit) => void }) {
  const now = world.now;
  const phone = width < 760;
  const pad = pads(width);
  const f = FAULTS[risk.kind];
  // On a wide page the words stand to the left, so the drawing starts beside them.
  const L = phone ? 20 : 480, R = phone ? 20 : pad.r;
  const from = now - (phone ? 120 : 200), to = now + (phone ? 360 : AFTER);
  const costH = 54;
  const top = 34, bottom = height - costH - 34;
  const x = (t: number) => L + ((t - from) / (to - from)) * (width - L - R);
  const low = Math.min(...series.y) - f.noise * 4;
  const y = (v: number) => bottom - ((v - low) / (f.limit * 1.06 - low)) * (bottom - top);
  const v = risk.visit ?? risk.advice;
  const who = v?.who ?? CREW[0]!.id;
  const fixed = !!risk.visit && risk.visit.start - PREPARE <= now;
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
  const costs = useMemo(() => curve(risk, tech(who), now, othersOf(world, risk), to - now), [risk, who, world, to - now]);
  const most = Math.max(20, ...costs.map((c) => c.cost));
  const cy = (c: number) => height - 26 - (c / most) * (costH - 8);
  const line = costs.map((c, i) => `${i && c.start - costs[i - 1]!.start <= 5 ? "L" : "M"}${x(c.start).toFixed(1)},${cy(c.cost).toFixed(1)}`).join("");
  const near = (px: number) => costs.reduce<(typeof costs)[number] | null>((a, b) => (!a || Math.abs(x(b.start) - px) < Math.abs(x(a.start) - px) ? b : a), null);
  const shown = hover === null ? null : near(hover);
  const ticks: number[] = [];
  const every = phone ? 120 : 60;
  for (let h = Math.ceil((from + 10) / every) * every; h < to - 10; h += every) ticks.push(h);
  const flip = shown && x(shown.start) > width - 330;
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
        if (step) (e.preventDefault(), setHover(x(((shown ?? v)?.start ?? now) + step)));
        if (e.key === "Enter" && shown && !fixed) onPlace(shown);
      }}
      onClick={() => shown && !fixed && onPlace(shown)}
    >
      <defs>
        <clipPath id="plot"><rect x={L} y={top - 8} width={width - L - R} height={bottom - top + 8} /></clipPath>
        <linearGradient id="fan" x1="0" x2="1"><stop offset="0" stopColor="#ff5a1f" stopOpacity=".5" /><stop offset="1" stopColor="#ff5a1f" stopOpacity=".12" /></linearGradient>
      </defs>
      {pauses(now, to).map((p) => (
        <g key={p.from} className="rest">
          <rect x={x(Math.max(now, p.from))} y={top - 8} width={x(Math.min(to, p.to)) - x(Math.max(now, p.from))} height={height - top - 16} rx={3} />
          {x(Math.max(now, p.from)) < width - R - 40 && <text x={x(Math.max(now, p.from))} y={14}>{words.pause[p.why]}</text>}
        </g>
      ))}
      <text className="note" x={L} y={top + 2}>{words.reads[risk.kind]}</text>
      <line className="limit" x1={x(now)} x2={width - R} y1={y(f.limit)} y2={y(f.limit)} />
      <text className="limit" x={width - R} y={y(f.limit) - 7} textAnchor="end">{f.limit} {f.unit}, {words.limit.toLowerCase()}</text>
      <g clipPath="url(#plot)">
        <path d={band} fill="url(#fan)" />
        <path className="mid" d={mid.join("")} />
        <path className="trace" d={series.t.map((t, i) => (t < from ? "" : `${i && series.t[i - 1]! >= from ? "L" : "M"}${x(t).toFixed(1)},${y(series.y[i]!).toFixed(1)}`)).join("")} />
        <circle cx={x(now)} cy={y(risk.forecast.now)} r={4} fill="#fff" />
      </g>
      <text className="value" x={x(now) - 10} y={y(risk.forecast.now) - 12} textAnchor="end">{risk.forecast.now.toFixed(f.digits)} {f.unit}</text>
      <text className="note" x={phone ? x(now) + 8 : x(now) - 14} textAnchor={phone ? "start" : "end"} y={phone ? height - costH - 32 : height - 34}>{words.costLabel}</text>
      <path className="cost" d={line} />
      {v && (
        <g className={`visit still${risk.visit ? " agreed" : ""}`} transform={`translate(${x(Math.max(now, v.start))} ${height - 40})`}>
          <rect width={Math.max(4, x(v.start + v.minutes) - x(Math.max(now, v.start)))} height={14} rx={4} />
        </g>
      )}
      {shown && !fixed && (
        <g className="probe">
          <line x1={x(shown.start)} x2={x(shown.start)} y1={top} y2={height - 20} />
          <circle cx={x(shown.start)} cy={cy(shown.cost)} r={4} />
          <text x={x(shown.start) + (flip ? -10 : 10)} y={bottom + 4} textAnchor={flip ? "end" : "start"}>{clock(shown.start)}, {words.cars(shown.cost)}, {words.chance(shown.chance)}</text>
        </g>
      )}
      {ticks.map((t) => <g key={t} className="tick"><text x={x(t)} y={height - 4} textAnchor="middle">{clock(t)}</text></g>)}
      <line className="now" x1={x(now)} x2={x(now)} y1={top - 8} y2={height - 20} />
    </svg>
  );
}
