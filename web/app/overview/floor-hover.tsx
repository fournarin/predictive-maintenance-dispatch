"use client";

import { useRef, useState, type ReactNode } from "react";

import type { MachineMark } from "@/lib/control";

type Tip = { x: number; y: number; below: boolean; machine: MachineMark; station: string | null };

const SAYS: Readonly<Record<MachineMark["state"], string>> = {
  normal: "ปกติ",
  predicted: "คาดว่าจะเกินเกณฑ์",
  over_threshold: "เกินเกณฑ์แล้ว",
  reported: "มีคนแจ้งซ่อม",
};

/** Points at a machine, and it says what it is, what is wrong and which order answers it. */
export function FloorHover({ machines, children }: { machines: Record<string, { machine: MachineMark; station: string | null }>; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  function show(target: EventTarget) {
    const mark = target instanceof Element ? target.closest<SVGElement>("[data-m]") : null;
    const found = mark ? machines[mark.dataset.m ?? ""] : undefined;
    if (!mark || !found || !box.current) return setTip(null);
    const at = mark.getBoundingClientRect();
    const frame = box.current.getBoundingClientRect();
    const below = at.top - frame.top < 96;
    setTip({
      x: Math.min(Math.max(at.left + at.width / 2 - frame.left, 130), frame.width - 130),
      y: below ? at.bottom - frame.top : at.top - frame.top,
      below,
      ...found,
    });
  }

  return (
    <div className="ctl-floor-scroll" ref={box} onPointerOver={(event) => show(event.target)} onPointerLeave={() => setTip(null)} onFocus={(event) => show(event.target)} onBlur={() => setTip(null)}>
      {children}
      {tip && (
        <div className={tip.below ? "ctl-tip below" : "ctl-tip"} style={{ left: tip.x, top: tip.y }} aria-hidden="true">
          <b>{tip.machine.machine_id}</b> <span className="label">{tip.station}</span>
          <span>{tip.machine.title ?? SAYS[tip.machine.state]}</span>
          {(tip.machine.at_it.length > 0 || tip.machine.order_ref) && (
            <span className="label">{[tip.machine.at_it.length > 0 ? `${tip.machine.at_it.join(", ")} กำลังซ่อม` : null, tip.machine.order_ref].filter(Boolean).join(" · ")}</span>
          )}
        </div>
      )}
    </div>
  );
}
