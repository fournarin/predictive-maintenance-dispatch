/** Finds each label a place where it covers neither another label nor an arm. */

export type Spot = { flip: boolean; lift: number };
type Box = { l: number; t: number; r: number; b: number };
export type Ask = { id: string; x: number; y: number; w: number; was?: Spot; /** The name of a line: it lies beside the line and never on a stalk. */ flat?: boolean };

const TALL = 26;
const STEP = 22;
// Below 0 the label sits beside the joint, for a robot whose head touches the top of the picture.
const LIFTS = [0, 1, 2, 3, 4, 5, 6, -1, -2];

const meet = (a: Box, b: Box, gap = 4) => a.l < b.r + gap && a.r + gap > b.l && a.t < b.b + gap && a.b + gap > b.t;
const boxOf = (a: Ask, s: Spot): Box => {
  const t = a.y - s.lift - TALL;
  return s.flip ? { l: a.x - a.w, r: a.x, t, b: t + TALL } : { l: a.x, r: a.x + a.w, t, b: t + TALL };
};

/** `asks` in order of importance. A label that fits nowhere gets null and stays out of the picture. */
export function arrange(asks: Ask[], crowd: { machine: number; x: number; y: number }[], room: Box): Map<string, Spot | null> {
  const out = new Map<string, Spot | null>();
  const taken: Box[] = [];
  for (const a of asks) {
    if (a.flat) {
      // It ends where the line begins, so it is always read from the left.
      const s = { flip: true, lift: -TALL / 2 };
      const b = boxOf(a, s);
      const shift = Math.max(0, room.l - b.l);
      const ok = b.r + shift < room.r && b.t > room.t && b.b < room.b && !taken.some((o) => meet(b, o, 0));
      if (ok) taken.push(b);
      out.set(a.id, ok ? s : null);
      continue;
    }
    let best: Spot | null = null;
    let least = Infinity;
    if (a.x > room.l && a.x < room.r && a.y > room.t && a.y < room.b)
      for (const flip of [false, true])
        for (const k of LIFTS) {
          const s = { flip, lift: 34 + k * STEP };
          const b = boxOf(a, s);
          if (b.l < room.l || b.r > room.r || b.t < room.t || taken.some((o) => meet(b, o))) continue;
          const over = crowd.filter((p) => p.x > b.l - 12 && p.x < b.r + 12 && p.y > b.t - 10 && p.y < b.b + 10).length;
          const same = a.was && a.was.flip === flip && a.was.lift === s.lift;
          const cost = over * 2 + Math.abs(k) * 0.7 + (flip ? 0.4 : 0) - (same ? 1.5 : 0);
          if (cost < least) (least = cost), (best = s);
        }
    if (best) taken.push(boxOf(a, best));
    out.set(a.id, best);
  }
  return out;
}
