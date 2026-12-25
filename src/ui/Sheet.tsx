import { useEffect, useState } from "react";
import { FAULTS, PLANT, PREPARE, machineName, nameOf, repairMinutes } from "../engine/plant";
import { tech } from "../engine/plan";
import { level, type Wear } from "../engine/wear";
import type { Errand } from "../engine/work";
import type { BookOf } from "./book";
import { bare, PAGE, PROCEDURES, titleOf } from "./procedure";
import { cap, clock, type Lang, type Words } from "./words";

type Props = { id: string; start: number; who: string; wear: Wear; now: number; book: BookOf; lang: Lang; t: Words; onDone?: () => void };

/** What the technician holds: one step at a time, readable at arm's length with gloves on. */
export function Sheet({ id, start, who, wear, now, book, lang, t, onDone }: Props) {
  const key = `standstill-job-${id}-${start}`;
  const [step, setStep] = useState(() => {
    const s = parseInt(localStorage.getItem(key) ?? "-1", 10);
    return Number.isFinite(s) ? s : -1;
  });
  const [reading, setReading] = useState("");
  const [closed, setClosed] = useState(false);
  useEffect(() => localStorage.setItem(key, String(step)), [step]);
  const f = FAULTS[wear.kind];
  const machine = machineName(wear.machine);
  const title = titleOf(wear.machine, wear.kind);
  const proc = PROCEDURES[lang][title];
  const approved = book.stateOf(title) === "approved";
  const steps = approved ? proc.steps(machine, wear.axis) : bare(lang, machine, title);
  const show = (v: number) => `${v.toFixed(f.digits)} ${f.unit}`;
  const before = Math.min(f.limit, level(wear, Math.min(now, start)));
  const goodBelow = Math.min(f.normal[1] + f.noise * 3, before - f.noise * 2);
  const value = Number(reading.trim().replace(",", "."));
  const [least, most] = [f.normal[0] * 0.4, f.limit * 1.6];
  const typed = reading.trim() !== "";
  const odd = typed && !(value >= least && value <= most);
  const good = typed && !odd && value < goodBelow;
  const flagged = book.shelf.remarks.some((r) => r.title === title && r.step === step && r.machine === wear.machine);

  if (closed)
    return (
      <div className="sheet">
        <h2>{t.j.finished(machine)}</h2>
        <p>{t.j.finishedMore(show(before), show(value))} {t.j.goodMore(machine)}</p>
      </div>
    );
  if (step < 0)
    return (
      <div className="sheet">
        <p className="who">{t.j.go(nameOf(who, start, lang), machine)}</p>
        <h2>{clock(start - PREPARE)}</h2>
        <p>{now < start ? t.j.stops(clock(start)) : t.j.late(clock(start))} {t.j.how(repairMinutes(wear.kind, tech(who)))}</p>
        <p>{cap(t.because(t.part(PLANT[wear.machine]!.type, wear.kind, wear.axis), t.doing[wear.kind]))} {t.j.why(t.reads[wear.kind], show(before), show(f.limit))}</p>
        <h3>{t.j.take}</h3>
        <ul>{proc.take.map((x) => <li key={x}>{x}</li>)}</ul>
        {!approved && <p className="warn">{t.j.unapproved}</p>}
        <button className="go wide" onClick={() => setStep(0)}>{t.j.there}</button>
        <p className="small">{t.j.note}</p>
      </div>
    );
  const s = steps[step];
  return (
    <div className="sheet" key={step}>
      <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={step}>{steps.map((_, i) => <i key={i} className={i < step ? "done" : i === step ? "on" : ""} />)}</div>
      {s ? (
        <>
          <p className="who">{t.j.of(step + 1, steps.length)}, {machine}</p>
          <h2>{s.do}</h2>
          {s.why && <p className={s.lock ? "warn" : "big"}>{s.why}</p>}
          <button className="go wide" onClick={() => setStep(step + 1)}>{t.j.next}</button>
          <div className="row2">
            <button className="quiet" onClick={() => setStep(step - 1)}>{t.j.back}</button>
            {flagged ? <span className="small">{t.j.flagged}</span> : <button className="quiet" onClick={() => book.write((b) => ({ ...b, remarks: [...b.remarks, { title, step, machine: wear.machine, who, at: now }] }))}>{t.j.flag}</button>}
          </div>
          <p className="small">{t.j.page(PAGE[title])}. {t.j.note}</p>
        </>
      ) : (
        <>
          <p className="who">{machine}</p>
          <h2>{t.j.read}</h2>
          <label className="gauge"><input inputMode="decimal" autoFocus value={reading} onChange={(e) => setReading(e.target.value)} aria-label={t.j.read} /><span>{f.unit}</span></label>
          <p>{t.j.under(show(goodBelow), show(before))}</p>
          {odd && <p className="warn" role="status">{t.j.odd(show(least), show(most))}</p>}
          {typed && !odd && <div role="status" className={good ? "good" : "bad"}><strong>{good ? t.j.good : t.j.bad}</strong><p>{good ? t.j.goodMore(machine) : t.j.badMore}</p></div>}
          {good && <button className="go wide" onClick={() => (onDone?.(), setClosed(true))}>{t.j.finish}</button>}
          <button className="quiet" onClick={() => setStep(step - 1)}>{t.j.back}</button>
        </>
      )}
    </div>
  );
}

/** Something from the round, or a look at what somebody has reported. */
export function Small({ errand, t, onDone }: { errand: Errand; t: Words; onDone: () => void }) {
  const { chore } = errand;
  return (
    <div className="sheet">
      <p className="who">{machineName(errand.machine)}, {t.minutes(errand.minutes)}</p>
      <h2>{t.j.choreSteps[chore.what]}</h2>
      {chore.report && <p>{t.reported(machineName(errand.machine), t.sign[chore.report.sees[0]!])}, {clock(chore.report.at)}</p>}
      <p className="warn">{t.j.choreMore}</p>
      <button className="go wide" onClick={onDone}>{t.j.doneChore}</button>
    </div>
  );
}
