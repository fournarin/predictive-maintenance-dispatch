import { useEffect, useMemo, useState } from "react";
import bearings from "../../data/bearings.json";
import results from "../../data/results.json";
import { firstOver } from "../engine/bearing";
import { forecast, isWarning, quantile } from "../engine/forecast";
import { PROOF } from "./proofWords";
import { useWide } from "./size";
import { Trace } from "./Trace";
import type { Lang, Words } from "./words";

const LIMIT = results.bearings.limit;
const RULES = ["wait", "alarm", "warning", "plan", "perfect"] as const;
const told = (min: number) => min >= 10;

/** The evidence, good and bad, with the real bearings to try it on. */
export function Proof({ lang, t }: { lang: Lang; t: Words }) {
  const p = PROOF[lang];
  const [share, setShare] = useState(1);
  const plan = results.plan[share]!;
  const most = plan.rules.wait.perDay;
  const near = results.forecast.horizon[0]!;
  const real = results.bearings.bearings;
  const warned = real.filter((b) => told(b.warned));
  const off = Math.round(warned.reduce((a, b) => a + b.error!, 0) / warned.length);
  const missed = real.filter((b) => b.at !== null && !told(b.warned)).length;
  return (
    <article className="page">
      <h2>{p.title}</h2>
      <p className="lead">{p.lead(near.meanAbs.toFixed(0))}</p>
      <Bearings lang={lang} t={t} sum={p.realSum(warned.length, missed, real.length - warned.length - missed, off)} />
      <section>
        <h3>{p.worth}</h3>
        <p>{p.worthMore(plan.days, plan.parts, Math.round((1 - plan.rules.plan.perDay / plan.rules.wait.perDay) * 100), plan.daysPlanBeatsWarning)}</p>
        <div className="choices" role="radiogroup" aria-label={p.share}>
          <span>{p.share}</span>
          {results.plan.map((x, i) => (
            <button key={x.sudden} role="radio" aria-checked={i === share} onClick={() => setShare(i)}>{x.sudden * 100}%</button>
          ))}
        </div>
        <ol className="bars">
          {RULES.map((r) => (
            <li key={r} className={r === "plan" ? "ours" : ""}>
              <span>{p.rules[r]}</span>
              <i style={{ width: `${(plan.rules[r].perDay / most) * 100}%` }} />
              <b>{plan.rules[r].perDay}</b>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h3>{p.far}</h3>
        <p>{p.farMore(results.forecast.parts, results.forecast.healthy.looks)}</p>
        <table>
          <thead><tr><td />{p.cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {results.forecast.horizon.map((h, i) => (
              <tr key={h.from}><th scope="row">{p.ahead[i]}</th><td>{h.meanAbs.toFixed(0)}</td><td>{h.straightLine.toFixed(0)}</td></tr>
            ))}
          </tbody>
        </table>
        <p>{p.band(`${Math.round((results.forecast.horizon.reduce((a, h) => a + h.inside80, 0) / results.forecast.horizon.length) * 100)}%`)}</p>
      </section>
      <section>
        <h3>{p.made}</h3>
        {p.madeMore.map((x) => <p key={x}>{x}</p>)}
        <p className="small">{p.credits}</p>
        <p><a href="https://github.com/fournarin/predictive-maintenance-dispatch">{p.source}</a></p>
      </section>
    </article>
  );
}

const START = 40;

function Bearings({ lang, t, sum }: { lang: Lang; t: Words; sum: string }) {
  const p = PROOF[lang];
  const [which, setWhich] = useState(bearings.findIndex((b) => b.name === "1-3"));
  const [at, setAt] = useState(250);
  const [playing, setPlaying] = useState(false);
  const [box, width] = useWide();
  const b = bearings[which]!;
  const time = useMemo(() => b.rms.map((_, i) => i * b.every), [b]);
  const truth = useMemo(() => firstOver(time, b.rms, LIMIT), [b]);
  const end = truth ?? time.at(-1)!;
  const f = useMemo(() => {
    const k = Math.floor(at / b.every) + 1;
    const got = forecast({ t: time.slice(0, k), y: b.rms.slice(0, k) }, LIMIT, at);
    return isWarning(got, at) ? got : null;
  }, [at, b]);
  useEffect(() => {
    if (!playing) return;
    if (at >= end) return setPlaying(false);
    const id = setTimeout(() => setAt((a) => Math.min(end, a + Math.max(1, Math.round(end / 220)))), 60);
    return () => clearTimeout(id);
  }, [playing, at, end]);

  const over = truth !== null && at >= truth;
  const from = Math.max(0, at - 150);
  const to = Math.max(at + 90, Math.min(at + 200, (truth ?? 0) + 25));
  const ticks: { at: number; text: string }[] = [];
  const step = to - from > 260 ? 60 : 30;
  for (let m = Math.ceil((from + 8) / step) * step; m < to - 8; m += step) ticks.push({ at: m, text: `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` });
  const pick = (i: number) => {
    setWhich(i);
    setPlaying(false);
    const r = results.bearings.bearings[i]!;
    setAt(Math.max(START, Math.round(r.at !== null ? r.at - Math.min(r.warned || 30, 45) : bearings[i]!.rms.length * bearings[i]!.every * 0.6)));
  };
  return (
    <section>
      <h3>{p.real(bearings.length)}</h3>
      <p>{sum}</p>
      <p>{p.realMore}</p>
      <div className="says" aria-live="polite">
        <strong>{over ? p.passed : f ? p.said(t.span(quantile(f, 0.5) - at)) : p.silent}</strong>
        <span>{over ? "" : f ? `${p.between(t.span(quantile(f, 0.1) - at), t.span(Math.min(1440, quantile(f, 0.9) - at)))}${lang === "th" ? " " : ". "}${truth !== null ? p.truly(t.span(truth - at)) : p.never}` : p.hid}</span>
      </div>
      <div ref={box} className="plot">
        {width > 0 && <Trace t={time} y={b.rms} limit={LIMIT} unit="g" digits={2} now={at} from={from} to={to} forecast={f} truth={truth} after width={width} height={Math.min(320, Math.max(240, width * 0.36))} ticks={ticks} words={{ limit: "", truth: p.reached }} />}
      </div>
      <div className="scrub">
        <button className="quiet" onClick={() => (at >= end && setAt(START), setPlaying(!playing))}>{playing ? p.stop : p.play}</button>
        <input type="range" aria-label={p.time} min={START} max={end} step={1} value={at} onChange={(e) => (setPlaying(false), setAt(Number(e.target.value)))} />
      </div>
      <ul className="many">
        {bearings.map((x, i) => {
          const r = results.bearings.bearings[i]!;
          return (
            <li key={x.name}>
              <button aria-pressed={i === which} onClick={() => pick(i)}>
                <Mini y={x.rms} />
                <span>{r.at === null ? p.never : told(r.warned) ? p.before(t.span(r.warned)) : p.none}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Mini({ y }: { y: number[] }) {
  const n = 60;
  const step = y.length / n;
  // The largest of each stretch, so that a short end is not lost.
  const v = Array.from({ length: n }, (_, i) => Math.min(3, Math.max(...y.slice(Math.floor(i * step), Math.max(Math.floor(i * step) + 1, Math.floor((i + 1) * step))))));
  return <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden><path d={v.map((a, i) => `${i ? "L" : "M"}${((i / (n - 1)) * 100).toFixed(1)},${(32 - (a / 3) * 30).toFixed(1)}`).join("")} vectorEffect="non-scaling-stroke" /></svg>;
}
