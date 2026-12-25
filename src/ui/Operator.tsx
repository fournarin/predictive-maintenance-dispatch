import { useState } from "react";
import { LINES, PLANT, machineName, nameOf } from "../engine/plant";
import type { World } from "../engine/world";
import { SIGNS, type Report, type Sign } from "../engine/work";
import { Arrow, Code } from "./Hand";
import { clock, type Lang, type Words } from "./words";

type Props = { w: World; reports: Report[]; machine: number; line: number; phone: boolean; lang: Lang; t: Words; onMachine: (m: number) => void; onLine: (l: number) => void; onReport: (r: Omit<Report, "id" | "at">) => Report };

/** Three taps from "something is wrong" to somebody on the way. */
export function Operator({ w, reports, machine, line, phone, lang, t, onMachine, onLine, onReport }: Props) {
  const [stopped, setStopped] = useState<boolean | null>(null);
  const [sees, setSees] = useState<Sign | null>(null);
  const [sent, setSent] = useState<Report | null>(null);
  const name = machine >= 0 ? machineName(machine) : "";
  const fate = (r: Report) => {
    const stop = w.stops.find((s) => s.id === `see-${r.id}`);
    if (stop) return stop.to > w.now ? t.op.works(nameOf(stop.who, w.now, lang), clock(stop.to)) : t.op.done;
    const e = w.work.given.find((x) => x.chore.report?.id === r.id);
    if (e) return e.start <= w.now ? t.op.works(nameOf(e.who, w.now, lang), clock(e.start + e.minutes)) : t.op.comes(nameOf(e.who, e.start, lang), clock(e.start));
    return w.work.held.some((c) => c.report?.id === r.id) ? t.op.queued : t.op.done;
  };
  const again = () => (setStopped(null), setSees(null), setSent(null));
  const mine = [...reports].reverse().filter((r) => r.id !== sent?.id).slice(0, 3);
  const before = mine.length > 0 && (
    <div className="others"><h3>{t.op.mine}</h3>{mine.map((r) => <p key={r.id} className="small"><b>{machineName(r.machine)}</b> {t.sign[r.sees[0]!]}, {clock(r.at)}. {fate(r)}</p>)}</div>
  );

  if (sent)
    return (
      <>
        <h2>{t.op.sent(machineName(sent.machine))}</h2>
        <p>{fate(sent)}</p>
        <p>{t.op.safe}</p>
        <div className="act"><button className="go soft" onClick={() => (again(), onMachine(-1))}>{t.op.another}</button></div>
        {before}
      </>
    );
  if (machine < 0)
    return (
      <>
        <h2>{line >= 0 && !phone ? t.line[LINES[line]!.id] : t.op.where}</h2>
        <p>{t.op.whereMore}</p>
        <div className="lines">
          {LINES.map((l, i) => (
            <div key={l.id} className={i === line ? "on" : ""}>
              <button aria-expanded={i === line} onClick={() => onLine(i)}>{t.line[l.id]}</button>
              {i === line && <div className="machines">{PLANT.flatMap((m, k) => (m.line === i ? [<button key={k} onClick={() => onMachine(k)}>{m.name}</button>] : []))}</div>}
            </div>
          ))}
        </div>
        {before}
      </>
    );
  const step = stopped === null ? 1 : sees === null ? 2 : 3;
  const finish = (urgent: boolean, isStopped = stopped!, what = sees!) => setSent(onReport({ machine, stopped: isStopped, urgent, sees: [what] }));
  return (
    <div className="ask" key={step}>
      <button className="back" onClick={() => (step === 1 ? onMachine(-1) : step === 2 ? setStopped(null) : setSees(null))}><Arrow />{step === 1 ? t.op.other : name}</button>
      <p className="who">{t.op.step(step, stopped ? 2 : 3)}</p>
      {step === 1 && (
        <>
          <h2>{t.op.stopped(name)}</h2>
          <div className="picks"><button onClick={() => setStopped(true)}>{t.op.yes}</button><button onClick={() => setStopped(false)}>{t.op.no}</button></div>
          {!phone && <div className="hand"><Code href={`${location.origin}${location.pathname}#report=${name}`} label={t.op.code} /><p>{t.op.code}</p></div>}
        </>
      )}
      {step === 2 && (
        <>
          <h2>{t.op.sees}</h2>
          <div className="picks two">{SIGNS.map((s) => <button key={s} onClick={() => (stopped ? (setSees(s), finish(true, true, s)) : setSees(s))}>{t.sign[s]}</button>)}</div>
        </>
      )}
      {step === 3 && (
        <>
          <h2>{t.op.urgent}</h2>
          <div className="picks"><button onClick={() => finish(true)}>{t.op.cannot}</button><button onClick={() => finish(false)}>{t.op.canWait}</button></div>
        </>
      )}
    </div>
  );
}
