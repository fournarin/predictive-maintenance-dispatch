/**
 * Where everything stands on the floor picture (ADR-158).
 *
 * The three lines share one scale: the belt between two stations is as long as
 * the buffer between them holds units (ADR-021), so a station with nothing in
 * front of it is drawn touching the next one. A line that delivers into another
 * is joined to it: one that feeds a line's first station runs back towards it,
 * as a shop folds a line to bring the part round. Pure arithmetic, tested on its own.
 */
export const PLAN = {
  width: 956,
  gutter: 102,
  end: 10,
  station: 64,
  belt: 34,
  robot: 27,
  tag: 20,
  name: 32,
  gap: 14,
} as const;

/** Pixels a unit of the picture takes where a narrow screen slides it instead of shrinking it (control.css sets that width). */
export const SLID = 988 / PLAN.width;

/** How far a robot's base stands from the edge of the belt. */
const REACH = 17;
/** Middle of the belt that joins two lines, off the edge it leaves from; and its width. */
const TURN = 15;
export const JOIN = 13;
/** Between two robots on one side of a station. */
const APART = 32;

export type PlanStation = { seq: number; buffer_units: number; machines: readonly unknown[] };
export type Spot = { x: number; y: number; side: "top" | "bottom" };
export type PlacedStation = {
  x: number;
  cx: number;
  width: number;
  /** The belt after this station: how long, and how many units it holds. */
  buffer: { x: number; width: number; units: number } | null;
  spots: Spot[];
  /** Room for the station's name before it meets its neighbour's. */
  room: number;
};
export type PlacedLine = {
  top: number;
  cy: number;
  x: number;
  width: number;
  /** Runs right to left, so its last station stands over the one it feeds. */
  back: boolean;
  /** The belt from this line's end to the station it feeds, and where on it the flow is marked. */
  link: { d: string; mark: { x: number; y: number; down: boolean } } | null;
  stations: PlacedStation[];
};
/** Where a line delivers: the row and the station there, or null. */
export type Feed = { row: number; station: number } | null;

/** Under the last line: its names' second line, which between two lines falls in the gap. */
const LAST = 14;

export const ROW = PLAN.tag * 2 + PLAN.robot * 2 + PLAN.belt + PLAN.name;

/** A station is as wide as its robots need: two a side in the usual width, more in a wider one. */
function across(station: PlanStation): number {
  return Math.max(PLAN.station, Math.ceil(station.machines.length / 2) * APART);
}

/** Pixels a buffered unit is drawn as: the largest that lets every line fit. */
export function unitWidth(lines: readonly (readonly PlanStation[])[]): number {
  const room = PLAN.width - PLAN.gutter - PLAN.end;
  const fits = lines.map((stations) => {
    const units = stations.slice(0, -1).reduce((sum, one) => sum + one.buffer_units, 0);
    const left = room - stations.reduce((sum, one) => sum + across(one), 0);
    return units > 0 ? Math.max(0, left) / units : Infinity;
  });
  const unit = Math.min(...fits);
  return Number.isFinite(unit) ? unit : 0;
}

