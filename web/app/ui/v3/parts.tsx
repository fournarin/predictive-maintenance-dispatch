/**
 * The third-generation components (ADR-147, DESIGN-SYSTEM 5). Server
 * components, plain props, no data fetching: a screen reads the API and passes
 * what it read. Nothing here composes a sentence the backend did not write
 * (REQ-G-12); each component only decides how a given value looks.
 */
import Link from "next/link";
import type { ReactNode } from "react";

import type { Located } from "@/lib/drafts";
import { initials, when } from "@/lib/v3/format";
import { chart, type Point } from "@/lib/v3/spark";
import type { Pill as PillValue, Tone } from "@/lib/v3/status";


/** A status or priority, in the one colour its state has (REQ-G-04). */
export function Pill({ tone, children, dot = false }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`v3-pill tone-${tone}`}>
      {dot && <span className="v3-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** A pill straight from the status table in lib/v3/status.ts. */
export function StatePill({ value, dot = false }: { value: PillValue; dot?: boolean }) {
  return (
    <Pill tone={value.tone} dot={dot}>
      {value.label}
    </Pill>
  );
}

/** A small neutral tag: a skill, a file type, a source. */
export function Badge({ children }: { children: ReactNode }) {
  return <span className="v3-badge">{children}</span>;
}

/** Initials in a circle; never a photograph of a person (PLAN M2). */
export function Avatar({ name, size = 32, dark = false }: { name: string; size?: number; dark?: boolean }) {
  return (
    <span
      className={dark ? "v3-avatar dark" : "v3-avatar"}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.38)) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/** One sentence of what is missing and what to do about it (REQ-G-13). */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="v3-empty">
      <p>{children}</p>
      {action}
    </div>
  );
}

export type Field = { label: string; value: ReactNode; wide?: boolean };

