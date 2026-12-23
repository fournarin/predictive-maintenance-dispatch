import { type Floor, type FloorLine, type MachineMark } from "@/lib/control";
import { thaiPieces } from "@/lib/thai";
import { PLAN, ROW, plan, twoLines, type PlacedLine, type PlacedStation, type Spot } from "@/lib/v3/plan";

/**
 * The body shop from above (ADR-158): three belts, the robots beside them, what
 * is being built on each, and the people where they are working. A machine with
 * nothing wrong is grey and carries no label; one in trouble has a shape, its
 * number and, when somebody is at it, that person beside it.
 *
 * Drawn on the server from `/overview/floor`; a mark is a link, so choosing a
 * machine works before any script runs.
 */
export function FloorPlan({ floor, selected, href }: { floor: Floor; selected: string | null; href: (machine: string) => string }) {
  const { height, lines } = plan(floor.lines.map((line) => line.stations));
  return (
    <svg className="fp" viewBox={`0 0 ${PLAN.width} ${height}`} role="group" aria-label="ผังสายการผลิตมองจากด้านบน">
      {floor.lines.map((line, index) => (
        <Line key={line.line_id} line={line} at={lines[index]!} selected={selected} href={href} />
      ))}
    </svg>
  );
}

function Line({ line, at, selected, href }: { line: FloorLine; at: PlacedLine; selected: string | null; href: (machine: string) => string }) {
  const name = twoLines(thaiPieces(line.name ?? line.line_id), PLAN.gutter);
  const edge = at.cy - PLAN.belt / 2;
  return (
    <g>
      <text className="fp-line" x={0} y={at.cy + 5 - (name.length - 1) * 10}>
        {name.map((one, index) => (
          <tspan key={one} x={0} dy={index === 0 ? 0 : 20}>
            {one}
          </tspan>
        ))}
      </text>
      <rect className="fp-belt" x={at.x} y={edge} width={at.width} height={PLAN.belt} rx={4} />
      {at.stations.map((station, index) => {
        const it = line.stations[index]!;
        const gap = station.buffer;
        return (
          <g key={it.station_id}>
            {gap && gap.width > 0 && (
              // One tick a unit the buffer holds, so its length can be counted.
              <path
                className="fp-ticks"
                d={Array.from({ length: Math.max(0, gap.units - 1) }, (_, k) => `M${(gap.x + ((k + 1) * gap.width) / gap.units).toFixed(1)} ${edge + 9}v${PLAN.belt - 18}`).join("")}
              />
            )}
            <rect className={it.bottleneck ? "fp-cell tight" : "fp-cell"} x={station.x + 1} y={edge + 1} width={PLAN.station - 2} height={PLAN.belt - 2} rx={3} />
            <g transform={`translate(${station.cx} ${at.cy})`}>
              <Load carries={line.carries} part={(index + 1) / line.stations.length} />
            </g>
            {it.machines.map((machine, k) => (
              <Machine key={machine.machine_id} machine={machine} spot={station.spots[k]!} lean={station.spots[k]!.x > station.cx ? -1 : 1} crowded={crowded(it.machines, station, k)} selected={machine.machine_id === selected} href={href(machine.machine_id)} />
            ))}
            {it.name && (
              <text className={it.bottleneck ? "fp-name tight" : "fp-name"} x={station.cx} y={at.top + ROW - PLAN.name + 13} textAnchor="middle">
                {twoLines(thaiPieces(it.name), station.room).map((one, row) => (
                  <tspan key={one} x={station.cx} dy={row === 0 ? 0 : 16}>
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

const loud = (machine: MachineMark) => machine.state !== "normal" || machine.at_it.length > 0;

/** Two labelled machines side by side have room for their numbers only. */
function crowded(machines: readonly MachineMark[], station: PlacedStation, k: number): boolean {
  const side = station.spots[k]!.side;
  return machines.filter((one, index) => station.spots[index]!.side === side && loud(one)).length > 1;
}

const SAYS: Readonly<Record<MachineMark["state"], string>> = {
  normal: "ปกติ",
  predicted: "คาดว่าจะเกินเกณฑ์",
  over_threshold: "เกินเกณฑ์แล้ว",
  reported: "มีคนแจ้งซ่อม",
};

function Machine({ machine, spot, lean, crowded: tight, selected, href }: { machine: MachineMark; spot: Spot; lean: 1 | -1; crowded: boolean; selected: boolean; href: string }) {
  const up = spot.side === "top";
  const labelled = loud(machine) || selected;
  const label = tight ? machine.machine_id.replace(/^\D+/, "") : machine.machine_id;
  const width = label.length * 8 + 12;
  const y = up ? -23 : 23;
  const busy = machine.at_it.length > 0;
  const says = [machine.machine_id, SAYS[machine.state], machine.title, busy ? `${machine.at_it.join(", ")} กำลังซ่อม` : null].filter(Boolean).join(" · ");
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
    >
      <rect className="fp-hit" x={-16} y={up ? -36 : -22} width={32} height={58} />
      <Robot flip={!up} lean={lean} handling={machine.model.startsWith("M-")} bare={machine.state !== "normal"} />
      <Badge state={machine.state} />
      {labelled && (
        <g transform={`translate(${busy ? 9 : 0} ${y})`}>
          <rect className="fp-tag" x={-width / 2} y={-10} width={width} height={20} rx={6} />
          <text className="fp-id" textAnchor="middle" y={5}>
            {label}
          </text>
          {busy && <Person x={-width / 2 - 9} />}
        </g>
      )}
    </a>
    </g>
  );
}

/**
 * A robot from above, reaching over the belt: base, upper arm, forearm, and at
 * the end of it a welding gun or the frame of a handling gripper. Two on one
 * side lean towards each other, as a pair working on one car does.
 */
function Robot({ flip, lean, handling, bare }: { flip: boolean; lean: 1 | -1; handling: boolean; bare: boolean }) {
  return (
    <g className="fp-robot" transform={`scale(${lean} ${flip ? -1 : 1})`} aria-hidden="true">
      <path className="fp-tool" d={handling ? "M-9 23.5h16M-7 21v5M5 21v5M-1 23v-4" : "M-3 27.5v-4.5h6v4.5"} />
      <path className="fp-halo" d="M8.5 9.5L0 21.5" />
      <path className="fp-fore" d="M8.5 9.5L0 21.5" />
      <path className="fp-halo wide" d="M0 0L8.5 9.5" />
      <path className="fp-arm" d="M0 0L8.5 9.5" />
      <circle className="fp-joint" cx={8.5} cy={9.5} r={2} />
      {!bare && (
        <>
          <circle className="fp-base" r={10.5} />
          <circle className="fp-turret" r={6} />
        </>
      )}
    </g>
  );
}

/** What is wrong, as a shape first and a colour second (REQ-G-04). */
function Badge({ state }: { state: MachineMark["state"] }) {
  if (state === "over_threshold")
    return (
      <g className="fp-badge">
        <path d="M-5.2-12.5h10.4l7.3 7.3v10.4l-7.3 7.3h-10.4l-7.3-7.3v-10.4z" />
        <path className="fp-glyph" d="M0-6.5v7M0 5.2v.6" />
      </g>
    );
  if (state === "predicted")
    return (
      <g className="fp-badge">
        <path d="M0-13.5L13.4 9.8H-13.4z" />
        <path className="fp-glyph" d="M0-5v6M0 5.2v.6" />
      </g>
    );
  if (state === "reported")
    return (
      <g className="fp-badge">
        <path d="M-9-11h18a3 3 0 0 1 3 3V4a3 3 0 0 1-3 3H-3l-6 5.5V7a3 3 0 0 1-3-3V-8a3 3 0 0 1 3-3z" />
        <path className="fp-glyph" d="M-6-5h12M-6 0h7" />
      </g>
    );
  return null;
}

/** Somebody, from the front: a head and shoulders reads as a person at this size and a top view does not. */
export function Person({ x = 0, y = 0 }: { x?: number; y?: number }) {
  return (
    <g className="fp-person" transform={`translate(${x} ${y})`} aria-hidden="true">
      <circle cy={-5} r={3.8} />
      <path d="M-6.5 7.5a6.5 6.5 0 0 1 13 0z" />
    </g>
  );
}

/** What stands on the belt at this point of its line: the car as far as it is built. */
function Load({ carries, part }: { carries: FloorLine["carries"]; part: number }) {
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
