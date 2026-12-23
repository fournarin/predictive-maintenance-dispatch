import Link from "next/link";

import type { Floor, PersonOnShift } from "@/lib/control";
import { clock, freeAt, lay, spell, ticks, type Bar } from "@/lib/v3/shift";

const SAYS = { done: "เสร็จแล้ว", now: "กำลังทำ", held: "ส่งแล้ว ยังไม่เริ่ม", offered: "ระบบเสนอ รอคุณกดส่ง" } as const;

/**
 * The shift's people on the shift's clock (ADR-158): what each is on and until
 * about when, what they were sent, and what has been offered to them. From the job
 * under way to the last one laid out, because the question it answers is who is
 * free next; a load percentage was never able to say that.
 */
export function Shift({ floor, href }: { floor: Floor; href: (machine: string) => string }) {
  const { shift_starts_at: from, shift_ends_at: to, timezone } = floor;
  if (!from || !to) return <p className="label">ตอนนี้อยู่นอกเวลากะ</p>;
  if (floor.people.length === 0) return <p className="label">ยังไม่ได้จัดช่างลงกะนี้ งานใหม่จะยังไม่มีคนรับ</p>;
  const now = Date.parse(floor.at);
  const laid = floor.people.flatMap((person) => lay(person.stretches, Date.parse(from), Date.parse(to), now)).filter((one) => one.state !== "done");
  const { start, end } = spell(Date.parse(from), Date.parse(to), now, Math.min(now, ...laid.map((one) => one.from)), Math.max(now, ...laid.map((one) => one.until)));
  const at = (ms: number) => `${(((ms - start) / (end - start)) * 100).toFixed(2)}%`;
  return (
    <div className="ctl-shift">
      <div className="ctl-shift-axis" aria-hidden="true">
        {ticks(start, end, Date.parse(from))
          // Clear of the clock's own label, and of the card's two edges.
          .filter((one) => Math.abs(one - now) > (end - start) / 5.5 && one - start > (end - start) / 20 && end - one > (end - start) / 20)
          .map((one) => (
            <span key={one} style={{ left: at(one) }}>
              {clock(one, timezone)}
            </span>
          ))}
      </div>
      <ul>
        {floor.people.map((person) => (
          <Row key={person.user} person={person} start={start} end={end} now={now} timezone={timezone} href={href} />
        ))}
      </ul>
      <span className="ctl-now" style={{ "--at": (now - start) / (end - start) } as React.CSSProperties}>
        <b>{clock(now, timezone)}</b>
      </span>
    </div>
  );
}

/** Not started yet: laid after what is running, in order. */
const ahead = (bar: Bar) => bar.state === "held" || bar.state === "offered";

function Row({ person, start, end, now, timezone, href }: { person: PersonOnShift; start: number; end: number; now: number; timezone: string; href: (machine: string) => string }) {
  const bars = lay(person.stretches, start, end, now);
  const next = bars.filter(ahead);
  const share = (ms: number) => `${((ms / (end - start)) * 100).toFixed(2)}%`;
  const working = bars.find((one) => one.state === "now");
  const sent = person.stretches.find((one) => one.state === "held");
  // The bar says which machine; this says when the hands are free, or how far the job is when nobody can say.
  const late = working && working.until <= now;
  const says = late ? (working.late?.step ? `เกินเวลา ขั้น ${working.late.step}/${working.late.steps}` : "เกินเวลา") : working ? freeAt(working.until, now, timezone) : sent ? "รอเริ่ม" : "ว่าง";
  return (
    <li>
      <span className="ctl-shift-who">
        <b>{person.name}</b>
        <span className="label">{says}</span>
      </span>
      <span className="ctl-shift-row">
        {bars
          .filter((one) => !ahead(one))
          .map((one) => (
            // Held to where it ends, so a short one grows back into the past and never over what is next.
            <Job key={`${one.ref}-${one.from}`} bar={one} href={href} style={{ right: share(end - one.until), width: `calc(${share(one.until - one.from)} - 2px)` }} />
          ))}
        {/* Past its estimate with steps to go: how long is not known, so it is hatched and not a bar. */}
        {working?.late && <span className="ctl-late" style={{ left: share(now - start), width: share(Math.min(working.late.more, end - now)) }} aria-hidden="true" />}
        {next.length > 0 && (
          <span className="ctl-shift-next" style={{ left: share(next[0]!.from - start) }}>
            {next.map((one) => (
              <Job key={one.ref} bar={one} href={href} style={{ width: `calc(${(((one.until - one.from) / (end - next[0]!.from)) * 100).toFixed(2)}% - 2px)` }} />
            ))}
          </span>
        )}
      </span>
    </li>
  );
}

function Job({ bar, href, style }: { bar: Bar; href: (machine: string) => string; style: React.CSSProperties }) {
  return (
    <Link className={`ctl-bar ${bar.state}`} href={href(bar.machine_id)} style={style} title={`${bar.machine_id} · ${bar.title}`} aria-label={`${bar.machine_id} ${bar.title} ${SAYS[bar.state]}`}>
      {/* The number as whole as the bar has room for (container query); never cut in half, never empty. */}
      <span className="full">{bar.machine_id}</span>
      <span className="digits">{bar.machine_id.replace(/^\D+/, "")}</span>
    </Link>
  );
}
