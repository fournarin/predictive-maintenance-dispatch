/**
 * The plant: one body-welding line, the people who keep it running, and the
 * times it stands still anyway. Everything here is made up; a real plant would
 * replace this file and nothing else.
 *
 * Time is whole or part minutes since 1970 in the plant's own local clock.
 */

export const STATIONS = 4;
export const PER_STATION = 4;
export const ROBOTS = STATIONS * PER_STATION;

/** One car leaves the line every minute, so a stopped minute is a lost car. */
export const CARS_PER_MINUTE = 1;

export const robotName = (i: number) => `R${Math.floor(i / PER_STATION) + 1}${(i % PER_STATION) + 1}`;

export type FaultKind = "bearing" | "motor" | "grease";
export type Skill = "mechanical" | "electrical";

export type Fault = {
  unit: string;
  /** Normal level, and the level at which the robot trips and stops. */
  normal: [number, number];
  limit: number;
  noise: number;
  skill: Skill;
  /** Minutes the robot must stand still: a repair with parts laid out, against one after it has tripped. */
  planned: number;
  broken: number;
  axes: number[];
  digits: number;
};

export const FAULTS: Record<FaultKind, Fault> = {
  bearing: { unit: "mm/s", normal: [1.7, 2.5], limit: 7.1, noise: 0.16, skill: "mechanical", planned: 36, broken: 95, axes: [1, 2, 3], digits: 1 },
  motor: { unit: "°C", normal: [52, 60], limit: 90, noise: 0.8, skill: "electrical", planned: 24, broken: 65, axes: [2, 3, 4, 5], digits: 0 },
  grease: { unit: "A", normal: [6, 7.4], limit: 12.5, noise: 0.18, skill: "mechanical", planned: 28, broken: 75, axes: [1, 2, 3, 4], digits: 1 },
};

export type Technician = { id: string; name: { en: string; th: string }; skills: Skill[] };

export const CREW: Technician[] = [
  { id: "somchai", name: { en: "Somchai", th: "สมชาย" }, skills: ["mechanical"] },
  { id: "pimchanok", name: { en: "Pimchanok", th: "พิมพ์ชนก" }, skills: ["electrical"] },
  { id: "wichai", name: { en: "Wichai", th: "วิชัย" }, skills: ["mechanical", "electrical"] },
];

/** Outside their own trade a person still gets there, only slower. */
export const OUT_OF_TRADE = 1.6;
/** Minutes to walk over and lay out tools before the robot has to stop. */
export const PREPARE = 10;
/** Minutes before anybody starts on a robot that tripped without warning. */
export const RESPOND = 12;

export const repairMinutes = (kind: FaultKind, who: Technician, broken = false) => {
  const f = FAULTS[kind];
  return Math.round((broken ? f.broken : f.planned) * (who.skills.includes(f.skill) ? 1 : OUT_OF_TRADE));
};

export const DAY = 1440;
const SHIFT = 480;
const FIRST_SHIFT = 360; // 06:00, then 14:00 and 22:00

// Minutes into a shift when the line stands still, and why.
const PAUSES = [
  { at: 0, length: 10, why: "handover" },
  { at: 120, length: 15, why: "break" },
  { at: 240, length: 40, why: "meal" },
  { at: 390, length: 15, why: "break" },
] as const;

export type Pause = { from: number; to: number; why: "handover" | "break" | "meal" };

export const shiftStart = (t: number) => Math.floor((t - FIRST_SHIFT) / SHIFT) * SHIFT + FIRST_SHIFT;
export const shiftOf = (t: number): 0 | 1 | 2 => ((((shiftStart(t) - FIRST_SHIFT) / SHIFT) % 3) + 3) % 3 as 0 | 1 | 2;

/** Every pause that touches the stretch from `from` to `to`. */
export function pauses(from: number, to: number): Pause[] {
  const out: Pause[] = [];
  for (let s = shiftStart(from) - SHIFT; s < to; s += SHIFT)
    for (const p of PAUSES) {
      const a = s + p.at;
      if (a + p.length > from && a < to) out.push({ from: a, to: a + p.length, why: p.why });
    }
  return out;
}

/** Minutes of [from, to) in which the line would have been running. */
export function runningMinutes(from: number, to: number, stops: Pause[] = pauses(from, to)) {
  let m = Math.max(0, to - from);
  for (const p of stops) m -= Math.max(0, Math.min(to, p.to) - Math.max(from, p.from));
  return m;
}
