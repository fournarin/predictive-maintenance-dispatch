import { useMemo, useRef, useState } from "react";
import bearings from "../../data/bearings.json";
import { quantile } from "../engine/forecast";
import { beatOf, falls, forecastAny, readTable, type Table } from "../engine/table";
import { PROOF } from "./proofWords";
import { useWide } from "./size";
import { Trace } from "./Trace";
import type { Lang, Words } from "./words";

const neat = (v: number) => (Math.abs(v) >= 100 ? Math.round(v) : Number(v.toPrecision(2)));
const UNITS = [1 / 60, 1, 60, 1440];

/** Somebody else's readings, put through the same forecaster. */
export function Own({ lang, t }: { lang: Lang; t: Words }) {
  const p = PROOF[lang];
  const [table, setTable] = useState<Table | null>(null);
  const [col, setCol] = useState(0);
  const [limit, setLimit] = useState("");
  const [every, setEvery] = useState("1");
  const [unit, setUnit] = useState(1);
  const [guessed, setGuessed] = useState(false);
  const [bad, setBad] = useState(false);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [box, width] = useWide();

  const suggest = (y: number[]) => {
    const good = y.filter(Number.isFinite);
    const top = good.reduce((a, b) => Math.max(a, b), -Infinity), low = good.reduce((a, b) => Math.min(a, b), Infinity);
    // Which way it has been going lately says on which side the limit is.
    const n = Math.max(5, good.length >> 3), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const drops = mean(good.slice(-n)) < mean(good.slice(0, n)) - (top - low) * 0.25;
    setLimit(String(neat(drops ? low - (top - low) * 0.4 : top + (top - low) * 0.6)));
    setGuessed(true);
  };
  const take = (text: string) => {
    const got = readTable(text);
    setBad(!got);
    setTable(got);
    if (got) (setCol(0), setUnit(1), suggest(got.columns[0]!));
  };
  const sample = () => {
    const b = bearings.find((x) => x.name === "1-3")!;
    const y = b.rms.slice(0, 520);
    setTable({ names: [lang === "th" ? "แรงสั่น (g)" : "vibration (g)"], time: y.map((_, i) => i * b.every), unsure: false, columns: [y] });
    (setCol(0), setLimit("1.6"), setGuessed(false), setBad(false));
  };
  const read = (f?: File | null) => f && void f.text().then(take);

  const y = table?.columns[col] ?? [];
  const time = useMemo(() => (table?.time ? (table.unsure ? table.time.map((v) => v * UNITS[unit]!) : table.time) : y.map((_, i) => i * (Number(every) > 0 ? Number(every) : 1))), [table, col, every, unit]);
  const l = Number(limit);
  const got = useMemo(() => (table && Number.isFinite(l) && limit !== "" ? forecastAny(time, y, l) : null), [table, col, limit, time]);
  const now = time.at(-1) ?? 0;
  const f = got?.warned ? got.forecast : null;
  const last = [...y].reverse().find(Number.isFinite) ?? 0;
  const down = falls(y, l);
  const passed = table && limit !== "" && Number.isFinite(l) && (down ? last <= l : last >= l);
  const shown = Math.min(now - (time[0] ?? 0), f ? Math.max(60, (quantile(f, 0.5) - now) * 1.6) * 3 : Infinity);
  const from = now - shown;
  const to = f ? Math.min(now + shown * 1.2, Math.max(now + shown * 0.25, quantile(f, 0.85))) : now + shown * 0.3;
  const drop = {
    onDragOver: (e: React.DragEvent) => (e.preventDefault(), setOver(true)),
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => (e.preventDefault(), setOver(false), read(e.dataTransfer.files[0])),
  };
  const long = (m: number) => (m >= 2880 ? `${neat(m / 1440)} ${p.units[3]}` : m < 1 ? `${neat(m * 60)} ${p.units[0]}` : t.span(m));
  // Four or five round steps, counted from now.
  const rough = (to - from) / (width < 560 ? 3 : 6);
  const beat = [1 / 60, 1 / 12, 0.5, 1, 5, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 7200, 14400, 43200, 144000, 432000].find((x) => x >= rough) ?? rough;
  const ticks = [];
  for (let k = Math.ceil((from - now) / beat + 0.35); now + k * beat < to - beat * 0.35; k++) ticks.push({ at: now + k * beat, text: k === 0 ? p.nowIs : k < 0 ? p.ago(long(-k * beat)) : p.later(long(k * beat)) });

  return (
    <article className={`page own${over ? " over" : ""}`} {...drop}>
      <h2>{p.ownTitle}</h2>
      <p className="lead">{p.ownMore}</p>
      <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ""))} />
      {!table && (
        <div className="act">
          <button className="go" onClick={() => file.current!.click()}>{p.choose}</button>
          <button className="quiet" onClick={sample}>{p.sample}</button>
        </div>
      )}
      {bad && <p role="alert" className="bad">{p.bad}</p>}
      {table && (
        <>
          <div className="fields">
            {table.names.length > 1 && (
              <label>{p.column}<select value={col} onChange={(e) => (setCol(Number(e.target.value)), suggest(table.columns[Number(e.target.value)]!))}>{table.names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>
            )}
            <label>{p.limit}<input inputMode="decimal" value={limit} onChange={(e) => (setLimit(e.target.value.replace(",", ".")), setGuessed(false))} />{guessed && <i>{p.guess}</i>}</label>
            {table.unsure && <label>{p.counts}<select value={unit} onChange={(e) => setUnit(Number(e.target.value))}>{p.units.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>}
            {!table.time && <label>{p.every}<input inputMode="decimal" value={every} onChange={(e) => setEvery(e.target.value)} /></label>}
          </div>
          <div className="says" aria-live="polite">
            <strong>{passed ? p.over : f ? p.gets(limit, long(quantile(f, 0.5) - now)) : p.flat}</strong>
            <span>{passed ? "" : f ? `${p.between(long(quantile(f, 0.1) - now), long(quantile(f, 0.9) - now))}${lang === "th" ? "" : "."}` : p.flatMore}</span>
          </div>
          <div ref={box} className="plot">
            {width > 0 && <Trace t={time} y={y} limit={Number.isFinite(l) ? l : 0} unit="" digits={2} now={now} from={from} to={to} forecast={passed ? null : f} width={width} height={Math.min(360, Math.max(240, width * 0.4))} ticks={ticks} words={{ limit: "" }} />}
          </div>
          <p className="small">{p.readAs(y.length.toLocaleString("en"), long(beatOf(time)))}</p>
          <button className="quiet" onClick={() => file.current!.click()}>{p.another}</button>
        </>
      )}
    </article>
  );
}
