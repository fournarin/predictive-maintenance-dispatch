import { Lock } from "lucide-react";
import type { ReactNode } from "react";

import { plantTime } from "@/lib/display";
import type { LockOn } from "@/lib/work";

/**
 * ISO 7010 safety signs, drawn to ISO 3864 geometry (REQ-H-13). Only the codes
 * an engineer put on a step, and only these three so far: an unknown code is
 * named in text rather than drawn as something it is not. The inventory with
 * codes is this table.
 */
/** A keyline outside the sign, seen only in the dark, where a black border would dissolve (`--sign-edge`). */
const edge = { fill: "none", stroke: "var(--sign-edge, transparent)" };

const WARNING = "M50 5L95 83H5z";

function Warning({ children }: { children: ReactNode }) {
  return (
    <svg width="55" height="48" viewBox="0 0 100 88" style={{ overflow: "visible" }}>
      <path d={WARNING} style={edge} strokeWidth="15" strokeLinejoin="round" />
      <path d={WARNING} style={{ fill: "var(--iso-yellow)", stroke: "#000" }} strokeWidth="8" strokeLinejoin="round" />
      {children}
    </svg>
  );
}

const SIGNS: Record<string, { label: string; svg: ReactNode }> = {
  M021: {
    label: "ISO 7010 M021 ตัดการเชื่อมต่อก่อนซ่อม",
    svg: (
      <svg width="48" height="48" viewBox="0 0 100 100" style={{ overflow: "visible" }}>
        <circle cx="50" cy="50" r="50" style={edge} strokeWidth="4" />
        <circle cx="50" cy="50" r="49" style={{ fill: "var(--iso-blue)" }} />
        {/* A plug drawn out of its socket. */}
        <g fill="#fff">
          <path d="M34 37h7a7 7 0 0 1 7 7v12a7 7 0 0 1-7 7h-7a7 7 0 0 1-7-7V44a7 7 0 0 1 7-7z" />
          <path d="M48 41.5h10v5H48zM48 53.5h10v5H48z" />
          <path fillRule="evenodd" d="M66 34h9a7 7 0 0 1 7 7v18a7 7 0 0 1-7 7h-9zm0 7.5v5h9v-5zm0 12v5h9v-5z" />
        </g>
        <path d="M27 50h-3q-7 0-7 7v5" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      </svg>
    ),
  },
  W012: {
    label: "ISO 7010 W012 อันตรายจากไฟฟ้า",
    svg: (
      <Warning>
        <path d="M53 30L40.5 53.5H50L46 63.5L41.5 62L46.5 75L58 67L53 65.5L61 47.5H51.5L58.5 30z" fill="#000" />
      </Warning>
    ),
  },
  W017: {
    label: "ISO 7010 W017 พื้นผิวร้อน",
    svg: (
      <Warning>
        <path d="M40 59c-5.5-6 5.5-10 0-17M50 59c-5.5-6 5.5-10 0-17M60 59c-5.5-6 5.5-10 0-17" fill="none" stroke="#000" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M30 65h40v6H30z" fill="#000" />
      </Warning>
    ),
  },
};

export function Sign({ code }: { code: string }) {
  const sign = SIGNS[code];
  if (!sign) return <span className="code">{code}</span>;
  return (
    <span role="img" aria-label={sign.label} style={{ display: "block", lineHeight: 0 }}>
      {sign.svg}
    </span>
  );
}

/**
 * Who has a lock on this machine, on which point, since when (REQ-H-07, ADR-135).
 * One line per lock, in the plate's andon voice, on every screen of the job.
 */
export function LockBar({ locks, you, timezone }: { locks: LockOn[]; you: string; timezone: string }) {
  // Whose lock, where, which, since when and from which step - all five (spec; set 2 review S3).
  if (locks.length === 0) return null;
  return (
    <div className="lockbar" role="status">
      <Lock size={20} aria-hidden />
      <span>
        {locks.map((one) => (
          <span key={one.lock_no} style={{ display: "block" }}>
            <b>{`ล็อกอยู่ ${one.point_id}`}</b>
            {" · กุญแจ "}
            <b>{one.lock_no}</b>
            {one.owner === you ? " ของคุณ" : ` ของ ${one.owner_name}`}
            <span style={{ display: "block" }}>{`ใส่ ${plantTime(one.applied_at, timezone)} น. ขั้น ${one.step}`}</span>
          </span>
        ))}
      </span>
    </div>
  );
}
