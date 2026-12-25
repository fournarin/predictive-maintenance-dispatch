import { useEffect, useMemo, useState } from "react";
import { quantile } from "../engine/forecast";
import { CREW, pauses, robotName, shiftOf } from "../engine/plant";
import { bestVisit, tech, type Choice, type Visit } from "../engine/plan";
import { calmSeries, seriesOf, wears, type Risk } from "../engine/world";
import type { RobotLook } from "../scene/LineScene";
import { Stage } from "./Stage";
import { Reading, Timeline } from "./Timeline";
import { useShift } from "./useShift";
import { clock, WORDS, type Lang } from "./words";

const useSize = () => {
  const [s, set] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const f = () => set({ w: innerWidth, h: innerHeight });
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  return s;
};

const firstLang = (): Lang => (localStorage.getItem("lang") as Lang | null) ?? (navigator.language.startsWith("th") ? "th" : "en");

export function App() {
  const shift = useShift();
  const { world: w } = shift;
  const { w: width, h: height } = useSize();
  const [lang, setLang] = useState<Lang>(firstLang);
  const [watching, setWatching] = useState(-1);
  const [ready, setReady] = useState(false);
  const t = WORDS[lang];
  const phone = width < 760;

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("lang", lang);
  }, [lang]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setWatching(-1);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, []);

  const looks = useMemo<RobotLook[]>(
    () => w.heat.map((heat, i) => {
      const r = w.risks.find((x) => x.robot === i);
      return { heat: heat < 0.06 ? 0 : Math.min(1, 0.12 + heat * 0.95), axis: r?.axis ?? wears(shift.log.opened, w.now).find((x) => x.robot === i && x.from <= w.now)?.axis ?? 2, stopped: w.down.some((d) => d.robot === i) };
    }),
    [w],
  );

  const risk = w.risks.find((r) => r.robot === watching) ?? null;
  const open = w.risks.filter((r) => !r.visit);
  const low = phone ? 0 : watching >= 0 ? Math.round(Math.min(320, height * 0.36)) : 0;
  const footer = watching >= 0 && risk ? low : 0;
  const labels = w.risks.slice(0, 5).map((r, i) => ({ robot: r.robot, name: robotName(r.robot), note: t.span(quantile(r.forecast, 0.5) - w.now), hot: i === 0 }));

  const agree = (r: Risk, v: Visit | Choice) => shift.send([{ ...v, id: r.id }]);

  return (
    <main className={`${ready ? "ready" : ""}${watching >= 0 ? " near" : ""}`} lang={lang}>
      <Stage looks={looks} watching={watching} inset={{ left: phone ? 0 : 420, bottom: phone ? height * 0.52 : footer || 190 }} labels={labels} lineStopped={w.down.length > 0} onPick={(i) => setWatching(i)} onReady={() => setReady(true)} />
      <div className="shade" />
      <header>
        <h1>Standstill</h1>
        <p className="time"><b>{clock(w.now)}</b> {t.shift[shiftOf(w.now)]}</p>
        <nav>
          <button onClick={() => shift.setSpeed(shift.speed === 1 ? 240 : 1)} aria-pressed={shift.speed > 1}>{shift.speed === 1 ? t.faster : t.normal}</button>
          <button onClick={() => setLang(lang === "en" ? "th" : "en")}>{lang === "en" ? "ไทย" : "English"}</button>
        </nav>
      </header>
      <section className="story" key={watching >= 0 ? `r${watching}` : "line"} aria-live="polite">
        {watching >= 0 && <button className="back" onClick={() => setWatching(-1)}><svg width="7" height="12" viewBox="0 0 7 12"><path d="M6 1 1 6l5 5" /></svg>{t.back}</button>}
        <Story w={w} risk={watching >= 0 ? risk : (open[0] ?? null)} robot={watching} lang={lang} t={t} onSend={agree} onUndo={shift.recallVisit} />
        {watching < 0 && open.length > 1 && (
          <button className="quiet" onClick={() => shift.send(open.flatMap((r) => (r.advice ? [r.advice] : [])))}>{t.sendAll(open.length)}</button>
        )}
        {watching < 0 && w.risks.length > 0 && (
          <dl className="ledger">
            <div><dt>{t.withPlan}</dt><dd>{t.cars(w.ahead.planned)}</dd></div>
            <div><dt>{t.nobody}</dt><dd>{t.cars(w.ahead.nobody)}</dd></div>
          </dl>
        )}
      </section>
      <footer>
        {watching >= 0 && risk ? (
          <Reading world={w} risk={risk} series={seriesOf(wears(shift.log.opened, w.now).find((x) => x.id === risk.id)!, w.now)} width={width} height={phone ? 260 : low} words={t} onPlace={(v) => agree(risk, v)} />
        ) : watching < 0 ? (
          <Timeline world={w} width={width} watching={watching} lang={lang} words={t} onPick={setWatching} onMove={agree} />
        ) : null}
      </footer>
    </main>
  );
}

