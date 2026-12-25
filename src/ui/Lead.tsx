import { useEffect, useState } from "react";
import { quantile } from "../engine/forecast";
import { CREW, LINES, PLANT, machineName, nameOf, pauses } from "../engine/plant";
import { bestVisit, type Choice, type Visit } from "../engine/plan";
import type { Risk, World } from "../engine/world";
import { Hand } from "./Hand";
import { othersOf } from "./Timeline";
import { about, cap, clock, type Lang, type Words } from "./words";

type Props = { w: World; line: number; machine: number; lang: Lang; t: Words; link: (v: Visit) => string; onSend: (vs: Visit[]) => void; onUndo: (id: string) => void };

/** The shift lead's words: what stops next, who goes and when, one decision at a time. */
export function Lead({ w, line, machine, lang, t, link, onSend, onUndo }: Props) {
  const near = machine >= 0;
  const here = (m: number) => (near ? m === machine : line < 0 || PLANT[m]!.line === line);
  const open = w.risks.filter((r) => !r.visit);
  // What was just agreed stays in sight for a moment, with the way to take it back.
  const [just, setJust] = useState<Visit | null>(null);
  useEffect(() => {
    if (!just) return;
    const id = setTimeout(() => setJust(null), 6000);
    return () => clearTimeout(id);
  }, [just]);
  const send = (v: Visit) => (onSend([v]), setJust(v));
  const held = just && w.risks.find((r) => r.id === just.id)?.visit;
  const downs = w.down.filter((d) => here(d.machine) && (near || d.tripped)).sort((a, b) => b.from - a.from);
  const risk = w.risks.find((r) => here(r.machine) && (near || !r.visit)) ?? null;
  const say = (d: World["down"][number]) => (
    <>
      <h2>{d.tripped ? t.tripped(machineName(d.machine)) : t.repairing(nameOf(d.who, w.now, lang), machineName(d.machine))}</h2>
      <p>{d.tripped ? t.trippedMore(nameOf(d.who, w.now, lang), clock(d.to)) : t.repairingMore(clock(d.to))} <Reserve w={w} m={d.machine} t={t} /></p>
    </>
  );
  const all = !near && open.length > 1 && <button className="quiet" onClick={() => onSend(open.flatMap((r) => (r.advice ? [r.advice] : [])))}>{t.sendAll(open.filter((r) => r.advice).length)}</button>;

  if (held && !near)
    return (
      <>
        <h2>{t.going(nameOf(held.who, held.start, lang), machineName(held.machine), clock(held.start))}</h2>
        <div className="act"><button className="go soft" onClick={() => (onUndo(held.id), setJust(null))}>{t.callBack}</button></div>
      </>
    );
  if (downs[0] && (near || !risk || !risk.advice)) return say(downs[0]);
  if (!risk) {
    if (near) return <><h2>{machineName(machine)}</h2><p>{w.heat[machine]! > 0.06 ? t.watchOut : t.calmOne}</p></>;
    if (line >= 0) {
      const booked = w.risks.find((r) => here(r.machine) && r.visit);
      return <><h2>{t.line[LINES[line]!.id]}</h2><p>{booked ? t.allPlannedMore(nameOf(booked.visit!.who, booked.visit!.start, lang), machineName(booked.machine), clock(booked.visit!.start)) : t.calmLine(LINES[line]!.machines)}</p><Fresh w={w} lang={lang} t={t} /></>;
    }
    const next = w.risks.filter((r) => r.visit && r.visit.start > w.now).sort((a, b) => a.visit!.start - b.visit!.start)[0];
    return (
      <>
        <h2>{next ? t.allPlanned : t.calm}</h2>
        <p>{next ? t.allPlannedMore(nameOf(next.visit!.who, next.visit!.start, lang), machineName(next.machine), clock(next.visit!.start)) : t.calmMore}</p>
        <Fresh w={w} lang={lang} t={t} />
      </>
    );
  }
  const v = risk.visit ?? risk.advice;
  return (
    <>
      {downs[0] && <p className="also">{t.tripped(machineName(downs[0].machine))}. {t.trippedMore(nameOf(downs[0].who, w.now, lang), clock(downs[0].to))}</p>}
      <h2>{t.willStop(machineName(risk.machine), about(quantile(risk.forecast, 0.5)))}</h2>
      <p>{cap(t.because(t.part(PLANT[risk.machine]!.type, risk.kind, risk.axis), t.doing[risk.kind]))} {t.early(about(quantile(risk.forecast, 0.1)))}</p>
      {risk.visit ? (
        <div className="act">
          <p className="sent">{t.going(nameOf(risk.visit.who, risk.visit.start, lang), machineName(risk.machine), clock(risk.visit.start))}</p>
          {risk.visit.start > w.now && (
            <>
              <Hand href={link(risk.visit)} who={nameOf(risk.visit.who, risk.visit.start, lang)} t={t} />
              <button className="quiet" onClick={() => onUndo(risk.id)}>{t.callBack}</button>
            </>
          )}
        </div>
      ) : risk.advice ? (
        <div className="act">
          <button className="go" onClick={() => send(risk.advice!)}>{t.send(nameOf(risk.advice.who, risk.advice.start, lang), clock(risk.advice.start))}</button>
          <p className="why"><Why w={w} risk={risk} v={v as Choice} t={t} /></p>
        </div>
      ) : (
        <p className="why">{t.nobodyFree}</p>
      )}
      {near && !risk.visit && risk.advice && <Others w={w} risk={risk} lang={lang} t={t} onSend={send} />}
      {all}
      {!near && <Fresh w={w} lang={lang} t={t} />}
    </>
  );
}

