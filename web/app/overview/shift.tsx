import Link from "next/link";

import type { Floor, PersonOnShift } from "@/lib/control";
import { clock, freeAt, lay, ticks } from "@/lib/v3/shift";

/**
 * The shift's people on the shift's clock (ADR-158): what each has done, what
 * they are on and until about when, and what has been offered to them. It is the
 * answer to "who is free, and when is the next one", which a load percentage was
 * never able to give.
 */
export function Shift({ floor, href }: { floor: Floor; href: (machine: string) => string }) {
  const { shift_starts_at: from, shift_ends_at: to, timezone } = floor;
  if (!from || !to) return <p className="label">ตอนนี้อยู่นอกเวลากะ</p>;
  if (floor.people.length === 0) return <p className="label">ยังไม่มีช่างลงชื่อในกะนี้</p>;
  const start = Date.parse(from);
  const end = Date.parse(to);
  const now = Date.parse(floor.at);
  const at = (ms: number) => `${(((ms - start) / (end - start)) * 100).toFixed(2)}%`;
  return (
    <div className="ctl-shift">
      <div className="ctl-shift-axis" aria-hidden="true">
        {ticks(start, end).filter((one) => Math.abs(one - now) > (end - start) / 12).map((one) => (
          <span key={one} style={{ left: at(one) }}>
            {clock(one, timezone)}
          </span>
        ))}
      </div>
      <ul>
        {floor.people.map((person) => (
          <Row key={person.user} person={person} start={start} end={end} now={now} at={at} timezone={timezone} href={href} />
        ))}
      </ul>
      <span className="ctl-now" style={{ "--at": (now - start) / (end - start) } as React.CSSProperties}>
        <b>{clock(now, timezone)}</b>
      </span>
    </div>
  );
}

function Row({ person, start, end, now, at, timezone, href }: { person: PersonOnShift; start: number; end: number; now: number; at: (ms: number) => string; timezone: string; href: (machine: string) => string }) {
  const bars = lay(person.stretches, start, end, now);
  const working = bars.find((one) => one.state === "now");
  const says = working ? `${working.machine_id} ${freeAt(working.until, now, timezone)}` : person.stretches.some((one) => one.state === "held") ? "มีงานรอเริ่ม" : "ว่าง";
  return (
    <li>
      <span className="ctl-shift-who">
        {person.name}
        <span className={working ? "label" : "label ctl-free"}>{says}</span>
      </span>
      <span className="ctl-shift-row">
        {bars.map((one) => (
          <Link
            key={`${one.ref}-${one.from}`}
            className={`ctl-bar ${one.state}`}
            href={href(one.machine_id)}
            style={{ left: at(one.from), width: `${(((one.until - one.from) / (end - start)) * 100).toFixed(2)}%` }}
            title={`${one.machine_id} · ${one.title}`}
            aria-label={`${one.machine_id} ${one.title} ${{ done: "เสร็จแล้ว", now: "กำลังทำ", held: "รอเริ่ม", offered: "ระบบเสนอ รอคุณยืนยัน" }[one.state]}`}
          >
            <span>{short(one.machine_id, (one.until - one.from) / (end - start))}</span>
          </Link>
        ))}
      </span>
    </li>
  );
}

/** The machine's number, as much of it as the bar has room for; its label and tooltip always say it whole. */
function short(machine: string, share: number): string {
  if (share < 0.075) return "";
  return share < 0.15 ? machine.replace(/^\D+/, "") : machine;
}
