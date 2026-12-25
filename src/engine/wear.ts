import { FAULTS, MACHINES, type FaultKind } from "./plant.ts";
import { mix, rng } from "./rng.ts";

/** One part wearing out: what is really happening, which the forecaster never sees. */
export type Wear = {
  id: string;
  machine: number;
  axis: number;
  kind: FaultKind;
  from: number;
  normal: number;
  /** Minutes from the first wear to the limit. */
  life: number;
  /** 0 is a straight climb; higher stays flat longer and ends steeper. */
  bend: number;
  /** Half of the bent climbs follow a power of time, a curve the forecaster does not have on its list. */
  power: boolean;
  seed: number;
};

/**
 * Share of parts that go within minutes, with nothing to see beforehand. Assumed:
 * most of the seventeen real bearings in bench/bearings.ts went that way, but they
 * were overloaded on purpose to die in hours.
 */
export const SUDDEN = 0.2;

export function newWear(seed: number, machine: number, from: number, sudden = SUDDEN): Wear {
  const r = rng(seed);
  const kind = r.pick(["bearing", "bearing", "motor", "grease"] as const);
  const f = FAULTS[kind];
  return {
    id: `${machine}-${Math.round(from)}`,
    machine,
    kind,
    from,
    axis: r.pick(f.axes),
    normal: r.between(...f.normal),
    life: rng(mix(seed, 41)).next() < sudden ? r.between(4, 24) : r.between(200, 660),
    bend: r.next() < 0.3 ? 0 : r.between(0.8, 3.4),
    power: r.next() < 0.5,
    seed: mix(seed, 77),
  };
}

/** The level without noise. */
export function level(w: Wear, t: number) {
  const u = Math.max(0, (t - w.from) / w.life);
  const g = w.bend < 1e-3 ? u : w.power ? u ** (1 + w.bend) : Math.expm1(w.bend * u) / Math.expm1(w.bend);
  return w.normal + (FAULTS[w.kind].limit - w.normal) * g;
}

/** When the robot trips if nobody comes. */
export const tripsAt = (w: Wear) => w.from + w.life;

/** What the sensor reports for a given minute: noise, and now and then a spike. */
export function reading(w: Wear, t: number) {
  const r = rng(mix(w.seed, Math.round(t)));
  const f = FAULTS[w.kind];
  const v = level(w, t) + r.normal() * f.noise;
  return r.next() < 0.006 ? v + f.noise * r.between(8, 16) : v;
}

export type Series = { t: number[]; y: number[] };

/** Readings from `from` to `to`, one every `every` minutes. */
export function readings(w: Wear, from: number, to: number, every = 2): Series {
  const t: number[] = [];
  const y: number[] = [];
  for (let m = Math.ceil(from / every) * every; m <= to; m += every) {
    t.push(m);
    y.push(reading(w, m));
  }
  return { t, y };
}

/** Parts that start to wear between two moments, on a plant that is the same for everyone who looks. */
export function wearBetween(plant: number, from: number, to: number, perDay = 13, sudden = SUDDEN): Wear[] {
  const slot = 30;
  const out: Wear[] = [];
  for (let s = Math.floor(from / slot); s * slot < to; s++) {
    const r = rng(mix(plant, s));
    if (r.next() > (perDay * slot) / 1440) continue;
    const at = s * slot + r.between(0, slot);
    if (at < from || at >= to) continue;
    out.push(newWear(mix(plant, s, 5), Math.floor(r.next() * MACHINES), at, sudden));
  }
  return out;
}
