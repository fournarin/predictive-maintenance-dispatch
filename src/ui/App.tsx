import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { renderSVG } from "uqr";
import { quantile } from "../engine/forecast";
import { CREW, FAULTS, pauses, machineName, shiftOf } from "../engine/plant";
import { bestVisit, tech, type Choice, type Visit } from "../engine/plan";
import { calmSeries, seriesOf, wears, type Risk, type World } from "../engine/world";
import type { RobotLook } from "../scene/LineScene";
import { jobIn, linkTo } from "./job";
import { PROOF } from "./proofWords";
import { Sheet } from "./Sheet";
import { useWindow } from "./size";
import { Stage } from "./Stage";
import { Reading, Timeline } from "./Timeline";
import { Trace } from "./Trace";
import { useShift } from "./useShift";
import { clock, WORDS, type Lang, type Words } from "./words";

const Proof = lazy(() => import("./Proof").then((m) => ({ default: m.Proof })));
const Own = lazy(() => import("./Own").then((m) => ({ default: m.Own })));

const firstLang = (): Lang => (localStorage.getItem("lang") as Lang | null) ?? (navigator.language.startsWith("th") ? "th" : "en");

export function App() {
  const shift = useShift();
  const { world: w } = shift;
  const { w: width, h: height } = useWindow();
  const [lang, setLang] = useState<Lang>(firstLang);
  const [picked, setWatching] = useState(-1);
  const [ready, setReady] = useState(false);
  const [flat, setFlat] = useState(false);
  const [hash, setHash] = useState(location.hash);
  const [menu, setMenu] = useState(false);
  const [met, setMet] = useState(() => localStorage.getItem("standstill-met") === "yes" || new URLSearchParams(location.search).has("met"));
  const t = WORDS[lang];
  const phone = width < 760;
  const page = hash === "#proof" ? "proof" : hash === "#own" ? "own" : null;
  const job = useMemo(() => jobIn(hash), [hash]);
  const all = wears(shift.log.opened, w.now);
  const jobWear = job && all.find((x) => x.id === job.id);
  const watching = jobWear ? jobWear.machine : picked;

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("lang", lang);
  }, [lang]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (location.hash === "#proof" || location.hash === "#own") location.hash = "";
      setWatching(-1);
      setMenu(false);
    };
    const turn = () => {
      // A job link opened in a tab that already runs a shift belongs to another shift.
      if (jobIn(location.hash)) location.reload();
      setHash(location.hash);
      setMenu(false);
      scrollTo(0, 0);
    };
    addEventListener("keydown", esc);
    addEventListener("hashchange", turn);
    return () => (removeEventListener("keydown", esc), removeEventListener("hashchange", turn));
  }, []);

  const looks = useMemo<RobotLook[]>(
    () => w.heat.map((heat, i) => {
      const r = w.risks.find((x) => x.machine === i);
      return { heat: heat < 0.06 ? 0 : Math.min(1, 0.12 + heat * 0.95), axis: r?.axis ?? all.find((x) => x.machine === i && x.from <= w.now)?.axis ?? 2, stopped: w.down.some((d) => d.machine === i) };
    }),
    [w],
  );

  const risk = w.risks.find((r) => r.machine === watching) ?? null;
  const open = w.risks.filter((r) => !r.visit);
  const near = watching >= 0;
  const meeting = !met && !job && !near;
  const chart = near && !job ? (phone ? 250 : Math.round(Math.min(320, height * 0.36))) : 0;
  const labels = meeting ? [] : w.risks.slice(0, phone ? 3 : 5).map((r, i) => ({ machine: r.machine, name: machineName(r.machine), note: t.span(quantile(r.forecast, 0.5) - w.now), hot: i === 0 }));
  const rows = Math.max(3, Math.min(5, w.risks.length));
  const picture = Math.round(height * (job ? 0.34 : 0.4));

  const agree = (r: Risk, v: Visit | Choice) => shift.send([{ ...v, id: r.id }]);
  const begin = () => (localStorage.setItem("standstill-met", "yes"), setMet(true));
  const running = shift.speed > 1;
  const nav = (
    <>
      <button onClick={() => (shift.setSpeed(running ? 1 : 480), setMenu(false))} aria-pressed={running}>{running ? t.normal : t.faster}</button>
      {(shift.log.visits.length > 0 || w.stops.length > 0 || shift.ahead() > 5) && <button onClick={() => (shift.restart(), setWatching(-1), setMenu(false))}>{t.over}</button>}
      <a href="#proof">{t.proof}</a>
      <a href="#own">{t.own}</a>
      <button onClick={() => setLang(lang === "en" ? "th" : "en")} lang={lang === "en" ? "th" : "en"}>{lang === "en" ? "ไทย" : "English"}</button>
    </>
  );

  return (
    <main className={`${ready ? "ready" : ""}${near ? " near" : ""}${meeting ? " meeting" : ""}${job ? " job" : ""}${flat ? " flat" : ""}${running ? " running" : ""}`} style={{ "--picture": `${picture}px` } as React.CSSProperties} lang={lang}>
      <div className="behind" inert={!!page}>
        {!flat && (
          <Stage
            looks={looks}
            watching={watching}
            lead={w.risks[0]?.machine ?? 5}
            inset={{ left: phone ? 0 : meeting ? 380 : 420, bottom: phone ? 30 : job ? 0 : chart || 52 + rows * 30, top: phone ? 52 : 62 }}
            labels={labels}
            lineStopped={w.down.length > 0}
            hidden={!!page}
            onFail={() => (setFlat(true), setReady(true))}
            onPick={(i) => !job && !meeting && setWatching(i)}
            onReady={() => setReady(true)}
          />
        )}
        <div className="shade" />
        <div className="over">
          <section className="story" key={near ? `r${watching}` : meeting ? "meet" : "line"}>
            {near && !job && <button className="back" onClick={() => setWatching(-1)}><Arrow />{t.back}</button>}
            {job ? (
              jobWear ? <Sheet job={job} wear={jobWear} now={w.now} lang={lang} t={t} /> : <h2>{t.gone}</h2>
            ) : meeting ? (
              <>
                <h2>{t.meet.map((x) => <span key={x}>{x} </span>)}</h2>
                <p>{t.meetMore}</p>
                <div className="act"><button className="go" onClick={begin}>{t.begin}</button></div>
              </>
            ) : (
              <>
                <Story w={w} risk={near ? risk : (open[0] ?? null)} machine={watching} lang={lang} t={t} link={(v) => linkTo(v, shift.log.opened, shift.ahead())} onSend={agree} onUndo={shift.recallVisit} />
                {!near && open.length > 1 && <button className="quiet" onClick={() => shift.send(open.flatMap((r) => (r.advice ? [r.advice] : [])))}>{t.sendAll(open.length)}</button>}
              </>
            )}
          </section>
          {!job && !meeting && !near && (
            <section className="ledger" style={{ "--rows": rows } as React.CSSProperties}>
              {flat && <p>{t.noScene}</p>}
              {w.risks.length > 0 && (
                <dl>
                  <div><dt>{t.withPlan}</dt><dd>{t.cars(w.ahead.planned)}</dd></div>
                  <div><dt>{t.nobody}</dt><dd>{t.cars(w.ahead.nobody)}</dd></div>
                </dl>
              )}
              {w.carsUnplanned + w.cars > 0 && <p className="so">{t.so(t.cars(w.cars), t.cars(w.carsUnplanned))}</p>}
            </section>
          )}
          {!job && !meeting && (
            <footer>
              {near ? (
                risk ? (
                  <Reading world={w} risk={risk} series={seriesOf(all.find((x) => x.id === risk.id)!, w.now)} width={width} height={chart} words={t} onPlace={(v) => agree(risk, v)} />
                ) : (
                  <Quiet w={w} machine={watching} wear={all.find((x) => x.machine === watching && x.from <= w.now && !w.stops.some((s) => s.id === x.id))} width={width} height={chart} t={t} />
                )
              ) : (
                <Timeline world={w} width={width} watching={watching} lang={lang} words={t} onPick={setWatching} onMove={agree} />
              )}
            </footer>
          )}
        </div>
      </div>
      <header>
        <h1><a href="#" onClick={() => setWatching(-1)}>Standstill</a></h1>
        <p className="time"><b>{clock(w.now)}</b> <span>{t.shift[shiftOf(w.now)]}</span></p>
        {page ? (
          <nav><a href="#">{t.close}</a></nav>
        ) : job ? (
          <nav><button onClick={() => setLang(lang === "en" ? "th" : "en")}>{lang === "en" ? "ไทย" : "English"}</button></nav>
        ) : phone ? (
          <nav><button aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? t.close : t.menu}</button></nav>
        ) : (
          <nav>{nav}</nav>
        )}
      </header>
      {menu && phone && <div className="menu">{nav}</div>}
      {page && <div className="sheetpage"><Suspense>{page === "proof" ? <Proof lang={lang} t={t} /> : <Own lang={lang} t={t} />}</Suspense></div>}
      <p className="hear" aria-live="polite">{risk || open[0] ? t.willStop(machineName((risk ?? open[0]!).machine), clock(quantile((risk ?? open[0]!).forecast, 0.5))) : ""}</p>
    </main>
  );
}