const Reserve = ({ w, m, t }: { w: World; m: number; t: Words }) => {
  const line = PLANT[m]!.line, l = LINES[line]!;
  const at = w.lines[line]!.shortAt;
  return <>{at ? t.reaches(t.line[LINES[Math.min(line + 1, LINES.length - 1)]!.id], clock(at)) : l.slack ? t.reserve(l.slack) : ""}</>;
};

/** Why then and why them, in the fewest words that are still true. */
function Why({ w, risk, v, t }: { w: World; risk: Risk; v: Choice; t: Words }) {
  const rest = pauses(v.start, v.start + v.minutes).sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  const beside = othersOf(w, risk).find((x) => PLANT[x.machine]!.line === PLANT[v.machine]!.line && !x.id.startsWith("down-") && x.start < v.start + v.minutes && x.start + x.minutes > v.start);
  const l = LINES[PLANT[v.machine]!.line]!;
  const reason = rest ? (rest.from <= v.start && rest.to >= v.start + v.minutes ? t.fits[rest.why] : t.uses[rest.why]) : beside ? t.sameStop(machineName(beside.machine)) : l.slack && v.cost < 3 ? t.reserve(l.slack) : "";
  return <>{reason} {v.cost < 3 ? t.costsNothing : t.costs(t.cars(v.cost))} {t.alone(t.cars(risk.alone))}</>;
}

/** The newest thing somebody at a machine has said, and who looks at it. */
function Fresh({ w, lang, t }: { w: World; lang: Lang; t: Words }) {
  const e = w.work.given.filter((x) => x.chore.report).at(-1);
  const waits = w.work.held.find((c) => c.report);
  const r = e?.chore.report ?? waits?.report;
  if (!r) return null;
  return <p className="also">{t.reported(machineName(r.machine), t.sign[r.sees[0] ?? "noise"])}. {e ? t.looksIn(nameOf(e.who, e.start, lang), clock(e.start)) : ""}</p>;
}

function Others({ w, risk, lang, t, onSend }: { w: World; risk: Risk; lang: Lang; t: Words; onSend: (v: Visit) => void }) {
  const rest = othersOf(w, risk);
  const list = CREW.filter((c) => c.id !== risk.advice?.who).flatMap((c) => bestVisit(risk, w.now, rest, [c]) ?? []);
  if (!list.length) return null;
  return (
    <div className="others">
      <h3>{t.who}</h3>
      {list.map((c) => (
        <button key={c.who} onClick={() => onSend(c)}>
          <b>{nameOf(c.who, c.start, lang)}</b><span>{clock(c.start)}</span><span>{t.minutes(c.minutes)}</span><span>{t.cars(c.cost)}</span>
        </button>
      ))}
    </div>
  );
}
