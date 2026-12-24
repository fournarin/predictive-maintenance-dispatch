import type { CSSProperties } from "react";

import "@/app/ui/v3/floor.css";
import { type Floor, type FloorLine, type MachineMark } from "@/lib/control";
import { thaiPieces } from "@/lib/thai";
import { JOIN, PLAN, SLID, plan, twoLines, type Feed, type PlacedLine, type PlacedStation, type Spot } from "@/lib/v3/plan";

/**
 * The body shop from above (ADR-158): three belts, the robots beside them, what
 * is being built on each, and the people where they are working. A machine with
 * nothing wrong is grey and carries no label; one in trouble has a shape, its
 * number and, when somebody is at it, that person beside it.
 *
 * Drawn on the server from `/overview/floor`; a mark is a link, so choosing a
 * machine works before any script runs.
 */
export function FloorPlan({ floor, selected, stopped, href }: { floor: Floor; selected: string | null; stopped: Stopped | null; href: (machine: string) => string }) {
  const { height, lines } = laidOut(floor);
  return (
    <svg className="fp" viewBox={`0 0 ${PLAN.width} ${height}`} preserveAspectRatio="xMinYMin meet" role="group" aria-label="ผังสายการผลิตมองจากด้านบน">
      {lines.map((line, index) => line.link && <Join key={floor.lines[index]!.line_id} link={line.link} row={index} />)}
      {floor.lines.map((line, index) => (
        <Line key={line.line_id} line={line} at={lines[index]!} index={index} selected={selected} stopped={stopped} href={href} />
      ))}
    </svg>
  );
}

/** Which row and station each line delivers into, as the plant's own file says (`feeds`). */
function laidOut(floor: Floor) {
  const feeds = floor.lines.map((line): Feed => {
    if (!line.feeds) return null;
    const row = floor.lines.findIndex((one) => one.stations.some((station) => station.station_id === line.feeds));
    return row < 0 ? null : { row, station: floor.lines[row]!.stations.findIndex((one) => one.station_id === line.feeds) };
  });
  return plan(
    floor.lines.map((line) => line.stations),
    feeds,
  );
}

/** Where the way a line runs is said, once: on its widest stretch of belt, because one of them runs right to left. */
function wayAt(at: PlacedLine): number | null {
  const widest = at.stations.reduce<PlacedStation["buffer"]>((best, one) => (one.buffer && one.buffer.width > (best?.width ?? 0) ? one.buffer : best), null);
  return widest && widest.width >= 40 ? widest.x + widest.width / 2 : null;
}

/** The belt that carries one line's work into another, with the way it runs. */
function Join({ link, row }: { link: NonNullable<PlacedLine["link"]>; row: number }) {
  const { x, y, down } = link.mark;
  return (
    <g className="fp-join" style={{ "--i": row } as CSSProperties} aria-hidden="true">
      <path d={link.d} strokeWidth={JOIN} />
      <path className="fp-way" d={down ? `M${x - 3.5} ${y - 2}l3.5 4 3.5-4` : `M${x - 3.5} ${y + 2}l3.5-4 3.5 4`} />
    </g>
  );
}

/**
 * The lines' names over the picture, for a screen narrower than it: the picture
 * slides under them, so it always says which line is being looked at.
 */
export function LineNames({ floor, stopped }: { floor: Floor; stopped: Stopped | null }) {
  const { lines } = laidOut(floor);
  return (
    <ul className="ctl-lines" aria-hidden="true">
      {floor.lines.map((line, index) => (
        <li key={line.line_id} style={{ top: Math.round(lines[index]!.top * SLID), "--i": index } as CSSProperties}>
          {line.name ?? line.line_id}
          {stopped && stopped.cars > 0 && line.stations.some((station) => station.machines.some((one) => one.machine_id === stopped.machine)) && <b className={stopped.state}>{`ถ้าหยุด −${stopped.cars} คัน`}</b>}
        </li>
      ))}
    </ul>
  );
}

