import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { quantile } from "../engine/forecast";
import { FAULTS, LINES, PLANT, machineName, nameOf, pauses, shiftOf } from "../engine/plant";
import type { Visit } from "../engine/plan";
import { calmSeries, seriesOf, wears, type World } from "../engine/world";
import type { MachineLook, View } from "../scene/PlantScene";
import { useBook } from "./book";
import { Arrow } from "./Hand";
import { jobIn, linkTo } from "./job";
import { Lead } from "./Lead";
import { Manager, Output } from "./Manager";
import { Operator } from "./Operator";
import { Sheet, Small } from "./Sheet";
import { useWindow } from "./size";
import { Stage, type Label } from "./Stage";
import { dutiesOf, Tech, type Duty } from "./Tech";
import { BELOW, Reading, ROW, rowsOf, Timeline, TOP, type Mode } from "./Timeline";
import { Trace } from "./Trace";
import { useShift } from "./useShift";
import { about, clock, ROLES, WORDS, type Lang, type Role, type Words } from "./words";

const Proof = lazy(() => import("./Proof").then((m) => ({ default: m.Proof })));
const Own = lazy(() => import("./Own").then((m) => ({ default: m.Own })));
const Engineer = lazy(() => import("./Engineer").then((m) => ({ default: m.Engineer })));

const firstLang = (): Lang => {
  const kept = localStorage.getItem("lang");
  return kept === "en" || kept === "th" ? kept : navigator.language.startsWith("th") ? "th" : "en";
};
const PLANTWIDE: View = { on: "plant" };
const list = (key: string): string[] => {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(x) ? x.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
};

