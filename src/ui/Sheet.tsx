import { useEffect, useState } from "react";
import { FAULTS, repairMinutes, machineName, PREPARE } from "../engine/plant";
import { tech } from "../engine/plan";
import { level, type Wear } from "../engine/wear";
import type { Job } from "./job";
import { PROCEDURES } from "./procedure";
import { clock, type Lang, type Words } from "./words";

/** What the technician holds: one step at a time, readable at arm's length with gloves on. */
export function Sheet({ job, wear, now, lang, t }: { job: Job; wear: Wear; now: number; lang: Lang; t: Words }) {
  const key = `standstill-job-${job.id}-${job.start}`;
  const [step, setStep] = useState(() => Number(localStorage.getItem(key) ?? -1));
  const [reading, setReading] = useState("");
  useEffect(() => localStorage.setItem(key, String(step)), [step]);
  const f = FAULTS[wear.kind];
  const machine = machineName(wear.machine);
  const proc = PROCEDURES[lang][wear.kind];
  const steps = proc.steps(machine, wear.axis);
  const who = tech(job.who);
  const show = (v: number) => `${v.toFixed(f.digits)} ${f.unit}`;
  const goodBelow = f.normal[1] + f.noise * 3;
  const value = Number(reading.replace(",", "."));
  const read = reading !== "" && Number.isFinite(value) && value > 0;

  if (step < 0)
    return (
      <div className="sheet">
        <p className="who">{t.j.go(who.name[lang], machine)}</p>
        <h2>{clock(job.start - PREPARE)}</h2>
        <p>{now < job.start ? t.j.stops(clock(job.start)) : t.j.late(clock(job.start))} {t.j.how(repairMinutes(wear.kind, who))}</p>
        <p>{t.part[wear.kind](wear.axis)[0]!.toUpperCase() + t.part[wear.kind](wear.axis).slice(1)} {t.doing[wear.kind]}{lang === "th" ? "" : "."} {t.j.why(t.reads[wear.kind], show(Math.min(f.limit, level(wear, Math.min(now, job.start)))), show(f.limit))}</p>
        <h3>{t.j.take}</h3>
        <ul>{proc.take.map((x) => <li key={x}>{x}</li>)}</ul>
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
          <p className="who">{t.j.of(step + 1, steps.length)}</p>
          <h2>{s.do}</h2>
          {s.why && <p>{s.why}</p>}
          <button className="go wide" onClick={() => setStep(step + 1)}>{t.j.next}</button>
        </>
      ) : (
        <>
          <p className="who">{machine}, {t.axis(wear.axis)}</p>
          <h2>{t.j.read}</h2>
          <label className="gauge"><input inputMode="decimal" autoFocus value={reading} onChange={(e) => setReading(e.target.value)} aria-label={t.j.read} /><span>{f.unit}</span></label>
          <p>{t.j.under(show(goodBelow))}</p>
          {read && <div role="status" className={value < goodBelow ? "good" : "bad"}><strong>{value < goodBelow ? t.j.good : t.j.bad}</strong><p>{value < goodBelow ? t.j.goodMore(machine) : t.j.badMore}</p></div>}
        </>
      )}
      <button className="quiet" onClick={() => setStep(step - 1)}>{t.j.back}</button>
    </div>
  );
}
