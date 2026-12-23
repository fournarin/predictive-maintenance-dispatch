import Link from "next/link";

import type { Floor, PersonOnShift } from "@/lib/control";
import { clock, freeAt, lay, spell, ticks } from "@/lib/v3/shift";

const SAYS = { done: "เสร็จแล้ว", now: "กำลังทำ", held: "ส่งแล้ว ยังไม่เริ่ม", offered: "ระบบเสนอ รอคุณยืนยัน" } as const;

/**
 * The shift's people on the shift's clock (ADR-158): what each is on and until
 * about when, what they were sent, and what has been offered to them. The hour
 * behind and the five ahead, because the question it answers is who is free
 * next; a load percentage was never able to say that.
 */
export function Shift({ floor, href }: { floor: Floor; href: (machine: string) => string }) {
  const { shift_starts_at: from, shift_ends_at: to, timezone } = floor;
  if (!from || !to) return <p className="label">ตอนนี้อยู่นอกเวลากะ</p>;
  if (floor.people.length === 0) return <p className="label">ยังไม่ได้จัดช่างลงกะนี้ งานใหม่จะยังไม่มีคนรับ</p>;
  const now = Date.parse(floor.at);
  const { start, end } = spell(Date.parse(from), Date.parse(to), now);
  const at = (ms: number) => `${(((ms - start) / (end - start)) * 100).toFixed(2)}%`;
  return (
    <div className="ctl-shift">
      <div className="ctl-shift-axis" aria-hidden="true">
        {ticks(Date.parse(from), Date.parse(to))
          .filter((one) => one >= start && one < end && Math.abs(one - now) > (end - start) / 5)
          .map((one) => (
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
  const sent = person.stretches.find((one) => one.state === "held");
  const says = working ? `${working.machine_id} ${freeAt(working.until, now, timezone)}` : sent ? `${sent.machine_id} รอเริ่ม` : "ว่าง";
  return (
    <li>
      <span className="ctl-shift-who">
        {person.name}
        <span className="label">{says}</span>
      </span>
      <span className="ctl-shift-row">
        {bars.map((one) => (
          <Link
            key={`${one.ref}-${one.from}`}
            className={`ctl-bar ${one.state}`}
            href={href(one.machine_id)}
            style={{ left: at(one.from), width: `calc(${(((one.until - one.from) / (end - start)) * 100).toFixed(2)}% - 2px)` }}
            title={`${one.machine_id} · ${one.title}`}
            aria-label={`${one.machine_id} ${one.title} ${SAYS[one.state]}`}
          >
            {/* The number as whole as the bar has room for (container query); never cut in half. */}
            <span className="full">{one.machine_id}</span>
            <span className="digits">{one.machine_id.replace(/^\D+/, "")}</span>
          </Link>
        ))}
      </span>
    </li>
  );
}