const Arrow = () => <svg width="7" height="12" viewBox="0 0 7 12" aria-hidden><path d="M6 1 1 6l5 5" /></svg>;

/** A robot nobody has to worry about, or not yet. */
function Quiet({ w, machine, wear, width, height, t }: { w: World; machine: number; wear?: ReturnType<typeof wears>[number]; width: number; height: number; t: Words }) {
  if (w.down.some((d) => d.machine === machine)) return null;
  const kind = wear?.kind ?? "bearing";
  const f = FAULTS[kind];
  const s = wear ? seriesOf(wear, w.now) : calmSeries(machine, kind, w.now);
  const ticks = [];
  for (let h = Math.ceil((w.now - 230) / 60) * 60; h < w.now + 110; h += 60) ticks.push({ at: h, text: clock(h) });
  return <Trace t={s.t} y={s.y} limit={f.limit} unit={f.unit} digits={f.digits} now={w.now} from={w.now - 240} to={w.now + 120} forecast={null} width={width} height={height} ticks={ticks} words={{ limit: t.limit.toLowerCase() }} />;
}

/** The way to hand the job over: a link for this screen, a code for the technician's phone. */
function Hand({ href, who, t }: { href: string; who: string; t: Words }) {
  const code = useMemo(() => renderSVG(href, { border: 1, whiteColor: "transparent", blackColor: "#0a0b0d" }), [href]);
  return (
    <div className="hand">
      <a className="code" href={href} target="_blank" rel="noopener" aria-label={t.scan(who)} dangerouslySetInnerHTML={{ __html: code }} />
      <div>
        <a className="quiet" href={href} target="_blank" rel="noopener">{t.sheet}</a>
        <p>{t.scan(who)}</p>
      </div>
    </div>
  );
}

