import { ChevronRight, WifiOff } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/app/actions";
import { ROLE_NAMES, type Account } from "@/lib/session";
import { plantDay, plantTime } from "@/lib/display";
import { thaiPieces } from "@/lib/thai";
import type { Ticket } from "@/lib/work";

import { initials } from "@/lib/v3/format";
import { ThemeButton } from "@/app/ui/v3/topbar";

import { OfflineWatch } from "./offline";
import { SheetFocus } from "./sheet-focus";
import "./v2.css";

/**
 * Thai that breaks only between words (lib/thai.ts). Each piece is a nowrap span;
 * the spaces between them stay plain text, so the sentence reads, copies and
 * matches exactly as written.
 */
export function Th({ children }: { children: string | null | undefined }) {
  if (!children) return null;
  return (
    <>
      {thaiPieces(children).map((piece, index) =>
        piece.trim() === "" ? (
          piece
        ) : (
          <span className="w" key={index}>
            {piece}
          </span>
        ),
      )}
    </>
  );
}

/**
 * Whether the signals behind these screens are invented (REQ-G-11).
 *
 * Read from the same `SIGNAL_SOURCE` the runtime worker reads: anything but
 * `replay` (a plant's own recorded readings) is synthetic or no signal at all,
 * and either way nothing on the screen came from a real machine.
 */
export function signalsAreSynthetic(): boolean {
  return (process.env.SIGNAL_SOURCE ?? "").trim().toLowerCase() !== "replay";
}

/** The frame of a phone screen: the synthetic banner, a top bar, then the page. */
export function PhoneFrame({ top, end, children }: { top: ReactNode; end?: ReactNode; children: ReactNode }) {
  // The third-generation phone frame (ADR-147, PLAN M5): one white bar, the
  // synthetic-data tag in it rather than a strip above it, the page below.
  return (
    <div className="v3 phone">
      <OfflineWatch />
      <SheetFocus />
      <header className="top">
        {top}
        {signalsAreSynthetic() && (
          <span className="v3-sim-tag" role="note" aria-label="ข้อมูลจำลอง ไม่ใช่สัญญาณจริง">
            ข้อมูลจำลอง
          </span>
        )}
        {/* No wider than the clock it replaces, so the station name keeps its room (set 2 review S8). */}
        <span className="offline-tag" role="status" aria-label="Wi-Fi หลุด">
          <WifiOff size={20} aria-hidden />
          หลุด
        </span>
        {end}
      </header>
      <main className="wrap">{children}</main>
    </div>
  );
}

/** Who is signed in, and the way out. */
export function Who({ account, title }: { account: Account; title: string }) {
  return (
    <>
      <div className="v-who">
        {title}
        <small>
          {account.display_name} · {ROLE_NAMES[account.role]}
        </small>
      </div>
      <form action={signOut} className="out">
        <button type="submit">ออก</button>
      </form>
    </>
  );
}

/** Whose phone this is, the light and dark, and the way out: one round button at the end of the bar (ADR-161). */
export function Me({ account }: { account: Account }) {
  return (
    <details className="v3-top-me tk-me">
      <summary aria-label={`${account.display_name} ${ROLE_NAMES[account.role]}`}>
        <span className="v3-avatar" aria-hidden="true">
          {initials(account.display_name)}
        </span>
      </summary>
      <div className="v3-top-panel">
        <p>
          <b>{account.display_name}</b>
          <span className="muted">{ROLE_NAMES[account.role]}</span>
        </p>
        <ThemeButton />
        <form action={signOut}>
          <button type="submit" className="btn">
            ออกจากระบบ
          </button>
        </form>
      </div>
    </details>
  );
}

/** Plant time, from the plant's own zone - never the device's. */
export function Clock({ now, timezone, date = true }: { now: Date; timezone: string; date?: boolean }) {
  const time = new Intl.DateTimeFormat("th-TH", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(now);
  const day = new Intl.DateTimeFormat("th-TH", { timeZone: timezone, day: "numeric", month: "short" }).format(now);
  return (
    <div className="clock" role="group" aria-label="เวลาโรงงาน">
      <b>{time}</b>
      {date && <span>วันนี้ {day}</span>}
    </div>
  );
}

/** One row of a grouped list of other actions: an icon, a label, one quiet line. */
export function Row({ icon, label, sub, href }: { icon: ReactNode; label: string; sub: string; href: string }) {
  return (
    <Link className="rw" href={href}>
      {icon}
      <span className="t">
        <Th>{label}</Th>
        <small>
          <Th>{sub}</Th>
        </small>
      </span>
      <ChevronRight size={24} aria-hidden />
    </Link>
  );
}

/** Who approved the steps this order carries, and when (principle 2). */
export function Approved({
  approval,
  timezone,
}: {
  approval: NonNullable<Ticket["approval"]>;
  timezone: string;
}): ReactNode {
  return (
    <p className="prov">
      ขั้นตอน
      {approval.revision !== null && <b>{`ฉบับที่ ${approval.revision}`}</b>}
      {" · อนุมัติโดย "}
      <b>
        <Th>{approval.approved_by}</Th>
      </b>{" "}
      <span className="w">{plantDay(approval.approved_at, timezone)}</span>{" "}
      <span className="w">{`${plantTime(approval.approved_at, timezone)} น.`}</span>
      {approval.manual && (
        <>
          {" · "}
          <span lang="en">{approval.manual}</span>
        </>
      )}
    </p>
  );
}