/** What a stop at the chosen machine would do to its line: the cars that would not come off the end. */
export type Stopped = { machine: string; cars: number; state: MachineMark["state"] };

function Line({ line, at, index: row, selected, stopped, href }: { line: FloorLine; at: PlacedLine; index: number; selected: string | null; stopped: Stopped | null; href: (machine: string) => string }) {
  // The belt from the stopped station to the end of the line is what runs dry.
  const from = stopped && stopped.cars > 0 ? line.stations.findIndex((station) => station.machines.some((one) => one.machine_id === stopped.machine)) : -1;
  const dry = from >= 0 ? at.stations[from]! : null;
  const name = twoLines(thaiPieces(line.name ?? line.line_id), PLAN.gutter - 24);
  const edge = at.cy - PLAN.belt / 2;
  const near = crowded(line, at);
  const way = wayAt(at);
  const names = under(line, at);
  const lift = (name.length - 1) * 10 + (dry ? 22 : 0);
  return (
    <g className="fp-l" style={{ "--i": row } as CSSProperties}>
      <text className="fp-line" x={0} y={at.cy + 5 - lift}>
        {name.map((one, index) => (
          <tspan key={one} x={0} dy={index === 0 ? 0 : 20}>
            {one}
          </tspan>
        ))}
      </text>
      {dry && (
        <text className={`fp-lost ${stopped!.state}`} x={0} y={at.cy + 5 - lift + (name.length - 1) * 20 + 20}>
          {/* Said as the "if" it is: a bare minus beside a line's name is read as what it is behind by. */}
          <tspan className="fp-if">ถ้าหยุด</tspan>
          <tspan x={0} dy={23}>{`−${stopped!.cars} คัน`}</tspan>
        </text>
      )}
      <rect className="fp-belt" x={at.x} y={edge} width={at.width} height={PLAN.belt} rx={4} />
      {dry && (
        <rect
          className={`fp-dry ${stopped!.state}`}
          x={at.back ? at.x : dry.x + dry.width / 2}
          y={edge}
          width={at.back ? dry.x + dry.width / 2 - at.x : at.x + at.width - dry.x - dry.width / 2}
          height={PLAN.belt}
          rx={4}
        />
      )}
      {way !== null && (
        <g className="fp-join" aria-hidden="true">
          <path className="fp-way" d={at.back ? `M${way + 2} ${at.cy - 4}l-4 4 4 4` : `M${way - 2} ${at.cy - 4}l4 4-4 4`} />
        </g>
      )}
      {at.stations.map((station, index) => {
        const it = line.stations[index]!;
        const gap = station.buffer;
        return (
          <g key={it.station_id}>
            {gap && gap.width > 0 && (
              // One tick a unit the buffer holds; those under the arrow give way to it.
              <path
                className="fp-ticks"
                d={Array.from({ length: Math.max(0, gap.units - 1) }, (_, k) => gap.x + ((k + 1) * gap.width) / gap.units)
                  .map((x) => (way !== null && Math.abs(x - way) < 7 ? "" : `M${x.toFixed(1)} ${edge + 9}v${PLAN.belt - 18}`))
                  .join("")}
              />
            )}
            <rect className="fp-cell" x={station.x + 1} y={edge + 1} width={station.width - 2} height={PLAN.belt - 2} rx={3} />
            {it.bottleneck && <path className="fp-tight" d={`M${station.x + 3} ${edge + PLAN.belt + 1.5}h${station.width - 6}`} />}
            <g transform={`translate(${station.cx} ${at.cy})${at.back ? " scale(-1 1)" : ""}`}>
              <Load carries={line.carries} part={(index + 1) / line.stations.length} />
            </g>
            {it.machines.map((machine, k) => (
              <Machine key={machine.machine_id} machine={machine} spot={station.spots[k]!} lean={station.spots[k]!.x > station.cx ? -1 : 1} paired={pair(station, k)} crowded={near.has(machine.machine_id)} pose={(index + k) % 3} selected={machine.machine_id === selected} href={href(machine.machine_id)} />
            ))}
            {it.name && (
              <text aria-label={it.name} className={it.bottleneck ? "fp-name tight" : "fp-name"} x={station.cx} y={at.cy + names} textAnchor="middle">
                {twoLines(signPieces(it.name), station.room).map((one, row) => (
                  <tspan key={one} x={station.cx} dy={row === 0 ? 0 : 17.5}>
                    {one}
                  </tspan>
                ))}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

/** A station's sign may also break after its verb: "ติดตั้ง / หลังคา", which running text keeps whole. */
export const signPieces = (name: string) => thaiPieces(name).flatMap((one) => (one.startsWith("ติดตั้ง") && one !== "ติดตั้ง" ? ["ติดตั้ง", one.slice(7)] : [one]));

/** How far below the belt's middle a line's names are set: one height for all of them, under the lowest thing on the line. */
function under(line: FloorLine, at: PlacedLine): number {
  const below = line.stations.flatMap((station, s) => station.machines.filter((_, k) => at.stations[s]!.spots[k]!.side === "bottom"));
  return below.some(loud) ? 86 : below.length > 0 ? 64 : 41;
}

/** Is there another robot on the same side of this station. */
const pair = (station: PlacedStation, k: number) => station.spots.some((one, index) => index !== k && one.side === station.spots[k]!.side);

const loud = (machine: MachineMark) => machine.state !== "normal" || machine.at_it.length > 0;

/** Room two labels side by side take; closer than this they lean apart. */
const LABEL = 112;

/** Which machines on this line have another label close beside theirs. */
function crowded(line: FloorLine, at: PlacedLine): Set<string> {
  const labels = line.stations.flatMap((station, s) =>
    station.machines.flatMap((machine, k) => (loud(machine) ? [{ id: machine.machine_id, spot: at.stations[s]!.spots[k]! }] : [])),
  );
  return new Set(
    labels.filter((one) => labels.some((two) => two.id !== one.id && two.spot.side === one.spot.side && Math.abs(two.spot.x - one.spot.x) < LABEL)).map((one) => one.id),
  );
}

const SAYS: Readonly<Record<MachineMark["state"], string>> = {
  normal: "ปกติ",
  predicted: "คาดว่าจะเกินเกณฑ์",
  over_threshold: "เกินเกณฑ์แล้ว",
  reported: "มีคนแจ้งซ่อม",
};

function Machine({ machine, spot, lean, paired, crowded, pose, selected, href }: { machine: MachineMark; spot: Spot; lean: 1 | -1; paired: boolean; crowded: boolean; pose: number; selected: boolean; href: string }) {
  const up = spot.side === "top";
  const labelled = loud(machine) || selected;
  const busy = machine.at_it.length > 0;
  const says = [machine.machine_id, SAYS[machine.state], machine.title, busy ? `${machine.at_it.join(", ")} กำลังซ่อม` : machine.sent_to.length > 0 ? `ส่งให้ ${machine.sent_to.join(", ")} แล้ว` : null].filter(Boolean).join(" · ");
  return (
    <g transform={`translate(${spot.x} ${spot.y})`}>
      <a
        className={`fp-m ${machine.state}${selected ? " on" : ""}`}
        href={href}
        aria-label={says}
        aria-current={selected ? "true" : undefined}
        // Forty stops on the way to the panel would be a wall: the quiet ones are
        // reached with a pointer here and by name in the machine list.
        tabIndex={labelled ? undefined : -1}
        data-m={machine.machine_id}
        data-side={spot.side}
      >
        <rect className="fp-hit" x={-16} y={up ? -36 : -22} width={32} height={58} />
        <Robot flip={!up} lean={lean} handling={machine.model.startsWith("M-")} pose={pose} />
        {(busy || machine.sent_to.length > 0) && <Person x={-lean * 23} y={up ? -2 : 0} big waiting={!busy} />}
        {labelled && <Label machine={machine} who={crowded ? null : ([...machine.at_it, ...machine.sent_to][0] ?? null)} pull={crowded && paired ? -lean : 0} y={up ? -24 : 24} />}
      </a>
    </g>
  );
}

/** The state's shape, the number painted on the robot and who is at it, in one tag over it; the rest is in the link and the panel. */
function Label({ machine, who, pull, y }: { machine: MachineMark; who: string | null; pull: number; y: number }) {
  const name = who?.split(" ")[0] ?? "";
  const text = machine.machine_id.replace(/^\D+/, "") || machine.machine_id;
  const icon = machine.state === "normal" ? 0 : 20;
  const id = text.length * 8.9;
  // Marks over and under a Thai letter take no width of their own.
  const width = id + icon + 10 + (name ? 4 + name.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "").length * 7.9 : 0);
  // Two side by side each lean outwards, so both have their number.
  const x = pull === 0 ? -width / 2 : pull < 0 ? 14 - width : -14;
  return (
    <g transform={`translate(${x.toFixed(1)} ${y})`}>
      <rect className="fp-tag" y={-10} width={width.toFixed(1)} height={19.5} rx={6} />
      {icon > 0 && (
        <g transform="translate(14 0) scale(.68)">
          <Badge state={machine.state} />
        </g>
      )}
      <text className="fp-id" x={5 + icon} y={5}>
        {text}
      </text>
      {name && (
        <text className="fp-who" x={9 + icon + id} y={5}>
          {name}
        </text>
      )}
    </g>
  );
}

/**
 * A robot from above, reaching over the belt: pedestal, upper arm, forearm, and
 * at the end of it a welding gun or the frame of a handling gripper. Two on one
 * side lean towards each other, as a pair working on one car does. The elbow
 * stands in one of three places, because forty arms in one pose read as a stamp.
 */
export function Robot({ flip, lean, handling, pose = 0 }: { flip: boolean; lean: 1 | -1; handling: boolean; pose?: number }) {
  const [ex, ey] = ([[9, 10.5], [11, 8], [6, 12.5]] as const)[pose % 3]!;
  return (
    <g className="fp-robot" transform={`scale(${lean} ${flip ? -1 : 1})`} aria-hidden="true">
      <path className="fp-tool" d={handling ? "M-9 24.5h18M-8 21.5v6M8 21.5v6M0 24.5v-3" : "M0 22.5v5.5"} />
      {!handling && <circle className="fp-tip" cy={28} r={2} />}
      <path className="fp-out" d={`M${ex} ${ey}L0 22.5`} strokeWidth={6.5} />
      <path className="fp-in" d={`M${ex} ${ey}L0 22.5`} strokeWidth={4} />
      <rect className="fp-plate" x={-10} y={-10} width={20} height={20} rx={4.5} />
      <circle className="fp-turret" r={6.8} />
      <path className="fp-out" d={`M0 0L${ex} ${ey}`} strokeWidth={9.5} />
      <path className="fp-in" d={`M0 0L${ex} ${ey}`} strokeWidth={7} />
      <circle className="fp-pin" r={1.7} />
      <circle className="fp-pin" cx={ex} cy={ey} r={1.7} />
    </g>
  );
}

/** What is wrong, as a shape first and a colour second (REQ-G-04). */
export function Badge({ state }: { state: MachineMark["state"] }) {
  if (state === "over_threshold")
    return (
      <g className="fp-badge over_threshold">
        <path d="M-5.2-12.5h10.4l7.3 7.3v10.4l-7.3 7.3h-10.4l-7.3-7.3v-10.4z" />
        <path className="fp-glyph" d="M0-6.5v7M0 5.2v.6" />
      </g>
    );
  if (state === "predicted")
    return (
      <g className="fp-badge predicted">
        <path d="M0-13L13.4 10.3H-13.4z" />
        <path className="fp-glyph" d="M0-4.5v6M0 5.7v.6" />
      </g>
    );
  if (state === "reported")
    return (
      <g className="fp-badge reported">
        <path d="M-9-11h18a3 3 0 0 1 3 3V4a3 3 0 0 1-3 3H-3l-6 5.5V7a3 3 0 0 1-3-3V-8a3 3 0 0 1 3-3z" />
        <path className="fp-glyph" d="M-6-5h12M-6 0h7" />
      </g>
    );
  return null;
}

/** Somebody, from the front: a head and shoulders reads as a person at this size and a top view does not. */
export function Person({ x = 0, y = 0, big = false, waiting = false }: { x?: number; y?: number; big?: boolean; waiting?: boolean }) {
  return (
    <g className={waiting ? "fp-person waiting" : "fp-person"} transform={`translate(${x} ${y})${big ? " scale(1.25)" : ""}`} aria-hidden="true">
      <circle cy={-5.5} r={4.3} />
      <path d="M-7.5 9a7.5 7.8 0 0 1 15 0z" />
    </g>
  );
}

/** What stands on the belt at this point of its line: the car as far as it is built. */
export function Load({ carries, part }: { carries: FloorLine["carries"]; part: number }) {
  if (carries === "body") return <Body part={part} />;
  if (carries === "underbody") return <Underbody part={part} />;
  if (carries === "closures") return part <= 0.5 ? <Doors /> : part < 1 ? <Hood /> : <DoorAndHood />;
  return <rect className="fp-car" x={-22} y={-9} width={44} height={18} rx={4} aria-hidden="true" />;
}

const CAR = "M-24-8q0-4 5-4h31q9 0 11 6 1 6 0 12-2 6-11 6h-31q-5 0-5-4z";

function Body({ part }: { part: number }) {
  return (
    <g className="fp-car" aria-hidden="true">
      <path d={CAR} />
      {part >= 0.37 ? (
        <>
          <path d="M-15-8.5q-2 8.5 0 17l4-2q-1-6.5 0-13zM9-9q4 9 0 18l-6-3q2-6 0-12z" className="fp-glass" />
          <path d="M-11-6.5h14q2 6.5 0 13h-14q-1-6.5 0-13z" />
          <path d="M12.5-9q4 1 7 2.5M12.5 9q4-1 7-2.5M-20-7v14" className="fp-open" />
        </>
      ) : (
        <path d="M-18-8h26q4 8 0 16h-26zM-5-8v16" className="fp-open" />
      )}
    </g>
  );
}

function Underbody({ part }: { part: number }) {
  return (
    <g className="fp-car" aria-hidden="true">
      <path d="M2-9h17q4 2 4 9t-4 9h-17z" />
      {part > 0.45 && <path d={part > 0.6 ? "M-23-9h25v18h-25z" : "M-23-9h21v18h-21z"} />}
      {part > 0.75 && <path d="M-14-9v18M-6-9v18M10-9v18" className="fp-open" />}
      <path d="M2 0h17" className="fp-open" />
    </g>
  );
}

const DOOR = "M-9-4q2-4 6-4h11q2 0 2 2v10q0 2-2 2h-16q-2 0-2-2z";

function Doors() {
  return (
    <g className="fp-car" aria-hidden="true">
      <path d={DOOR} transform="translate(-12 1)" />
      <path d={DOOR} transform="translate(12 1)" />
    </g>
  );
}

function Hood() {
  return (
    <g className="fp-car" aria-hidden="true">
      <path d="M-14-10h22q6 4 6 10t-6 10h-22q-3-10 0-20z" />
      <path d="M-10-5h16M-10 5h16" className="fp-open" />
    </g>
  );
}

function DoorAndHood() {
  return (
    <g className="fp-car" aria-hidden="true">
      <path d={DOOR} transform="translate(-14 1)" />
      <path d="M2-9h13q5 4 5 9t-5 9h-13q-2-9 0-18z" />
    </g>
  );
}
