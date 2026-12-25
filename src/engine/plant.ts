/**
 * The plant: five shops a car goes through, the machines in them, the people
 * who keep them running, and the times everything stands still anyway. All of
 * it is made up; a real plant would replace this file and nothing else.
 *
 * Time is whole or part minutes since 1970 in the plant's own local clock.
 */

export type LineId = "press" | "under" | "body" | "paint" | "final";
export type MachineType = "press" | "weld" | "spray" | "fit";
export type Line = {
  id: LineId;
  letter: string;
  type: MachineType;
  machines: number;
  /** Cars standing between here and the end of the plant: a stop costs nothing until they are used up. */
  slack: number;
};

export const LINES: Line[] = [
  { id: "press", letter: "P", type: "press", machines: 4, slack: 45 },
  { id: "under", letter: "U", type: "weld", machines: 8, slack: 16 },
  { id: "body", letter: "B", type: "weld", machines: 16, slack: 8 },
  { id: "paint", letter: "C", type: "spray", machines: 6, slack: 4 },
  { id: "final", letter: "A", type: "fit", machines: 4, slack: 0 },
];

export type Machine = { line: number; name: string; type: MachineType; /** Place in its own line, from 0. */ at: number };
export const PLANT: Machine[] = LINES.flatMap((l, line) => Array.from({ length: l.machines }, (_, at) => ({ line, name: `${l.letter}${at + 1}`, type: l.type, at })));
export const MACHINES = PLANT.length;
export const machineName = (i: number) => PLANT[i]!.name;

/** One car leaves the plant every minute it runs, so a minute lost at the end is a lost car. */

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

type Name = { en: string; th: string };
export type Technician = { id: string; skills: Skill[]; /** Who holds the post on the morning, afternoon and night shift. */ names: [Name, Name, Name] };

const n = (en: string, th: string): Name => ({ en, th });
export const CREW: Technician[] = [
  { id: "mech", skills: ["mechanical"], names: [n("Somchai", "สมชาย"), n("Anan", "อนันต์"), n("Kittisak", "กิตติศักดิ์")] },
  { id: "elec", skills: ["electrical"], names: [n("Pimchanok", "พิมพ์ชนก"), n("Suda", "สุดา"), n("Manop", "มานพ")] },
  { id: "mech2", skills: ["mechanical"], names: [n("Nattapong", "ณัฐพงษ์"), n("Chai", "ชัย"), n("Somsak", "สมศักดิ์")] },
  { id: "both", skills: ["mechanical", "electrical"], names: [n("Wichai", "วิชัย"), n("Ratree", "ราตรี"), n("Prasert", "ประเสริฐ")] },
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

/** The person holding a post at a given time. */
export const nameOf = (id: string, t: number, lang: "en" | "th") => CREW.find((c) => c.id === id)!.names[shiftOf(t)][lang];

export const HANDOVER = PAUSES[0].length;

/** A job stays with one shift: laid out by the people who do it, finished before they leave at the end of the handover. */
export function inOneShift(start: number, minutes: number) {
  const s = shiftStart(start);
  return start >= s + PREPARE && start + minutes <= s + SHIFT + HANDOVER;
}

/** When a line that stops at `from` has used up the cars standing after it. */
export function felt(from: number, slack: number, stops: Pause[]) {
  let t = from;
  let left = slack;
  for (const p of stops) {
    if (p.to <= t) continue;
    const run = Math.max(0, p.from - t);
    if (run >= left) break;
    left -= run;
    t = Math.max(t, p.to);
  }
  return left > 0 ? t + left : t;
}
