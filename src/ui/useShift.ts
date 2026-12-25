import { useEffect, useMemo, useRef, useState } from "react";
import type { Visit } from "../engine/plan";
import { world, type Log } from "../engine/world";

const KEY = "standstill-shift";
const LONGEST = 16 * 60;

/** The wall clock where the visitor is, in minutes. */
const wall = () => Date.now() / 60000 - new Date().getTimezoneOffset();

type Saved = Log & { ahead: number };

function recall(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (s && Array.isArray(s.visits) && wall() + s.ahead - s.opened < LONGEST && wall() + s.ahead >= s.opened) return s;
  } catch {
    // A shift that cannot be read is a new shift.
  }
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
      setMinute(Math.floor((w + c.ahead) / (speed > 1 ? 2 : 1)) * (speed > 1 ? 2 : 1));
    }, speed > 1 ? 120 : 1000);
    return () => clearInterval(id);
  }, [speed]);

  useEffect(() => {
    const keep = () => localStorage.setItem(KEY, JSON.stringify({ ...saved, ahead: clock.current.ahead }));
    keep();
    addEventListener("pagehide", keep);
    return () => removeEventListener("pagehide", keep);
  }, [saved, speed]);

  const now = Math.max(minute, saved.opened);
  const w = useMemo(() => world(saved, now), [saved, now]);

  return {
    world: w,
    log: saved,
    speed,
    setSpeed,
    /** Minutes with their fraction, for anything that moves smoothly. */
    exact: () => wall() + clock.current.ahead,
    send: (vs: Visit[]) => setSaved((s) => ({ ...s, visits: [...s.visits.filter((v) => !vs.some((x) => x.id === v.id)), ...vs.map(({ id, robot, kind, who, start, minutes }) => ({ id, robot, kind, who, start, minutes }))] })),
    recallVisit: (id: string) => setSaved((s) => ({ ...s, visits: s.visits.filter((v) => v.id !== id) })),
    restart: () => {
      clock.current = { ahead: 0, last: wall() };
      const start = Math.floor(wall());
      setMinute(start);
      setSpeed(1);
      setSaved({ opened: start, visits: [], ahead: 0 });
    },
  };
}
