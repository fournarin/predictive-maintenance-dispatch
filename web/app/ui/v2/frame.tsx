import { WifiOff } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/app/actions";
import { ROLE_NAMES, type Account } from "@/lib/session";
import { SEVERITY, plantDay, plantTime } from "@/lib/display";
import { thaiPieces } from "@/lib/thai";
import type { Lamp, Ticket } from "@/lib/work";

import { initials } from "@/lib/v3/format";
import { ThemeButton } from "@/app/ui/v3/topbar";

import { OfflineWatch } from "./offline";
import { SheetFocus } from "./sheet-focus";
import "./v2.css";
import { MachinePhoto, type Photo } from "@/app/ui/v3/parts";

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

/** Whose phone this is, the light and dark, and the way out: one round button at the end of the bar (ADR-160). */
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

/** The station number from the ticket's own "สถานี 3", or null for a machine the layout does not place. */
export function stationNumber(job: Pick<Ticket, "station">): number | null {
  const found = job.station?.match(/\d+/)?.[0];
  return found === undefined ? null : Number(found);
}

/**
 * The sign over the station: its number large, its name, the machine and the
 * job, and under it the line as lamps with this station lit (ADR-134).
 *
 * A station with no name in `plant.yaml` shows the machine as the title rather
 * than an invented name; lamps that could not be read leave the strip out.
 */
export function Plate({ job, sub, lamps, photo }: { job: Ticket; sub: ReactNode; lamps: Lamp[][] | null; photo?: Photo | null }) {
  const number = stationNumber(job);
  const line = number === null ? undefined : lamps?.find((one) => one.some((lamp) => lamp.seq === number));
  return (
    <div className="aplate">
      <div className="pl">
        {photo && (
          <span>
            <MachinePhoto photo={photo} size={56} alt="" />
            {/* A phone shows no tooltip, so the licence credit is a caption (PLAN 7.3). */}
            {photo.sample && <small className="pl-credit">ภาพตัวอย่าง</small>}
          </span>
        )}
        {number !== null && (
          <div className="no" role="img" aria-label={job.station ?? undefined}>
            <small>สถานี</small>
            <b>{number}</b>
          </div>
        )}
        <div className="nm">
          <span className="st">
            <Th>{job.station_name ?? job.machine_id}</Th>
          </span>
          <span className="mc">
            {job.station_name && <span className="code">{job.machine_id}</span>}
            {job.station_name && sub ? " · " : null}
            {sub}
          </span>
        </div>
      </div>
      {line && (
        <ol className="pos" aria-label={`ตำแหน่งในสาย: สถานี ${number} จาก ${line.length}`}>
          {line.map((lamp) => (
            <li
              key={lamp.seq}
              className={[lamp.seq === number ? "me" : "", lamp.state === "predicted" ? "fc" : lamp.state === "over_threshold" ? "ov" : ""]
                .join(" ")
                .trim() || undefined}
              title={lamp.name ?? undefined}
            >
              {lamp.seq}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const DIAMOND =
  "M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z";

const MARK: Record<Ticket["severity"], ReactNode> = {
  low: <circle cx="12" cy="12" r="10" fill="none" style={{ stroke: "var(--ink)" }} />,
  medium: <path d={DIAMOND} fill="none" style={{ stroke: "var(--ink)" }} />,
  high: <path d={DIAMOND} style={{ fill: "var(--amber)", stroke: "var(--ink)" }} />,
  critical: <rect x="3" y="3" width="18" height="18" rx="2" style={{ fill: "var(--stop)", stroke: "var(--stop)" }} />,
};

/** Priority as shape + word, the same on every screen (design system). */
export function Prio({ severity }: { severity: Ticket["severity"] }) {
  return (
    <span className="prio">
      <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="2.5" aria-hidden>
        {MARK[severity]}
      </svg>
      <span>{SEVERITY[severity]}</span>
    </span>
  );
}

/**
 * What the marks on a screen mean, behind one tap (ADR-145 item 2): the lit
 * station numbers where the screen has a line strip, and the four priority
 * marks with their words. The marks are the ones the screen draws; no new ones.
 */
export function Legend({ lamps = false }: { lamps?: boolean }) {
  const order: Ticket["severity"][] = ["critical", "high", "medium", "low"];
  return (
    <details className="legend">
      <summary>อ่านสัญลักษณ์บนหน้านี้</summary>
      <dl>
        {lamps && (
          <>
            <div>
              <dt>
                <span className="lamp-key">1</span>
              </dt>
              <dd>เลขสถานี เรียงตามสายการผลิต</dd>
            </div>
            <div>
              <dt>
                <span className="lamp-key over">2</span>
              </dt>
              <dd>สีส้มเต็ม: เครื่องที่สถานีนี้เกินเกณฑ์อยู่ตอนนี้</dd>
            </div>
            <div>
              <dt>
                <span className="lamp-key fc">3</span>
              </dt>
              <dd>ขอบสีส้ม: ระบบคาดว่าจะเกินเกณฑ์เร็ว ๆ นี้</dd>
            </div>
          </>
        )}
        {order.map((severity) => (
          <div key={severity}>
            <dt>
              <Prio severity={severity} />
            </dt>
            <dd>{MEANS[severity]}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** What the load gate does with each priority (dispatch/domain.py; 80% is load.heavy_at_or_above in config/policy.yaml). */
const MEANS: Record<Ticket["severity"], string> = {
  critical: "ทำก่อนทุกงาน",
  high: "ระบบปล่อยทันที แม้กะงานล้น",
  medium: "ระบบชะลอไว้ถ้ากะใช้กำลังคนเกิน 80%",
  low: "ระบบชะลอไว้ถ้ากะใช้กำลังคนเกิน 80%",
};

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