export function plan(lines: readonly (readonly PlanStation[])[], feeds: readonly Feed[] = []): { height: number; lines: PlacedLine[] } {
  const unit = unitWidth(lines);
  const placed = lines.map((stations, row): PlacedLine => {
    const top = row * (ROW + PLAN.gap);
    const cy = top + PLAN.tag + PLAN.robot + PLAN.belt / 2;
    const feed = feeds[row] ?? null;
    // Only the next row over: a belt drawn across a line would run through its robots.
    const back = feed !== null && Math.abs(feed.row - row) === 1 && feed.station === 0;
    let x: number = PLAN.gutter;
    const run = stations.map((station, index) => {
      const here = x;
      const last = index === stations.length - 1;
      const width = last ? 0 : station.buffer_units * unit;
      const own = across(station);
      x += own + width;
      return { station, x: here, own, cx: here + own / 2, buffer: last ? null : { x: here + own, width, units: station.buffer_units } };
    });
    const turned = (from: number, width: number) => (back ? PLAN.gutter + x - from - width : from);
    const at = run.map((one) => ({ ...one, x: turned(one.x, one.own), cx: back ? PLAN.gutter + x - one.cx : one.cx, buffer: one.buffer && { ...one.buffer, x: turned(one.buffer.x, one.buffer.width) } }));
    return {
      top,
      cy,
      x: PLAN.gutter,
      width: x - PLAN.gutter,
      back,
      link: null,
      stations: at.map((one, index) => {
        const before = at[index - 1];
        const after = at[index + 1];
        // Up to the neighbour's name, and at the end of a line up to the picture's edge.
        const room = Math.min(before ? Math.abs(one.cx - before.cx) : Infinity, after ? Math.abs(after.cx - one.cx) : back ? Infinity : 2 * (PLAN.width - one.cx));
        return {
          x: one.x,
          cx: one.cx,
          width: one.own,
          buffer: one.buffer,
          spots: spots(one.cx, cy, one.station.machines.length),
          room: Number.isFinite(room) ? room : PLAN.station * 2,
        };
      }),
    };
  });
  placed.forEach((line, row) => {
    const feed = feeds[row] ?? null;
    line.link = link(placed, row, feed);
    // The name of the station it joins keeps clear of the belt coming up beside it.
    if (!feed || !line.link || line.back) return;
    const into = placed[feed.row]!.stations[feed.station]!;
    into.room = Math.min(into.room, 2 * (into.cx - line.link.mark.x - JOIN / 2));
  });
  return { height: lines.length * ROW + Math.max(0, lines.length - 1) * PLAN.gap + LAST, lines: placed };
}

/** The belt between two lines, or null where it could not be drawn without crossing a station. */
function link(lines: readonly PlacedLine[], row: number, feed: Feed): PlacedLine["link"] {
  if (!feed || Math.abs(feed.row - row) !== 1) return null;
  const from = lines[row]!;
  const into = lines[feed.row];
  const station = into?.stations[feed.station];
  if (!into || !station) return null;
  const down = feed.row > row;
  if (from.back) {
    const x = PLAN.gutter - TURN;
    return { d: `M${PLAN.gutter} ${from.cy}H${x}V${into.cy}H${PLAN.gutter}`, mark: { x, y: (from.cy + into.cy) / 2, down } };
  }
  // Up beside the station it feeds, on the belt that leads to it.
  const before = into.stations[feed.station - 1];
  const end = from.x + from.width;
  const x = Math.max(end, before ? before.x + before.width : end) + JOIN / 2;
  if (x + JOIN / 2 > station.x) return null;
  return { d: `M${end} ${from.cy}H${x}V${into.cy}`, mark: { x, y: (from.cy + into.cy) / 2, down } };
}

/** Machines stand on both sides of the belt, the first half above it. */
function spots(cx: number, cy: number, count: number): Spot[] {
  const above = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, index) => {
    const top = index < above;
    const onSide = top ? above : count - above;
    const place = top ? index : index - above;
    return {
      side: top ? ("top" as const) : ("bottom" as const),
      x: cx + (place - (onSide - 1) / 2) * APART,
      y: top ? cy - PLAN.belt / 2 - REACH : cy + PLAN.belt / 2 + REACH,
    };
  });
}

/** A name in at most two lines of like length, broken only between Thai words; what still does not fit ends in "…". */
export function twoLines(pieces: readonly string[], room: number): string[] {
  const most = Math.max(6, Math.floor((room - 10) / 8)); // 8 px: a Thai base letter at the size the picture sets
  const whole = pieces.join("").trim();
  if (letters(whole) <= most) return [whole];
  const breaks = pieces
    .slice(1)
    .map((_, index) => [pieces.slice(0, index + 1).join("").trim(), pieces.slice(index + 1).join("").trim()] as const)
    .filter(([first, second]) => first && second && !first.endsWith("-") && !second.startsWith("-"));
  const longer = (pair: readonly [string, string]) => Math.max(letters(pair[0]), letters(pair[1]));
  const best = breaks.sort((a, b) => longer(a) - longer(b))[0] ?? [whole];
  return best.map((one) => cut(one, most + 2));
}

function cut(text: string, most: number): string {
  if (letters(text) <= most) return text;
  let kept = "";
  for (const ch of text) {
    if (letters(kept + ch) >= most) break;
    kept += ch;
  }
  return `${kept.trim()}…`;
}

/** Letters that take width: vowels and tone marks above or below do not. */
export function letters(text: string): number {
  return [...text].filter((ch) => !/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/u.test(ch)).length;
}
