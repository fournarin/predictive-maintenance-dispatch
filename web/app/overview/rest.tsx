"use client";

import { useEffect, useRef, useState } from "react";

/**
 * How many questions the card has no room for, in the link that leads to them.
 *
 * The list shows whole rows only (control.css), so without this a reader sees
 * two of four and nothing says there are more; and a row that is out of sight
 * must also be out of the way of the Tab key. Without a script the link says
 * "all orders", which is still where they are.
 */
export function Rest({ all }: { all: string }) {
  const at = useRef<HTMLSpanElement>(null);
  const [rest, setRest] = useState(0);
  useEffect(() => {
    const card = at.current?.closest(".ctl-next");
    if (!card) return;
    const list = card.querySelector<HTMLElement>(".ctl-queue");
    if (!list) return;
    const fit = () => {
      const rows = [...list.children] as HTMLElement[];
      rows.forEach((row) => (row.hidden = false));
      const left = rows[0]?.offsetLeft ?? 0;
      // A row that did not fit has been wrapped into a second column.
      const out = rows.filter((row) => row.offsetLeft > left);
      out.forEach((row) => (row.hidden = true));
      setRest(out.length);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(card);
    return () => watch.disconnect();
  });
  return <span ref={at}>{rest > 0 ? `ดูอีก ${rest} เรื่อง` : all}</span>;
}