/** Label above value, three columns on a desk, two on a phone. */
export function FieldGrid({ fields }: { fields: Field[] }) {
  return (
    <dl className="v3-fields">
      {fields.map((field) => (
        <div key={field.label} className={field.wide ? "wide" : undefined}>
          <dt className="label">{field.label}</dt>
          <dd>{field.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Title, a line under it, then whatever the page puts on the right. */
export function PageHeader({
  title,
  sub,
  children,
  below,
}: {
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  below?: ReactNode;
}) {
  return (
    <header className="v3-pagehead">
      <div className="v3-pagehead-row">
        <div className="v3-pagehead-title">
          <h1>{title}</h1>
          {sub && <span className="label">{sub}</span>}
        </div>
        {children && <div className="v3-pagehead-actions">{children}</div>}
      </div>
      {below}
    </header>
  );
}

export type Chip = { label: string; href: string; selected: boolean };

/** Filters as links: each is a real query parameter (DESIGN-SYSTEM 5). */
export function FilterChips({ label, chips }: { label: string; chips: Chip[] }) {
  return (
    <nav className="v3-chips" aria-label={label}>
      {chips.map((chip) => (
        <Link
          key={chip.href}
          href={chip.href}
          className={chip.selected ? "v3-chip selected" : "v3-chip"}
          aria-current={chip.selected ? "true" : undefined}
        >
          {chip.label}
        </Link>
      ))}
    </nav>
  );
}

export type TabLink = { label: string; href: string; count?: number | null; current: boolean };

/**
 * Text tabs with a 2 px underline. They change the address, so they are links
 * in a `nav` with `aria-current`, not an ARIA tablist: a tablist promises
 * panels that switch in place, which these do not.
 */
export function Tabs({ label, tabs }: { label: string; tabs: TabLink[] }) {
  return (
    <nav className="v3-tabs" aria-label={label}>
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={tab.current ? "v3-tab current" : "v3-tab"}
          aria-current={tab.current ? "page" : undefined}
        >
          {tab.label}
          {tab.count !== undefined && tab.count !== null && <span className="v3-count">{tab.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export type StatusButton = {
  key: string;
  label: string;
  tone: Tone;
  current?: boolean;
  /** Why it cannot be pressed now. A button with no transition is disabled and says why, not hidden. */
  disabledReason?: string | null;
  /** A server action and its hidden fields, or a link. */
  action?: (form: FormData) => void | Promise<void>;
  fields?: Record<string, string>;
  href?: string;
};

/**
 * Four equal buttons, dot and label (MaintainX). Only a real transition is
 * enabled; a disabled one carries its reason as visible text tied to it with
 * `aria-describedby`, so a keyboard or screen-reader user reads it too.
 */
export function StatusButtons({ label, buttons, phone = false }: { label: string; buttons: StatusButton[]; phone?: boolean }) {
  return (
    <div className={phone ? "v3-status phone" : "v3-status"} role="group" aria-label={label}>
      {buttons.map((button) => {
        const id = `why-${button.key}`;
        const inner = (
          <>
            <span className={`v3-dot tone-${button.tone}`} aria-hidden="true" />
            <span>{button.label}</span>
          </>
        );
        const className = button.current ? "v3-statusbtn current" : "v3-statusbtn";
        if (button.current) {
          return (
            <span key={button.key} className={className} aria-current="step">
              {inner}
            </span>
          );
        }
        if (button.disabledReason) {
          return (
            <span key={button.key} className="v3-statuswrap">
              <button type="button" className={className} disabled aria-describedby={id}>
                {inner}
              </button>
              <span id={id} className="v3-why">
                {button.disabledReason}
              </span>
            </span>
          );
        }
        if (button.href) {
          return (
            <Link key={button.key} href={button.href} className={className}>
              {inner}
            </Link>
          );
        }
        return (
          <form key={button.key} action={button.action} className="v3-statusform">
            {Object.entries(button.fields ?? {}).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <button type="submit" className={className}>
              {inner}
            </button>
          </form>
        );
      })}
    </div>
  );
}

export type Activity = { actor: string; text: ReactNode; at: string };

/** Who did what, when; real events only (DESIGN-SYSTEM 5). */
export function ActivityList({ items, timezone, now }: { items: Activity[]; timezone: string; now: Date }) {
  return (
    <ol className="v3-activity">
      {items.map((item, index) => (
        <li key={index}>
          <span className="v3-actor">{item.actor}</span>
          <span className="v3-activity-text">{item.text}</span>
          <time className="meta mono" dateTime={item.at}>
            {when(item.at, timezone, now)}
          </time>
        </li>
      ))}
    </ol>
  );
}

/**
 * A line of readings with its threshold, axis-free for a card. Drawn only from
 * a real series (PLAN section 2); a gap breaks the line. The label names what
 * is drawn and its unit, so the picture is never the only carrier.
 */
export function Sparkline({
  points,
  threshold = null,
  label,
  width = 120,
  height = 28,
  maxGap,
}: {
  points: Point[];
  threshold?: number | null;
  label: string;
  width?: number;
  height?: number;
  maxGap?: number;
}) {
  const drawn = chart(points, width, height, { threshold, maxGap });
  if (drawn.runs.length === 0) return null;
  return (
    <svg className="v3-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {drawn.thresholdY !== null && (
        <line x1={0} x2={width} y1={drawn.thresholdY} y2={drawn.thresholdY} className="v3-spark-threshold" />
      )}
      {drawn.runs.map((d, index) => (
        <path key={index} d={d} className="v3-spark-line" />
      ))}
      {drawn.dots.map(([x, y], index) => (
        <path key={`dot-${index}`} d={`M${x} ${y}h0`} className="v3-spark-dot" />
      ))}
    </svg>
  );
}

/**
 * A quantity over the kept window, full width for the machine page (ADR-152).
 * The dashed line is the rule's threshold; a forecast crossing is a shaded
 * band, never a point, because the ETA is only as good as its give or take.
 * Buckets with no reading break the line. Captions carry every number, so the
 * picture is never the only place to read it.
 */
export function TrendChart({
  points,
  threshold,
  band = null,
  label,
  height = 120,
}: {
  points: Point[];
  threshold: number;
  band?: { from: number; to: number } | null;
  label: string;
  height?: number;
}) {
  const width = 640;
  const drawn = chart(points, width, height, { threshold, band, pad: 6 });
  if (drawn.runs.length === 0) return null;
  return (
    <svg className="v3-trend" width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {drawn.bandX !== null && (
        <rect x={drawn.bandX[0]} y={0} width={Math.max(2, drawn.bandX[1] - drawn.bandX[0])} height={height} className="v3-trend-band" />
      )}
      {drawn.thresholdY !== null && (
        <line x1={0} x2={width} y1={drawn.thresholdY} y2={drawn.thresholdY} className="v3-spark-threshold" vectorEffect="non-scaling-stroke" />
      )}
      {drawn.runs.map((d, index) => (
        <path key={index} d={d} className="v3-spark-line" vectorEffect="non-scaling-stroke" />
      ))}
      {drawn.dots.map(([x, y], index) => (
        <path key={`dot-${index}`} d={`M${x} ${y}h0`} className="v3-spark-dot" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

export type Photo = { src: string; credit: string; sample: boolean };

/**
 * A machine's photograph from plant data (ADR-147 item 5), or nothing. A demo
 * photo says "ภาพตัวอย่าง" and carries its credit (assets/ATTRIBUTION.md); a
 * screen that shows it decoratively prints `photoCredit` beside it instead.
 */
export function photoCredit(photo: Photo | null | undefined): string | null {
  if (!photo) return null;
  return photo.sample ? `ภาพตัวอย่าง · ${photo.credit}` : photo.credit;
}

export function MachinePhoto({ photo, size, alt }: { photo: Photo | null | undefined; size: number; alt: string }) {
  if (!photo) return null;
  const note = photoCredit(photo);
  return (
    // A decorative photo (alt="") takes no title either: a title would become
    // its accessible name, and a link around it would read the credit first.
    // eslint-disable-next-line @next/next/no-img-element -- a plant's own file, served as is; no optimiser on an offline box
    <img className="v3-photo" src={photo.src} width={size} height={size} alt={alt} title={alt && note ? note : undefined} />
  );
}

/** A work order in a list (DESIGN-SYSTEM 5): photo, title, ref and machine, pills, due, assignee. */
export function WorkOrderCard({
  href,
  selected,
  photo,
  title,
  orderRef,
  where,
  pills,
  due,
  assignee,
}: {
  href: string;
  selected: boolean;
  photo?: Photo | null;
  title: string;
  orderRef: string;
  where: ReactNode;
  pills: ReactNode;
  due?: ReactNode;
  assignee?: string | null;
}) {
  return (
    <Link href={href} className={selected ? "v3-card selected" : "v3-card"} aria-current={selected ? "true" : undefined}>
      {photo ? <MachinePhoto photo={photo} size={48} alt="" /> : <span className="v3-card-nophoto" aria-hidden="true" />}
      <span className="v3-card-body">
        <span className="v3-card-title">{title}</span>
        <span className="v3-card-where label">
          <span className="mono">#{orderRef}</span> · {where}
        </span>
        <span className="v3-card-foot">
          <span className="v3-card-pills">{pills}</span>
          {due && <span className="v3-card-due">{due}</span>}
        </span>
      </span>
      {assignee && (
        <span className="v3-card-who" title={assignee}>
          <Avatar name={assignee} size={28} />
          <span className="sr-only">ผู้รับผิดชอบ {assignee}</span>
        </span>
      )}
    </Link>
  );
}

/**
 * One procedure step on a phone (DESIGN-SYSTEM 5, StepCard): number,
 * instruction, its page, and the area where it is confirmed. An isolation step
 * keeps the red tint and its lock flow (PLAN rule 12): `isolation` is never a
 * styling choice a screen may drop.
 */
export function StepCard({
  n,
  text,
  page,
  state,
  isolation = false,
  children,
}: {
  n: number;
  text: ReactNode;
  page?: { href: string; label: string } | null;
  state: "done" | "current" | "todo";
  isolation?: boolean;
  children?: ReactNode;
}) {
  const className = ["v3-step", state, isolation ? "isolation" : ""].filter(Boolean).join(" ");
  return (
    <section className={className} aria-label={`ขั้นที่ ${n}`}>
      <div className="v3-step-head">
        <span className="v3-step-n mono">{n}</span>
        <div className="v3-step-text">{text}</div>
        {page && (
          <Link className="v3-step-page" href={page.href}>
            {page.label}
          </Link>
        )}
      </div>
      {children && <div className="v3-step-body">{children}</div>}
    </section>
  );
}

/**
 * A manual page as paper, with the cited text marked (DESIGN-SYSTEM 5).
 *
 * The API serves a page's indexed text, not an image of it, so the page is
 * drawn from that text and the PDF itself is one link away at the same page.
 * The mark is the exact match ADR-146 performs (`locate`), never a near one;
 * marking by position on a rendered page needs stored text positions
 * (DATA-MAP 4, phase 2).
 */
export function ManualViewer({
  file,
  edition,
  page,
  pages,
  hrefFor,
  pdfHref,
  heading,
  paragraphs,
  located,
  empty,
  footer,
}: {
  file: string;
  edition?: string | null;
  page: number;
  pages: number[];
  hrefFor: (page: number) => string;
  pdfHref: string;
  heading?: string | null;
  paragraphs: string[];
  located?: Located | null;
  empty?: ReactNode;
  footer?: ReactNode;
}) {
  const at = pages.indexOf(page);
  const prev = at > 0 ? pages[at - 1] : undefined;
  const next = at >= 0 && at < pages.length - 1 ? pages[at + 1] : undefined;
  return (
    <section className="v3-manual" aria-label={`คู่มือ ${file} หน้า ${page}`}>
      <div className="v3-manual-bar">
        <span className="mono v3-manual-file" lang="en">
          {file}
        </span>
        {edition && <span className="meta">ฉบับ {edition}</span>}
        <span className="v3-manual-nav">
          {prev !== undefined ? (
            <Link className="btn" href={hrefFor(prev)} aria-label={`หน้า ${prev}`}>
              ‹
            </Link>
          ) : null}
          <span className="mono">หน้า {page}</span>
          {next !== undefined ? (
            <Link className="btn" href={hrefFor(next)} aria-label={`หน้า ${next}`}>
              ›
            </Link>
          ) : null}
        </span>
        <a className="btn text" href={pdfHref}>
          เปิด PDF หน้านี้
        </a>
      </div>
      <div className="v3-manual-body">
        {pages.length > 1 && (
          <nav className="v3-manual-thumbs" aria-label="หน้าที่อ้างถึง">
            {pages.map((one) => (
              <Link key={one} href={hrefFor(one)} className={one === page ? "v3-thumb current" : "v3-thumb"} aria-current={one === page ? "page" : undefined}>
                <span className="v3-thumb-paper" aria-hidden="true" />
                <span className="mono">{one}</span>
              </Link>
            ))}
          </nav>
        )}
        <div className="v3-paper" lang="en">
          {paragraphs.length === 0 ? (
            <div className="v3-paper-empty">{empty}</div>
          ) : (
            <>
              {heading && <p className="v3-paper-heading">{heading}</p>}
              {paragraphs.map((paragraph, index) => (
                <p key={index}>{marked(paragraph, located)}</p>
              ))}
              <p className="v3-paper-foot mono">page {page}</p>
            </>
          )}
        </div>
      </div>
      {footer && <div className="v3-manual-foot label">{footer}</div>}
    </section>
  );
}

/** The paragraph with the located span marked, if the span is in it. */
function marked(paragraph: string, located: Located | null | undefined): ReactNode {
  if (!located || !located.match) return paragraph;
  const at = paragraph.indexOf(located.match);
  if (at < 0) return paragraph;
  return (
    <>
      {paragraph.slice(0, at)}
      <mark>{located.match}</mark>
      {paragraph.slice(at + located.match.length)}
    </>
  );
}

/** A section with a heading and a body on a white surface. */
export function Panel({
  title,
  aside,
  children,
  id,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section className="v3-panel" aria-labelledby={title && id ? id : undefined}>
      {title && (
        <div className="v3-panel-head">
          <h2 id={id}>{title}</h2>
          {aside && <span className="meta">{aside}</span>}
        </div>
      )}
      <div className="v3-panel-body">{children}</div>
    </section>
  );
}
