import { LINES, pauses, runningMinutes, shiftStart } from "../engine/plant";
import type { World } from "../engine/world";
import { clock, type Words } from "./words";

/** The manager's question: how many cars today, and where did the others go. */
export function Manager({ w, t, onLine }: { w: World; t: Words; onLine: (l: number) => void }) {
  const end = w.output.at(-1)!;
  const from = shiftStart(w.now);
  const full = runningMinutes(from, from + 480);
  const made = w.output.filter((o) => o.t <= w.now).at(-1)!.made;
  const most = Math.max(1, ...w.lines.map((l) => l.cars));
  const saved = end.planned - end.nobody;
  return (
    <>
      <h2>{t.man.head(end.planned)}</h2>
      <p>{t.man.of(made, full)} {saved > 0 ? t.man.saved(t.cars(saved)) : t.man.evens}</p>
      <div className="where">
        <h3>{t.man.where}</h3>
        {w.lines.every((l) => l.cars === 0) ? (
          <p className="small">{t.man.none}</p>
        ) : (
          w.lines.map((l, i) => (
            <button key={LINES[i]!.id} onClick={() => onLine(i)}>
              <span>{t.line[LINES[i]!.id]}</span>
              <i style={{ width: `${(l.cars / most) * 100}%` }} />
              <b>{l.cars}</b>
            </button>
          ))
        )}
      </div>
    </>
  );
}

/** Cars out of the plant over the shift: so far, and the two ways it can go on. */
export function Output({ w, width, height, t }: { w: World; width: number; height: number; t: Words }) {
  const phone = width < 760;
  const L = phone ? 20 : 480, R = phone ? 20 : 170, top = 26, bottom = height - 30;
  const o = w.output, from = o[0]!.t, to = o.at(-1)!.t;
  const most = Math.max(...o.map((p) => p.planned), 1);
  const x = (v: number) => L + ((v - from) / (to - from)) * (width - L - R);
  const y = (v: number) => bottom - (v / most) * (bottom - top);
  const path = (get: (p: (typeof o)[number]) => number, keep: (p: (typeof o)[number]) => boolean) => o.filter(keep).map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(get(p)).toFixed(1)}`).join("");
  const ahead = o.filter((p) => p.t >= w.now - 10);
  const gap = `${ahead.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.planned).toFixed(1)}`).join("")}${[...ahead].reverse().map((p) => `L${x(p.t).toFixed(1)},${y(p.nobody).toFixed(1)}`).join("")}Z`;
  const last = o.at(-1)!;
  const apart = Math.max(0, 34 - (y(last.nobody) - y(last.planned)));
  const ticks: number[] = [];
  for (let h = Math.ceil((from + 5) / 60) * 60; h <= to; h += width < 1100 ? 120 : 60) ticks.push(h);
  return (
    <svg className="timeline output" width={width} height={height} role="img" aria-label={`${t.man.chart}: ${t.man.plan} ${last.planned}, ${t.man.nobody} ${last.nobody}`}>
      {pauses(from, to).map((p) => (
        <g key={p.from} className="rest">
          <rect x={x(Math.max(from, p.from))} y={top - 6} width={x(Math.min(to, p.to)) - x(Math.max(from, p.from))} height={bottom - top + 6} rx={3} />
        </g>
      ))}
      <text className="note" x={L} y={14}>{t.man.chart}</text>
      <path className="gap" d={gap} />
      <path className="nobody" d={path((p) => p.nobody, (p) => p.t >= w.now - 10)} />
      <path className="ahead" d={path((p) => p.planned, (p) => p.t >= w.now - 10)} />
      <path className="made" d={path((p) => p.planned, (p) => p.t <= w.now)} />
      <circle cx={x(w.now)} cy={y(o.filter((p) => p.t <= w.now).at(-1)!.planned)} r={4} fill="#fff" />
      <g className="ends" transform={phone ? `translate(${width - R} ${bottom - 44})` : `translate(${width - R + 14} 0)`} textAnchor={phone ? "end" : "start"}>
        <text className="strong" y={phone ? 0 : y(last.planned) + 5 - apart / 2}>{last.planned} <tspan>{t.man.plan}</tspan></text>
        <text y={phone ? 20 : y(last.nobody) + 5 + apart / 2}>{last.nobody} <tspan>{t.man.nobody}</tspan></text>
      </g>
      {ticks.map((k) => <g key={k} className="tick"><text x={x(k)} y={height - 8} textAnchor="middle">{clock(k)}</text></g>)}
    </svg>
  );
}
