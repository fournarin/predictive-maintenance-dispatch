import "./floor.css";
import { Load, Robot, signPieces } from "@/app/overview/floor-plan";
import { Th } from "@/app/ui/v2/frame";
import type { PlanLine } from "@/lib/control";
import { twoLines } from "@/lib/v3/plan";
import type { Ticket } from "@/lib/work";

/**
 * Where to walk (ADR-161): the machine's number as it is painted on the robot,
 * the line and station in words, and the piece of the line it stands on, drawn
 * as the control room draws it. The two stations beside it are there so a
 * person coming down the aisle knows which side they are arriving from.
 */
export function PlaceHead({ job, plan = null }: { job: Ticket; plan?: PlanLine[] | null }) {
  const line = plan?.find((one) => one.stations.some((station) => station.machines.some((machine) => machine.machine_id === job.machine_id)));
  const where = [job.line_name && `สาย${job.line_name}`, job.station_name ?? job.station].filter(Boolean).join(" · ");
  return (
    <header className="tk-place">
      <p className="tk-id">{job.machine_id}</p>
      {where && (
        <p className="tk-where">
          <Th>{where}</Th>
        </p>
      )}
      {line && <Strip line={line} machine={job.machine_id} />}
    </header>
  );
}

const signLines = (name: string, room: number) => twoLines(signPieces(name), room);

const WIDTH = 280;
const MID = WIDTH / 2;
/** Centre to centre. Not to the buffer's scale: this answers "which robot", not "how far". */
const STEP = 100;
const BELT = 34;

/** The piece of the line a machine stands on, with a pointer at it. */
export function Strip({ line, machine }: { line: PlanLine; machine: string }) {
  const here = line.stations.findIndex((station) => station.machines.some((one) => one.machine_id === machine));
  const near = [here - 1, here, here + 1].filter((index) => index >= 0 && index < line.stations.length);
  const first = here === 0 ? MID - 34 : 0;
  const last = here === line.stations.length - 1 ? MID + 34 : WIDTH;
  const mine = line.stations[here]!.machines;
  // The pointer stands clear of the robot and of the names, on whichever side the machine is.
  const over = mine.findIndex((one) => one.machine_id === machine) < Math.ceil(mine.length / 2);
  const CY = (over ? 18 : 1) + 27 + BELT / 2;
  const names = CY + (over ? 68 : 80);
  const signs = near.map((index) => (line.stations[index]!.name ? signLines(line.stations[index]!.name!, 82) : []));
  const height = names + (Math.max(1, ...signs.map((one) => one.length)) - 1) * 18 + 6;
  return (
    <svg className="fp tk-strip" viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={`ตำแหน่งในสาย: สถานีที่ ${here + 1} จาก ${line.stations.length}`}>
      <rect className="fp-belt" x={first} y={CY - BELT / 2} width={last - first} height={BELT} />
      {near.map((index, n) => {
        const station = line.stations[index]!;
        const cx = MID + (index - here) * STEP;
        const own = index === here;
        const above = Math.ceil(station.machines.length / 2);
        const half = Math.max(32, above * 16);
        return (
          <g key={station.station_id}>
            <rect className="fp-cell" x={cx - half + 1} y={CY - BELT / 2 + 1} width={half * 2 - 2} height={BELT - 2} rx={3} />
            <g transform={`translate(${cx} ${CY})`}>
              <Load carries={line.carries} part={(index + 1) / line.stations.length} />
            </g>
            {station.machines.map((one, k) => {
              const top = k < above;
              const side = top ? above : station.machines.length - above;
              const x = cx + ((top ? k : k - above) - (side - 1) / 2) * 32;
              const y = top ? CY - BELT / 2 - 17 : CY + BELT / 2 + 17;
              const this_ = one.machine_id === machine;
              return (
                <g key={one.machine_id} transform={`translate(${x} ${y})`}>
                  {/* Only the machine you were sent to is marked; its neighbours are somebody else's. */}
                  <g className={`fp-m ${this_ ? one.state : "normal"}`}>
                    <Robot flip={!top} lean={x > cx ? -1 : 1} handling={one.model.startsWith("M-")} />
                  </g>
                  {/* The number is in the heading above; here it only needs pointing at. */}
                  {this_ && <path className="tk-here" d={top ? "M-8-24h16l-8 10z" : "M-8 24h16l-8-10z"} />}
                </g>
              );
            })}
            <text className={own ? "fp-name tight" : "fp-name"} y={names} textAnchor="middle">
              {signs[n]!.map((one, row) => (
                <tspan key={one} x={cx} dy={row === 0 ? 0 : 18}>
                  {one}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