export function App() {
  const shift = useShift();
  const book = useBook();
  const { world: w } = shift;
  const { w: width, h: height } = useWindow();
  const [lang, setLang] = useState<Lang>(firstLang);
  const [view, setView] = useState<View>(PLANTWIDE);
  const [ready, setReady] = useState(false);
  const [flat, setFlat] = useState(false);
  const [hash, setHash] = useState(location.hash);
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<Mode>("machine");
  const [met, setMet] = useState(() => localStorage.getItem("standstill-met") === "yes" || new URLSearchParams(location.search).has("met"));
  const [who, setWho] = useState<string | null>(() => localStorage.getItem("standstill-me"));
  const [duty, setDuty] = useState<Duty | null>(null);
  const [finished, setFinished] = useState(() => list("standstill-finished"));
  const t = WORDS[lang];
  const phone = width < 760;

  const page = hash === "#proof" ? "proof" : hash === "#own" ? "own" : null;
  const job = useMemo(() => jobIn(hash), [hash]);
  const coded = /^#report=([A-Z]\d+)$/.exec(hash)?.[1];
  const role: Role = coded ? "operator" : (ROLES.find((r) => hash === `#${r}`) ?? "lead");
  const over = page ?? (role === "engineer" ? "engineer" : null);
  const all = wears(shift.log.opened, w.now);
  const jobWear = job ? all.find((x) => x.id === job.id) : undefined;

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("lang", lang);
  }, [lang]);
  useEffect(() => {
    if (who) localStorage.setItem("standstill-me", who);
    else localStorage.removeItem("standstill-me");
  }, [who]);
  useEffect(() => localStorage.setItem("standstill-finished", JSON.stringify(finished)), [finished]);
  useEffect(() => {
    const at = PLANT.findIndex((m) => m.name === coded);
    if (at >= 0) setView({ on: "machine", id: at });
  }, [coded]);

  const out = useCallback(() => setView((v) => (v.on === "machine" ? { on: "line", id: PLANT[v.id]!.line } : PLANTWIDE)), []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (location.hash === "#proof" || location.hash === "#own") return history.back();
      if (menu) return setMenu(false);
      if (duty) return setDuty(null);
      out();
    };
    const turn = () => {
      // A job link opened in a tab that already runs a shift belongs to another shift.
      if (jobIn(location.hash)) location.reload();
      setHash(location.hash);
      setMenu(false);
      setDuty(null);
      scrollTo(0, 0);
    };
    addEventListener("keydown", esc);
    addEventListener("hashchange", turn);
    return () => (removeEventListener("keydown", esc), removeEventListener("hashchange", turn));
  }, [menu, duty]);
  useEffect(() => {
    if (!coded) setView(PLANTWIDE);
  }, [role]);

  // ── what the hall shows ──
  const looks = useMemo<MachineLook[]>(
    () => w.heat.map((heat, i) => {
      const r = w.risks.find((x) => x.machine === i) ?? w.down.find((x) => x.machine === i);
      const part = all.find((x) => x.machine === i && x.from <= w.now && (!r || x.id === r.id));
      return { heat: heat < 0.06 ? 0 : Math.min(1, 0.12 + heat * 0.95), axis: part?.axis ?? 2, kind: part?.kind ?? "bearing", stopped: w.down.some((d) => d.machine === i) };
    }),
    [w],
  );
  const running = useMemo(() => {
    const stops = w.stops.map((s) => ({ line: PLANT[s.machine]!.line, from: s.from, to: s.to }));
    const rests = pauses(w.now - 100, w.now + 1);
    return (line: number, m: number) => !rests.some((p) => m >= p.from && m < p.to) && !stops.some((s) => s.line === line && m >= s.from && m < s.to);
  }, [w]);

  const meeting = role === "lead" && !met && !job && !over;
  const technicianAt = role === "tech" && who ? dutiesOf(w, who).filter((d) => !finished.includes(d.id))[0] : undefined;
  const seen: View = jobWear ? { on: "machine", id: jobWear.machine } : duty ? { on: "machine", id: duty.machine } : view.on === "plant" && technicianAt ? { on: "machine", id: technicianAt.machine } : view;
  const machine = seen.on === "machine" ? seen.id : -1;
  const line = seen.on === "line" ? seen.id : machine >= 0 ? PLANT[machine]!.line : -1;

  const labels: Label[] = [];
  const quiet = meeting || job || duty || (role === "tech" && machine >= 0) || role === "engineer";
  if (!quiet && machine < 0) {
    const here = (m: number) => line < 0 || PLANT[m]!.line === line;
    const open = w.risks.filter((r) => here(r.machine));
    if (role !== "manager")
      for (const d of w.down.filter((x) => here(x.machine)).slice(0, 3)) labels.push({ key: `m${d.machine}`, machine: d.machine, name: machineName(d.machine), note: `${nameOf(d.who, w.now, lang)} ${clock(d.to)}`, tone: d.tripped ? "stopped" : "sent", to: { on: "machine", id: d.machine } });
    if (role === "lead")
      open.slice(0, phone ? 3 : 5).forEach((r, i) => labels.push({ key: `m${r.machine}`, machine: r.machine, name: machineName(r.machine), note: r.visit ? `${nameOf(r.visit.who, r.visit.start, lang)} ${clock(r.visit.start)}` : t.span(quantile(r.forecast, 0.5) - w.now), tone: r.visit ? "sent" : i === 0 || !open.slice(0, i).some((x) => !x.visit) ? "hot" : "plain", to: { on: "machine", id: r.machine } }));
    if (line < 0 && !phone)
      LINES.forEach((l, i) => {
        const s = w.lines[i]!;
        const down = s.down.find((d) => d.tripped) ?? s.down[0];
        const note = role === "manager" ? (s.cars ? `−${s.cars}` : "") : down ? (s.shortAt && s.shortAt > w.now ? t.state.short(clock(s.shortAt)) : t.state.down(machineName(down.machine))) : "";
        labels.push({ key: `l${i}`, line: i, name: t.line[l.id], note, tone: down?.tripped ? "stopped" : "plain", to: { on: "line", id: i } });
      });
    if (line >= 0 && role === "operator") PLANT.forEach((m, i) => m.line === line && labels.push({ key: `m${i}`, machine: i, name: m.name, note: "", tone: "plain", to: { on: "machine", id: i } }));
  }

  // ── room on the page ──
  const risk = role === "lead" ? (w.risks.find((r) => r.machine === machine) ?? null) : null;
  const chart = role === "manager" ? Math.round(Math.min(260, height * 0.3)) : role === "lead" && machine >= 0 && !job ? (phone ? 260 : Math.round(Math.min(330, height * 0.38))) : 0;
  const most = phone ? 4 : height < 720 ? 3 : 5;
  const rows = rowsOf(w, mode, most);
  const strip = role === "lead" && machine < 0 && !job && !meeting ? TOP + rows * ROW + BELOW : 0;
  const picture = Math.round(height * (meeting ? 0.5 : job || duty || role === "operator" ? 0.3 : 0.4));

  const begin = () => (localStorage.setItem("standstill-met", "yes"), setMet(true));
  const fast = shift.speed > 1;
  const go = (v: View | "out") => (v === "out" ? out() : setView(v));
  const extra = (
    <>
      <a href="#proof">{t.proof}</a>
      <a href="#own">{t.own}</a>
      {(shift.log.visits.length > 0 || shift.log.reports.length > 0 || w.stops.length > 0 || shift.ahead() > 5) && <button onClick={() => (shift.restart(), setView(PLANTWIDE), setMenu(false), setFinished([]))}>{t.over}</button>}
    </>
  );
  const pace = <button onClick={() => (shift.setSpeed(fast ? 1 : 480), setMenu(false))} aria-pressed={fast}>{fast ? t.normal : t.faster}</button>;
  const tongue = <button onClick={() => setLang(lang === "en" ? "th" : "en")} lang={lang === "en" ? "th" : "en"}>{lang === "en" ? "ไทย" : "English"}</button>;
  const roles = ROLES.map((r) => <a key={r} href={r === "lead" ? "#" : `#${r}`} aria-current={r === role && !page ? "page" : undefined}>{t.role[r]}</a>);

  const finish = (id: string) => (setFinished((f) => [...f, id]), undefined);
  const dutyWear = duty && all.find((x) => x.id === duty.id);
  const back = machine >= 0 || line >= 0;

  let story;
  if (job) story = jobWear ? <Sheet id={job.id} start={job.start} who={job.who} wear={jobWear} now={w.now} book={book} lang={lang} t={t} /> : <><h2>{t.gone}</h2><p>{t.goneMore}</p></>;
  else if (meeting) story = (
    <>
      <h2>{t.meet.map((x) => <span key={x}>{x} </span>)}</h2>
      <p>{t.meetMore}</p>
      <div className="act"><button className="go" onClick={begin}>{t.begin}</button></div>
      <p className="small">{t.meetNote}</p>
    </>
  );
  else if (role === "tech" && duty) story = (
    <>
      <button className="back" onClick={() => setDuty(null)}><Arrow />{t.role.tech}</button>
      {duty.errand ? <Small errand={duty.errand} t={t} onDone={() => (finish(duty.id), setDuty(null))} /> : dutyWear ? <Sheet id={duty.id} start={duty.from} who={who!} wear={dutyWear} now={w.now} book={book} lang={lang} t={t} onDone={() => finish(duty.id)} /> : <><h2>{t.gone}</h2><p>{t.goneMore}</p></>}
    </>
  );
  else if (role === "tech") story = <Tech w={w} who={who} finished={finished} lang={lang} t={t} onWho={setWho} onOpen={setDuty} />;
  else if (role === "operator") story = <Operator w={w} reports={shift.log.reports} machine={machine} line={line} phone={phone} lang={lang} t={t} onMachine={(m) => (m < 0 && coded ? (location.hash = "#operator") : null, setView(m < 0 ? PLANTWIDE : { on: "machine", id: m }))} onLine={(l) => setView(view.on === "line" && view.id === l ? PLANTWIDE : { on: "line", id: l })} onReport={shift.report} />;
  else if (role === "manager") story = <Manager w={w} t={t} onLine={(l) => setView({ on: "line", id: l })} />;
  else story = <Lead key={machine} w={w} line={line} machine={machine} lang={lang} t={t} link={(v: Visit) => linkTo(v, shift.log.opened, shift.ahead())} onSend={shift.send} onUndo={shift.recallVisit} />;

  return (
    <main
      className={`${ready ? "ready" : ""} is-${job ? "job" : role}${machine >= 0 ? " near" : ""}${meeting ? " meeting" : ""}${job || duty ? " job" : ""}${flat ? " flat" : ""}${over ? " covered" : ""}`}
      style={{ "--picture": `${picture}px`, "--strip": `${strip || chart}px` } as React.CSSProperties}
      lang={lang}
    >
      <div className="behind" inert={!!over}>
        {!flat && (
          <Stage
            looks={looks}
            view={seen}
            lead={w.risks[0]?.machine ?? 5}
            minute={w.now}
            running={running}
            inset={{ left: phone ? 0 : meeting ? 380 : 440, bottom: phone ? 30 : chart || strip, top: phone ? 52 : 70 }}
            labels={labels}
            live={!job && !meeting && !duty && !over}
            hidden={!!over}
            onFail={() => (setFlat(true), setReady(true))}
            onView={go}
            onReady={() => setReady(true)}
          />
        )}
        <div className="shade" />
        <div className="over">
          <section className="story" key={`${role}${meeting ? "meet" : ""}${duty?.id ?? ""}${role === "operator" ? "" : seen.on === "plant" ? "" : seen.on + seen.id}`}>
            {back && !job && !duty && (role === "lead" || role === "manager") && <button className="back" onClick={out}><Arrow />{machine >= 0 ? t.back.line(t.line[LINES[line]!.id]) : t.back.plant}</button>}
            {story}
          </section>
          {(strip > 0 || chart > 0) && (
            <footer>
              {strip > 0 && (
                <div className="modes">
                  {mode === "person" && <span>{t.load[w.work.load]}{w.work.held.length > 0 ? ` ${t.held(w.work.held.length)}` : ""}</span>}
                  <button aria-pressed={mode === "machine"} onClick={() => setMode("machine")}>{t.byMachine}</button>
                  <button aria-pressed={mode === "person"} onClick={() => setMode("person")}>{t.byPerson}</button>
                  <div className="ledger">
                    {flat && <p>{t.noScene}</p>}
                    {w.carsUnplanned + w.cars > 0 && <p>{t.so(t.cars(w.cars), t.cars(w.carsUnplanned))}</p>}
                    {w.risks.length > 0 && <p>{t.nobody} <b>{t.cars(w.ahead.nobody)}</b></p>}
                    {w.risks.length > 0 && <p>{t.withPlan} <b className="strong">{t.cars(w.ahead.planned)}</b></p>}
                  </div>
                </div>
              )}
              {role === "manager" ? (
                <Output w={w} width={width} height={chart} t={t} />
              ) : machine < 0 ? (
                <Timeline world={w} width={width} most={most} mode={mode} line={line} lang={lang} words={t} onPick={(m) => setView({ on: "machine", id: m })} onMove={(_, v) => shift.send([v])} />
              ) : risk ? (
                <Reading world={w} risk={risk} series={seriesOf(all.find((x) => x.id === risk.id)!, w.now)} width={width} height={chart} words={t} onPlace={(v) => shift.send([v])} />
              ) : (
                <Quiet w={w} machine={machine} wear={all.find((x) => x.machine === machine && x.from <= w.now && !w.stops.some((s) => s.id === x.id))} width={width} height={chart} t={t} />
              )}
            </footer>
          )}
        </div>
      </div>
      <header>
        <h1><a href="#" onClick={() => setView(PLANTWIDE)}>Standstill</a></h1>
        <p className="time"><b>{clock(w.now)}</b> <span>{t.shift[shiftOf(w.now)]}</span></p>
        {page ? (
          <nav><a href="#">{t.close}</a></nav>
        ) : job ? (
          <nav>{tongue}</nav>
        ) : phone ? (
          <nav>{!meeting && !menu && <span className="as">{t.role[role]}</span>}<button aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? t.close : t.menu}</button></nav>
        ) : (
          <>
            {!meeting && <nav className="roles">{roles}</nav>}
            <nav className="tools">{!meeting && pace}{tongue}<button aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? t.close : t.moreMenu}</button></nav>
          </>
        )}
        {menu && !phone && <div className="drop" onClick={() => setMenu(false)}>{extra}</div>}
      </header>
      {menu && phone && <div className="menu"><nav className="roles" onClick={() => setMenu(false)}>{roles}</nav><nav>{pace}{extra}{tongue}</nav></div>}
      {over && <div className="sheetpage"><Suspense>{over === "proof" ? <Proof lang={lang} t={t} /> : over === "own" ? <Own lang={lang} t={t} /> : <Engineer book={book} lang={lang} t={t} />}</Suspense></div>}
      <p className="hear" aria-live="polite">{w.risks[0] && role === "lead" ? t.hear(machineName(w.risks[0].machine), about(quantile(w.risks[0].forecast, 0.5))) : ""}</p>
    </main>
  );
}

/** A machine nobody has to worry about, or not yet. */
function Quiet({ w, machine, wear, width, height, t }: { w: World; machine: number; wear?: ReturnType<typeof wears>[number]; width: number; height: number; t: Words }) {
  if (w.down.some((d) => d.machine === machine)) return null;
  const kind = wear?.kind ?? "bearing";
  const f = FAULTS[kind];
  const s = wear ? seriesOf(wear, w.now) : calmSeries(machine, kind, w.now);
  const ticks = [];
  for (let h = Math.ceil((w.now - 230) / 60) * 60; h < w.now + 110; h += 60) ticks.push({ at: h, text: clock(h) });
  return <Trace t={s.t} y={s.y} limit={f.limit} unit={f.unit} digits={f.digits} now={w.now} from={w.now - 240} to={w.now + 120} left={width < 760 ? 20 : 480} forecast={null} width={width} height={height} ticks={ticks} words={{ limit: t.limit.toLowerCase() }} />;
}
