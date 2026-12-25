import { LINES, PLANT, type MachineType } from "../engine/plant";

/** Metres. The car runs along x, the five lines lie one behind the other along y, the first at the back. */
export const ROW = 11.5;
export const PITCH = 6.4;
export const STATIONS = 4;
export const END = 16;
export const RIDE = 0.56; // height of the car's wheel line above the floor
export const PLINTH = 0.48;

export const rowY = (line: number) => (2 - line) * ROW;
/** Which way the line runs. They turn round at each end, like the plant's one long conveyor. */
export const heading = (line: number) => (line % 2 === 0 ? 1 : -1);
export const stationX = (line: number, s: number) => heading(line) * (s - (STATIONS - 1) / 2) * PITCH;

export type Tool = "gun" | "bell" | "grip" | "nuts";
export type Place = { line: number; type: MachineType; station: number; x: number; y: number; /** -1 on the near side, 1 on the far side, 0 in the middle. */ side: number; fore: number; tool: Tool | null };

export const PLACES: Place[] = PLANT.map(({ line, type, at }) => {
  const y = rowY(line);
  if (type === "press") return { line, type, station: at, x: stationX(line, at), y, side: 0, fore: 0, tool: null };
  if (LINES[line]!.id === "body") {
    const station = Math.floor(at / 4), k = at % 4;
    const side = k < 2 ? -1 : 1, fore = k % 2 === 0 ? -1 : 1;
    return { line, type, station, side, fore, x: stationX(line, station) + fore * 1.5, y: y + side * 3.05, tool: "gun" };
  }
  const station = Math.floor(at / 2) + (type === "weld" ? 0 : 1);
  const side = at % 2 === 0 ? -1 : 1;
  return { line, type, station, side, fore: side, x: stationX(line, station), y: y + side * (type === "fit" ? 3.35 : 3), tool: type === "weld" ? "gun" : type === "spray" ? "bell" : station === 1 ? "grip" : "nuts" };
});

/**
 * The conveyor as one chain of places a car stands at, from the first station
 * of the underbody line to the cars waiting to be driven off. Between two lines
 * the cars stand side by side: that is the plant's reserve.
 */
export type Slot = { x: number; y: number; line: number; /** Station in the line, or -1 while waiting between two lines. */ station: number };
const WAIT = 4;
export const CHAIN: Slot[] = [];
for (let line = 1; line < LINES.length; line++) {
  const d = heading(line), y = rowY(line);
  CHAIN.push({ x: -d * END, y, line, station: -1 });
  for (let s = 0; s < STATIONS; s++) CHAIN.push({ x: stationX(line, s), y, line, station: s });
  CHAIN.push({ x: d * END, y, line, station: -1 });
  if (line < LINES.length - 1) for (let k = 1; k <= WAIT; k++) CHAIN.push({ x: d * END, y: y - (k * ROW) / (WAIT + 1), line, station: -1 });
}
for (let k = 1; k <= 3; k++) CHAIN.push({ x: END + k * 5.6, y: rowY(4), line: 4, station: -1 });

export type Car = { id: number; slot: number; /** Where it stood a minute ago. */ from: number };

/**
 * Where every car stands at a given minute. A line that is stopped holds its
 * cars; the next one goes on until the cars between the two have gone.
 */
export function cars(minute: number, running: (line: number, minute: number) => boolean, back = 90): Car[] {
  const at: (number | null)[] = CHAIN.map((_, k) => minute - back - k);
  let before = at.slice();
  for (let m = minute - back + 1; m <= minute; m++) {
    before = at.slice();
    for (let k = CHAIN.length - 1; k >= 0; k--) {
      const s = CHAIN[k]!;
      if (at[k] === null) continue;
      // Waiting cars roll on by themselves. Cars at a station move only while their line runs.
      if (s.station >= 0 && !running(s.line, m)) continue;
      if (k === CHAIN.length - 1) at[k] = null;
      else if (at[k + 1] === null && (CHAIN[k + 1]!.station < 0 || running(CHAIN[k + 1]!.line, m))) (at[k + 1] = at[k]!), (at[k] = null);
    }
    if (at[0] === null && running(0, m)) at[0] = m;
  }
  return at.flatMap((id, slot) => (id === null ? [] : [{ id, slot, from: Math.max(0, before.indexOf(id)) }]));
}