function Story({ w, risk, robot, lang, t, onSend, onUndo }: { w: ReturnType<typeof useShift>["world"]; risk: Risk | null; robot: number; lang: Lang; t: (typeof WORDS)["en"]; onSend: (r: Risk, v: Choice) => void; onUndo: (id: string) => void }) {
  const near = robot >= 0;
  const down = w.down.find((d) => (near ? d.robot === robot : d.tripped));
  if (down) {
    const who = tech(down.who).name[lang];
    return (
      <>
        <h2>{down.tripped ? t.tripped(robotName(down.robot)) : t.repairing(who, robotName(down.robot))}</h2>
        <p>{down.tripped ? t.trippedMore(who, clock(down.to)) : t.repairingMore(clock(down.to))}</p>
      </>
    );
  }
  if (!risk) {
    const next = [...w.risks].filter((r) => r.visit).sort((a, b) => a.visit!.start - b.visit!.start)[0];
    if (near) return <><h2>{robotName(robot)}</h2><p>{t.calm}</p></>;
    return next ? (
      <><h2>{t.allPlanned}</h2><p>{t.nextVisit(tech(next.visit!.who).name[lang], robotName(next.robot), clock(next.visit!.start))}</p></>
    ) : (
      <><h2>{t.calm}</h2><p>{t.calmMore}</p></>
    );
  }
  const v = risk.visit ?? risk.advice;
  const rest = v && pauses(v.start, v.start + v.minutes).find((p) => p.to - p.from >= 15);
  const cost = risk.advice?.cost ?? 0;
  const beside = v && w.risks.find((o) => o.id !== risk.id && [o.visit ?? o.advice].some((x) => x && x.start < v.start + v.minutes && x.start + x.minutes > v.start));
  return (
    <>
      <h2>{t.willStop(robotName(risk.robot), clock(quantile(risk.forecast, 0.5)))}</h2>
      <p>
        {t.because(t.part[risk.kind](risk.axis), t.doing[risk.kind])} {t.early(clock(quantile(risk.forecast, 0.1)))}
      </p>
      {risk.visit ? (
        <div className="act">
          <span className="sent">{t.onTheWay(tech(risk.visit.who).name[lang], clock(risk.visit.start))}</span>
          <button className="quiet" onClick={() => onUndo(risk.id)}>{t.undo}</button>
        </div>
      ) : (
        risk.advice && (
          <div className="act">
            <button className="go" onClick={() => onSend(risk, risk.advice!)}>{t.send(tech(risk.advice.who).name[lang], clock(risk.advice.start))}</button>
            <p className="why">
              {rest ? `${t.inPause[rest.why]} ` : beside ? `${t.sameStop(robotName(beside.robot))} ` : ""}{cost < 0.5 ? t.costsNothing : t.costs(t.cars(cost))} {t.alone(t.cars(risk.alone))}
            </p>
          </div>
        )
      )}
      {near && !risk.visit && <Others w={w} risk={risk} lang={lang} t={t} onSend={onSend} />}
    </>
  );
}

function Others({ w, risk, lang, t, onSend }: { w: ReturnType<typeof useShift>["world"]; risk: Risk; lang: Lang; t: (typeof WORDS)["en"]; onSend: (r: Risk, v: Choice) => void }) {
  const rest = w.risks.flatMap((o) => (o.id !== risk.id && (o.visit ?? o.advice) ? [(o.visit ?? o.advice)!] : []));
  const list = CREW.filter((c) => c.id !== risk.advice?.who).flatMap((c) => bestVisit(risk, w.now, rest, [c]) ?? []);
  return (
    <div className="others">
      <h3>{t.who}</h3>
      {list.map((c) => (
        <button key={c.who} onClick={() => onSend(risk, c)}>
          <b>{tech(c.who).name[lang]}</b><span>{clock(c.start)}</span><span>{t.minutes(c.minutes)}</span><span>{t.cars(c.cost)}</span>
        </button>
      ))}
    </div>
  );
}
void calmSeries;
