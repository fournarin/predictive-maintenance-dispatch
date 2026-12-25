import { useCallback, useEffect, useState } from "react";
import { AT_FIRST, type Title } from "./procedure";

const KEY = "standstill-book";

/** What the engineer has settled, and what technicians have said about it. */
export type Remark = { title: Title; step: number; machine: number; who: string; at: number };
export type Shelf = { state: Partial<Record<Title, "approved" | "draft">>; ticks: Partial<Record<Title, number[]>>; remarks: Remark[] };
const EMPTY: Shelf = { state: {}, ticks: {}, remarks: [] };

const read = (text: string | null): Shelf => {
  try {
    const s = JSON.parse(text ?? "null") as Shelf | null;
    return s && s.state && s.ticks && Array.isArray(s.remarks) ? s : EMPTY;
  } catch {
    return EMPTY;
  }
};

/** The book of approved steps, the same in every window of this browser. */
export function useBook() {
  const [shelf, set] = useState(() => read(localStorage.getItem(KEY)));
  useEffect(() => {
    const heard = (e: StorageEvent) => e.key === KEY && set(read(e.newValue));
    addEventListener("storage", heard);
    return () => removeEventListener("storage", heard);
  }, []);
  const write = useCallback((f: (s: Shelf) => Shelf) => set((s) => {
    const next = f(s);
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  }), []);
  return { shelf, write, stateOf: (t: Title) => shelf.state[t] ?? AT_FIRST[t] };
}
export type BookOf = ReturnType<typeof useBook>;