function Story({ w, risk, machine, lang, t, link, onSend, onUndo }: { w: World; risk: Risk | null; machine: number; lang: Lang; t: Words; link: (v: Visit) => string; onSend: (r: Risk, v: Choice) => void; onUndo: (id: string) => void }) {
  const near = robot >= 0;
  const down = w.down.find((d) => (near ? d.machine === machine : d.tripped));
  if (down) {
    const who = tech(down.who).name[lang];
    return (
      <>
        <h2>{down.tripped ? t.tripped(machineName(down.machine)) : t.repairing(who, machineName(down.machine))}</h2>
        <p>{down.tripped ? t.trippedMore(who, clock(down.to)) : t.repairingMore(clock(down.to))}</p>
      </>
    );
  }
  if (!risk) {
    const next = [...w.risks].filter((r) => r.visit).sort((a, b) => a.visit!.start - b.visit!.start)[0];
    if (near) return <><h2>{machineName(machine)}</h2><p>{w.heat[machine]! > 0.06 ? t.watchOut : t.calmOne}</p></>;
    return next ? (
      <><h2>{t.allPlanned}</h2><p>{t.nextVisit(tech(next.visit!.who).name[lang], machineName(next.machine), clock(next.visit!.start))}</p></>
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
      <h2>{t.willStop(machineName(risk.machine), clock(quantile(risk.forecast, 0.5)))}</h2>
      <p>
        {t.because(t.part[risk.kind](risk.axis), t.doing[risk.kind])} {t.early(clock(quantile(risk.forecast, 0.1)))}
      </p>
      {risk.visit ? (
        <div className="act">
          <span className="sent">{t.onTheWay(tech(risk.visit.who).name[lang], clock(risk.visit.start))}</span>
          {near && risk.visit.start > w.now && <Hand href={link(risk.visit)} who={tech(risk.visit.who).name[lang]} t={t} />}
          <button className="quiet" onClick={() => onUndo(risk.id)}>{t.undo}</button>
        </div>
      ) : (
        risk.advice && (
          <div className="act">
            <button className="go" onClick={() => onSend(risk, risk.advice!)}>{t.send(tech(risk.advice.who).name[lang], clock(risk.advice.start))}</button>
            <p className="why">
              {rest ? `${t.inPause[rest.why]} ` : beside ? `${t.sameStop(machineName(beside.machine))} ` : ""}{cost < 0.5 ? t.costsNothing : t.costs(t.cars(cost))} {t.alone(t.cars(risk.alone))}
            </p>
          </div>
        )
      )}
      {near && !risk.visit && <Others w={w} risk={risk} lang={lang} t={t} onSend={onSend} />}
    </>
  );
}

function Others({ w, risk, lang, t, onSend }: { w: World; risk: Risk; lang: Lang; t: Words; onSend: (r: Risk, v: Choice) => void }) {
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
