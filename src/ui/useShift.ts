import { useEffect, useMemo, useRef, useState } from "react";
import type { Visit } from "../engine/plan";
import { world, type Log } from "../engine/world";
import { jobIn } from "./job";

const KEY = "standstill-shift";
const LONGEST = 16 * 60;

/** The wall clock where the visitor is, in minutes. */
const wall = () => Date.now() / 60000 - new Date().getTimezoneOffset();

type Saved = Log & { ahead: number };

function recall(): Saved {
  if (!jobIn(location.hash)) try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (s && Array.isArray(s.visits) && wall() + s.ahead - s.opened < LONGEST && wall() + s.ahead >= s.opened) return s;
  } catch {
    // A shift that cannot be read is a new shift.
  }
  const job = jobIn(location.hash);
  if (job) return { opened: job.opened, ahead: job.ahead, visits: [] };
  const forced = Number(new URLSearchParams(location.search).get("at"));
  const start = Math.floor(wall());
  const ahead = Number.isFinite(forced) && forced > 0 ? Math.floor(start / 1440) * 1440 + forced - start : 0;
  return { opened: start + ahead, visits: [], ahead };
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
      c.ahead += (w - c.last) * (speed - 1);
      c.last = w;
      setMinute(Math.floor((w + c.ahead) / (speed > 1 ? 4 : 1)) * (speed > 1 ? 4 : 1));
    }, speed > 1 ? 120 : 1000);
    return () => clearInterval(id);
  }, [speed]);

  useEffect(() => {
    if (jobIn(location.hash)) return;
    const keep = () => localStorage.setItem(KEY, JSON.stringify({ ...saved, ahead: clock.current.ahead }));
    keep();
    addEventListener("pagehide", keep);
    return () => removeEventListener("pagehide", keep);
  }, [saved, speed]);

  const now = Math.max(minute, saved.opened);
  const said = useRef<Visit[]>([]);
  const w = useMemo(() => {
    const next = world(saved, now, said.current);
    said.current = next.risks.flatMap((r) => (r.advice ? [r.advice] : []));
    return next;
  }, [saved, now]);

  // Running ahead stops by itself when somebody has to decide something.
  const waiting = w.risks.filter((r) => !r.visit).map((r) => r.id).concat(w.down.filter((d) => d.tripped).map((d) => `x${d.id}`));
  const known = useRef(new Set(waiting));
  useEffect(() => {
    const fresh = waiting.some((id) => !known.current.has(id));
    known.current = new Set(waiting);
    if (fresh) setSpeed(1);
  }, [waiting.join()]);

  return {
    world: w,
    log: saved,
    speed,
    setSpeed,
    /** Minutes the shift has been run ahead of the wall clock. */
    ahead: () => clock.current.ahead,
    send: (vs: Visit[]) => setSaved((s) => ({ ...s, visits: [...s.visits.filter((v) => !vs.some((x) => x.id === v.id)), ...vs.map(({ id, machine, kind, who, start, minutes }) => ({ id, machine, kind, who, start, minutes }))] })),
    recallVisit: (id: string) => setSaved((s) => ({ ...s, visits: s.visits.filter((v) => v.id !== id) })),
    restart: () => {
      clock.current = { ahead: 0, last: wall() };
      const start = Math.floor(wall());
      said.current = [];
      setMinute(start);
      setSpeed(1);
      setSaved({ opened: start, visits: [], ahead: 0 });
    },
  };
}
