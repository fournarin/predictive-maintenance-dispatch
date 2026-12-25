import { useCallback, useEffect, useState } from "react";

export function useWindow() {
  const [s, set] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const f = () => set({ w: innerWidth, h: innerHeight });
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  return s;
}

/** The width an element has been given, for drawings that have to fill it. */
export function useWide(): [(el: HTMLElement | null) => void, number] {
  const [w, set] = useState(0);
  const [el, take] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => set(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [useCallback((e) => take(e), []), w];
}
