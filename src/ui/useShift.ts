import { useEffect, useMemo, useRef, useState } from "react";
import { MACHINES } from "../engine/plant";
import type { Visit } from "../engine/plan";
import { standing, world, type Log } from "../engine/world";
import type { Errand, Report } from "../engine/work";
import { jobIn } from "./job";

const KEY = "standstill-shift";
/** A shift left alone for longer than this starts afresh. */
const LONGEST = 8 * 60;

/** The wall clock where the visitor is, in minutes. */
const wall = () => Date.now() / 60000 - new Date().getTimezoneOffset();

/** `ahead`: minutes the shift has been run ahead of the wall clock. `sat`: when somebody last had it open, by the wall clock. */
type Saved = Log & { ahead: number; sat: number };

const number = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const sound = (v: Visit) => !!v && typeof v.id === "string" && typeof v.who === "string" && number(v.start) && number(v.minutes) && number(v.machine) && v.machine >= 0 && v.machine < MACHINES;

function read(text: string | null): Saved | null {
  try {
    const s = JSON.parse(text ?? "null") as Saved | null;
    if (!s || !number(s.opened) || !number(s.ahead) || !number(s.sat) || ![s.visits, s.reports, s.done].every(Array.isArray)) return null;
    return { ...s, visits: s.visits.filter((v) => sound(v) && number(v.made)), done: s.done.filter((e) => number(e?.start)), reports: s.reports.filter((r) => number(r?.at)) };
  } catch {
    return null; // A shift that cannot be read is a new shift.
  }
}

const fresh = (ahead = 0): Saved => ({ opened: Math.floor(wall() + ahead), ahead, sat: wall(), visits: [], reports: [], done: [] });

function recall(): Saved {
  const job = jobIn(location.hash);
  if (job) return { ...fresh(), opened: job.opened, ahead: job.ahead };
  const s = read(localStorage.getItem(KEY));
  if (s && wall() - s.sat < LONGEST && wall() + s.ahead >= s.opened) return s;
  // ?at=600 opens the plant at ten in the morning, for pictures and tests.
  const at = Number(new URLSearchParams(location.search).get("at"));
  const start = Math.floor(wall());
  return fresh(Number.isFinite(at) && at > 0 ? Math.floor(start / 1440) * 1440 + at - start : 0);
}

export type Shift = ReturnType<typeof useShift>;

/** The shift as it runs: the clock, who has been sent, and everything the plant makes of it. */
export function useShift() {
  const [saved, setSaved] = useState(recall);
  const [speed, setSpeed] = useState(1);
  const clock = useRef({ ahead: saved.ahead, last: wall() });
  const [minute, setMinute] = useState(() => Math.floor(wall() + saved.ahead));

  useEffect(() => {
    const id = setInterval(() => {
      const w = wall();
      const c = clock.current;
      // A computer that slept does not run the plant ahead for the time it was away.
      c.ahead += Math.min(w - c.last, 0.05) * (speed - 1);
      c.last = w;
      const every = speed > 1 ? 4 : 1;
      setMinute((m) => Math.max(m, Math.floor((w + c.ahead) / every) * every));
    }, speed > 1 ? 120 : 1000);
    return () => clearInterval(id);
  }, [speed]);

  // Every screen of the same browser shows the same shift: what the operator reports, the shift lead sees.
  const heardOf = useRef(false);
  const keep = useRef(() => {});
  keep.current = () => {
    if (!jobIn(location.hash)) localStorage.setItem(KEY, JSON.stringify({ ...saved, ahead: clock.current.ahead, sat: wall() }));
  };
  useEffect(() => {
    // What was just heard from another window is already on record.
    if (heardOf.current) heardOf.current = false;
    else keep.current();
  }, [saved, speed, speed > 1 ? minute : 0]);
  useEffect(() => {
    const leave = () => document.visibilityState === "hidden" && keep.current();
    const heard = (e: StorageEvent) => {
      if (e.key !== KEY || jobIn(location.hash)) return;
      const s = read(e.newValue);
      if (!s) return;
      heardOf.current = true;
      clock.current = { ahead: s.ahead, last: wall() };
      setSaved((mine) => (mine.opened !== s.opened ? (setMinute(Math.floor(wall() + s.ahead)), s) : s));
    };
    addEventListener("visibilitychange", leave);
    addEventListener("storage", heard);
    return () => (removeEventListener("visibilitychange", leave), removeEventListener("storage", heard));
  }, []);

  const now = Math.max(minute, saved.opened);
  const said = useRef<Visit[]>([]);
  const w = useMemo(() => {
    const next = world(saved, now, said.current);
    said.current = next.risks.flatMap((r) => (r.advice ? [r.advice] : []));
    return next;
  }, [saved, now]);

  // Work that can wait is handed out by itself. Once it is about to start it stays as it is.
  useEffect(() => {
    const due = w.work.given.filter((e) => e.start <= now + 10 && !saved.done.some((d) => d.id === e.id));
    if (due.length) setSaved((s) => ({ ...s, done: [...s.done, ...due.filter((e) => !s.done.some((d) => d.id === e.id))] }));
  }, [w]);

  // Running ahead stops by itself when somebody has to decide something.
  const waiting = w.risks.filter((r) => !r.visit).map((r) => r.id).concat(w.down.filter((d) => d.tripped).map((d) => `x${d.id}`));
  const known = useRef(new Set(waiting));
  useEffect(() => {
    const news = waiting.some((id) => !known.current.has(id));
    known.current = new Set(waiting);
    if (news) setSpeed(1);
  }, [waiting.join()]);

  return {
    world: w,
    log: saved,
    speed,
    setSpeed,
    ahead: () => clock.current.ahead,
    send: (vs: Visit[]) =>
      setSaved((s) => ({
        ...s,
        visits: [
          // A visit that is moved counts as called back at the moment it was moved.
          ...s.visits.map((v) => (v.undone === undefined && vs.some((x) => x.id === v.id) ? { ...v, undone: now } : v)),
          ...vs.map(({ id, machine, kind, who, start, minutes }) => ({ id, machine, kind, who, start, minutes, made: now })),
        ],
      })),
    recallVisit: (id: string) => setSaved((s) => ({ ...s, visits: s.visits.map((v) => (v.id === id && v.undone === undefined ? { ...v, undone: now } : v)) })),
    report: (r: Omit<Report, "id" | "at">) => {
      const full: Report = { ...r, id: `${r.machine}-${now}`, at: now };
      setSaved((s) => ({ ...s, reports: [...s.reports.filter((x) => x.id !== full.id), full] }));
      return full;
    },
    sent: standing(saved.visits),
    restart: () => {
      clock.current = { ahead: 0, last: wall() };
      said.current = [];
      setMinute(Math.floor(wall()));
      setSpeed(1);
      setSaved(fresh());
    },
  };
}
export type { Errand };
