import { CREW, PREPARE, machineName, nameOf } from "../engine/plant";
import type { World } from "../engine/world";
import type { Errand } from "../engine/work";
import { clock, type Lang, type Words } from "./words";

/** One piece of work for one person: a repair somebody agreed to, a breakdown, or something from the round. */
export type Duty = { id: string; machine: number; what: "repair" | "fix" | "chore"; be: number; from: number; to: number; errand?: Errand };

export function dutiesOf(w: World, who: string): Duty[] {
  const repairs = w.booked.filter((v) => v.who === who && !v.id.startsWith("down-")).map((v): Duty => ({ id: v.id, machine: v.machine, what: "repair", be: v.start - PREPARE, from: v.start, to: v.start + v.minutes }));
  const broken = w.down.filter((d) => d.tripped && d.who === who).map((d): Duty => ({ id: d.id, machine: d.machine, what: "fix", be: w.now, from: w.now, to: d.to }));
  const small = w.work.given.filter((e) => e.who === who).map((e): Duty => ({ id: e.id, machine: e.machine, what: "chore", be: e.start, from: e.start, to: e.start + e.minutes, errand: e }));
  return [...broken, ...[...repairs, ...small].sort((a, b) => a.be - b.be)];
}

export function Tech({ w, who, finished, lang, t, onWho, onOpen }: { w: World; who: string | null; finished: string[]; lang: Lang; t: Words; onWho: (id: string | null) => void; onOpen: (d: Duty) => void }) {
  if (!who)
    return (
      <>
        <h2>{t.tech.ask}</h2>
        <div className="names">{CREW.map((c) => <button key={c.id} onClick={() => onWho(c.id)}>{nameOf(c.id, w.now, lang)}</button>)}</div>
      </>
    );
  const list = dutiesOf(w, who).filter((d) => !finished.includes(d.id));
  const [first, ...rest] = list;
  const what = (d: Duty) => (d.what === "repair" ? t.tech.repair : d.what === "fix" ? t.tech.fix : t.chore[d.errand!.chore.what]);
  return (
    <>
      <p className="who">{nameOf(who, w.now, lang)} <button className="quiet inline" onClick={() => onWho(null)}>{t.tech.not}</button></p>
      {first ? (
        <>
          <h2>{first.be <= w.now ? t.tech.now(what(first), machineName(first.machine)) : t.tech.next(machineName(first.machine), clock(first.be))}</h2>
          <p>{first.be > w.now ? `${what(first)}. ` : ""}{t.tech.until(clock(first.to))}</p>
          <div className="act"><button className="go" onClick={() => onOpen(first)}>{t.tech.open}</button></div>
        </>
      ) : (
        <><h2>{t.tech.none}</h2><p>{t.tech.noneMore}</p></>
      )}
      {rest.length > 0 && (
        <div className="others duties">
          <h3>{t.tech.then}</h3>
          {rest.slice(0, 5).map((d) => (
            <button key={d.id} onClick={() => onOpen(d)}><span>{clock(d.be)}</span><b>{machineName(d.machine)}</b><span>{what(d)}</span></button>
          ))}
        </div>
      )}
      <a className="quiet" href="#operator">{t.tech.more}</a>
    </>
  );
}
