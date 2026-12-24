import { minutesText } from "@/lib/display";
import { clock } from "@/lib/v3/shift";

const SHIFT: Readonly<Record<string, string>> = { morning: "กะเช้า", afternoon: "กะบ่าย", night: "กะดึก" };

/** The shift and its clock, in the bar: the one thing every glance checks. */
export function ShiftClock({ floor }: { floor: { at: string; shift_id: string | null; shift_ends_at: string | null; timezone: string } }) {
  const now = Date.parse(floor.at);
  const left = floor.shift_ends_at ? Math.max(0, Math.round((Date.parse(floor.shift_ends_at) - now) / 60_000)) : null;
  return (
    <p className="ctl-clock">
      <b>
        <i>{`${floor.shift_id ? (SHIFT[floor.shift_id] ?? floor.shift_id) : "นอกเวลากะ"} `}</i>
        {clock(now, floor.timezone)}
      </b>
      {left !== null && <span>{`เหลือ ${minutesText(left)}`}</span>}
    </p>
  );
}
