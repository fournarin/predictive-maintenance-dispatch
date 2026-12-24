"use client";

import { useId, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";

import type { Trend } from "@/lib/floor";
import { UNIT, figure, minutesText } from "@/lib/display";
import { clock } from "@/lib/v3/shift";
import { frame, near, path, stretches } from "@/lib/v3/signal";

const HOUR = 3_600_000;
const RANGES = [
  { label: "1 ชม.", hours: 1 },
  { label: "6 ชม.", hours: 6 },
  { label: "24 ชม.", hours: 24 },
] as const;

/**
 * One machine's readings against the limit that raises a ticket (ADR-152,
 * ADR-158). Point at the line for a value; a forecast is a band where the limit
 * is expected to be reached, never a single moment (ADR-020). A silent stretch
 * stays a gap.
 */
export function Signal({ title, trends, first, timezone, now, height = 104 }: { title: ReactNode; trends: Trend[]; first: string | null; timezone: string; now?: string; height?: number }) {
  const usable = trends;
  const [metric, setMetric] = useState(first && usable.some((one) => one.metric_name === first) ? first : usable[0]?.metric_name);
  const [chosen, setHours] = useState<number | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const trend = usable.find((one) => one.metric_name === metric);
  // A switch is read from when it changed, a level from where it is heading.
  const hours = chosen ?? (trend?.unit === "bool" ? 1 : 24);
  const view = trend ? frame(trend, hours * HOUR, ahead(timezone, trend.last_at), now ? Date.parse(now) : null) : null;
  if (!trend || !view)
    return (
      <>
        <div className="sig-head">{title}</div>
        <p className="label">เครื่องนี้ยังไม่มีค่าที่วัดเก็บไว้</p>
      </>
    );

  const yesNo = trend.unit === "bool";
  const crossed = (v: number) => (trend.comparison === "below" ? v < trend.threshold : v > trend.threshold);
  const unit = yesNo ? "" : trend.unit ? (UNIT[trend.unit] ?? trend.unit) : "";
  const point = at === null ? null : near(view.points, at);
  const last = view.points.findLast((one) => one.v !== null) ?? null;
  // Red says the limit was crossed; on a healthy machine it is a line to read against.
  const over = last !== null && crossed(last.v!);

  // A switch has two states and no height: two levels, its normal one below.
  const states = yesNo ? stretches(view, crossed, trend.past_since ? Date.parse(trend.past_since) : null) : [];
  const level = (bad: boolean) => (bad ? HIGH : LOW);
  const top = (v: number) => (yesNo ? level(crossed(v)) : view.y(v));
  // When a switch that is off its normal state now went off it.
  const since = over ? (states.findLast((one) => one.bad)?.from ?? null) : null;
  const age = now && trend.last_at ? Math.round((Date.parse(now) - Date.parse(trend.last_at)) / 60_000) : null;

  // Counted to the plant's clock; a replayed feed months behind it is counted to its own last reading.
  const until = now && age !== null && age >= 0 && age < 24 * 60 ? Date.parse(now) : trend.last_at ? Date.parse(trend.last_at) : null;
  const lasted = since === null || until === null ? null : Math.max(1, Math.floor((until - since) / 60_000));

  function move(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(view!.from + ((event.clientX - box.left) / box.width) * (view!.to - view!.from));
  }

  return (
    <div className="sig-chart">
      <div className="sig-head">
        {title}
        <div className="sig-tabs" role="group" aria-label="ช่วงเวลา">
          {/* An hour of a level is flat; of a switch it is when it changed. */}
          {RANGES.filter((one) => yesNo || one.hours > 1).map((one) => (
            <button type="button" key={one.hours} aria-pressed={one.hours === hours} onClick={() => setHours(one.hours)}>
              {one.label}
            </button>
          ))}
        </div>
      </div>
      <div className="sig-head">
        <div className="sig-tabs" role="group" aria-label="ค่าที่วัด">
          {usable.map((one) => (
            <button type="button" key={one.metric_name} aria-pressed={one.metric_name === metric} onClick={() => setMetric(one.metric_name)}>
              {one.metric_title ?? one.metric_name}
            </button>
          ))}
        </div>
        <p className="sig-now">
          {last?.v != null && (
            <>
              {!yesNo && (
                <>
                  <b>{figure(last.v)}</b> {unit}{" "}
                </>
              )}
              {/* How old the last reading is, not only its time: a decision rests on it. Months behind is a replayed feed, and gets its clock. */}
              <span className="label">{age !== null && age >= 0 && age < 24 * 60 ? age < 1 ? "อ่านค่าเมื่อครู่" : `อ่านค่าเมื่อ ${minutesText(age)}ก่อน` : `ล่าสุด ${clock(last.t, timezone)}`}</span>
            </>
          )}
        </p>
      </div>
      <div className="sig-plot" style={{ height }} onPointerMove={move} onPointerLeave={() => setAt(null)}>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-labelledby={id}>
          <title id={id}>{`${trend.metric_title ?? trend.metric_name} ${hours} ชั่วโมงล่าสุด${yesNo ? "" : ` เกณฑ์ ${figure(trend.threshold)} ${unit}`}`}</title>
          {view.band && <rect className="sig-band" x={view.band.x} y={0} width={view.band.width} height={100} />}
          {yesNo ? (
            <>
              <path className="sig-limit" d={`M0 ${HIGH}H1000`} />
              {states.map((one, index) => (
                <g key={one.from}>
                  {one.bad && <rect className="sig-alert" x={view.x(one.from)} width={Math.max(view.x(one.to) - view.x(one.from), 3)} y={HIGH} height={LOW - HIGH} />}
                  <path
                    className={one.bad ? "sig-line bad" : "sig-line"}
                    d={`${states[index - 1]?.to === one.from ? `M${view.x(one.from)} ${level(states[index - 1]!.bad)}V${level(one.bad)}` : `M${view.x(one.from)} ${level(one.bad)}`}H${view.x(one.to)}`}
                  />
                </g>
              ))}
            </>
          ) : (
            <>
              <path className={over ? "sig-limit over" : "sig-limit"} d={`M0 ${view.limit}H1000`} />
              <path className="sig-line" d={path(view)} />
            </>
          )}
          {(view.band || yesNo) && last && <path className="sig-until" d={`M${view.x(view.now)} 0V100`} />}
          {view.band && last && <path className="sig-ahead" d={`M${view.x(last.t)} ${view.y(last.v!)}L${view.band.x + view.band.width / 2} ${view.limit}`} />}
        </svg>
        {yesNo && (
          <>
            <span className="sig-level" style={{ bottom: `calc(${100 - HIGH}% + 2px)` }}>แจ้งเตือน</span>
            <span className="sig-level" style={{ bottom: `calc(${100 - LOW}% + 2px)` }}>ปกติ</span>
            {since !== null && (
              <span className="sig-since" style={{ right: `${100 - view.x(view.now) / 10}%` }}>
                {`ตั้งแต่ ${clock(since, timezone)}`}
              </span>
            )}
            {since !== null && lasted !== null && view.x(view.now) - view.x(since) > 130 && (
              <span className="sig-lasted" style={{ left: `${view.x(since) / 10}%`, width: `${(view.x(view.now) - view.x(since)) / 10}%`, top: `${HIGH}%`, height: `${LOW - HIGH}%` }}>
                {minutesText(lasted)}
              </span>
            )}
          </>
        )}
        {!yesNo && <span className={`sig-limit-label${view.limit > 80 ? " up" : ""}${over ? " over" : ""}`} style={{ top: `${view.limit}%` }}>{`เกณฑ์ ${figure(trend.threshold)} ${unit}`}</span>}
        {view.band && view.band.width > 260 && (
          <span className={view.limit < 50 ? "sig-band-label" : "sig-band-label top"} style={{ left: `${view.band.x / 10}%`, width: `${view.band.width / 10}%` }}>
            คาดว่าถึงเกณฑ์ช่วงนี้
          </span>
        )}
        {(view.band || yesNo) && last && (
          <span className={yesNo || view.limit < 50 ? "sig-nowline low" : "sig-nowline"} style={{ left: `${view.x(view.now) / 10}%` }}>
            ตอนนี้
          </span>
        )}
        {point?.v != null && (
          <>
            <span className="sig-cross" style={{ left: `${view.x(point.t) / 10}%` }} />
            {/* Beside the pointer, so the newest reading stays where it is read. */}
            <span className={view.x(point.t) > 500 ? `sig-tip before${top(point.v) < 34 ? " under" : ""}` : `sig-tip${top(point.v) < 34 ? " under" : ""}`} style={{ left: `${view.x(point.t) / 10}%`, "--y": `${top(point.v)}%` } as CSSProperties}>
              <b>{yesNo ? (crossed(point.v) ? "แจ้งเตือน" : "ปกติ") : `${figure(point.v)} ${unit}`}</b> {clock(point === last && trend.last_at ? Date.parse(trend.last_at) : point.t, timezone)}
            </span>
            <span className="sig-dot" style={{ left: `${view.x(point.t) / 10}%`, top: `${top(point.v)}%` }} />
          </>
        )}
      </div>
      <div className="sig-axis" aria-hidden="true">
        {view.ticks.map((one, index) => (
          <span key={one} style={{ left: `${view.x(one) / 10}%` }}>
            {tick(one, index === 0 ? null : view.ticks[index - 1]!, timezone)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Where a switch's two states are drawn, down the plot in percent. */
const HIGH = 26;
const LOW = 90;

/** How far the plant's clock is ahead of UTC, in milliseconds. */
function ahead(timezone: string, at?: string | null): number {
  const when = new Date(at ?? 0);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(when).map((one) => [one.type, one.value]),
  );
  return Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!) - Math.floor(when.getTime() / 60_000) * 60_000;
}

/** The hour, and the date instead of it where a new day begins. */
function tick(at: number, before: number | null, timezone: string): string {
  const day = (ms: number) => new Intl.DateTimeFormat("th-TH", { timeZone: timezone, day: "numeric", month: "short" }).format(ms);
  return before !== null && day(at) !== day(before) ? (clock(at, timezone) === "00:00" ? day(at) : `${day(at)} ${clock(at, timezone)}`) : clock(at, timezone);
}
