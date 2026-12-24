import type { ReactNode } from "react";

import { OUTCOME } from "@/lib/display";

import { people, titleOf, type Row } from "./rows";

/** The panel for the two piles the control room has no question for: work the round holds back, and work that is done. */
export function Panel({ row }: { row: Row }) {
  const { job } = row;
  const where = [job?.station_name ?? job?.station, job?.line_name && `สาย${job.line_name}`, job?.machine_id].filter(Boolean).join(" · ");
  if (row.kind === "held") {
    return (
      <Frame kind="ระบบกันไว้ก่อน" title={titleOf(row)} where={where}>
        {row.why && <p>{row.why}</p>}
        {/* Releasing held work needs a reason (ADR-059). */}
        <form method="post" action="/overview/release" className="ctl-aside">
          <input type="hidden" name="ref" value={row.ref} />
          <label>
            <span className="label">ทำไมต้องปล่อยตอนนี้</span>
            <textarea className="input" name="reason" rows={2} required placeholder="เช่น สายหยุดรอชิ้นนี้อยู่" />
          </label>
          <button type="submit" className="btn primary ctl-go">
            ปล่อยงานนี้
          </button>
        </form>
      </Frame>
    );
  }
  const done = row.finished;
  return (
    <Frame kind={done ? `ปิด ${done.closed_when}` : "งานในกะนี้"} title={titleOf(row)} where={where}>
      <div className="ctl-under">
        <p>
          <b>{done ? (OUTCOME[done.outcome] ?? done.outcome) : people(row).join(" และ ")}</b>
          {done && <span className="label">{`ปิดงานโดย ${people(row).join(" และ ")}`}</span>}
        </p>
        {done?.note && <p>{done.note}</p>}
      </div>
    </Frame>
  );
}

function Frame({ kind, title, where, children }: { kind: string; title: string; where: string; children: ReactNode }) {
  return (
    <section className="ctl-ask" aria-labelledby="ask-h">
      <p className="ctl-kind">{kind}</p>
      <h2 id="ask-h">{title}</h2>
      <p className="ctl-where">{where}</p>
      {children}
    </section>
  );
}
