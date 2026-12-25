import { Matrix4, Vector3 } from "three";

/** Joint angles of a six-axis arm, in radians, axis 1 first. */
export type Pose = [number, number, number, number, number, number];

// Link lengths of the arm in public/line.glb, in metres.
const SHOULDER_X = 0.32;
const SHOULDER_Z = 0.78;
const UPPER = 1.125;
const FORE_X = 1.1425;
const FORE_Z = 0.2;
const WRIST_TO_FLANGE = 0.2;
export const GUN_LENGTH = 0.78;
const FORE = Math.hypot(FORE_X, FORE_Z);
const FORE_TILT = Math.atan2(FORE_Z, FORE_X);

/** Folded back, out of the way of a passing car. */
export const HOME: Pose = [0, -0.42, 0.62, 0, 0.55, 0];

/**
 * Joint angles that put the welding tips at `tip`, the gun pointing along `dir`,
 * in the frame of the robot's own base (x forward, z up). Null when out of reach.
 */
export function reach(tip: Vector3, dir: Vector3, roll = 0): Pose | null {
  const x = dir.clone().normalize();
  const w = tip.clone().addScaledVector(x, -(GUN_LENGTH + WRIST_TO_FLANGE));
  const q1 = Math.atan2(w.y, w.x);
  const r = Math.hypot(w.x, w.y) - SHOULDER_X;
  const h = w.z - SHOULDER_Z;
  const d = Math.hypot(r, h);
  if (d > UPPER + FORE - 0.02 || d < 0.35) return null;
  const lift = Math.atan2(h, r);
  const inner = Math.acos((UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d));
  const q2 = Math.PI / 2 - (lift + inner);
  const ex = UPPER * Math.sin(q2);
  const ez = UPPER * Math.cos(q2);
  const pitch = FORE_TILT - Math.atan2(h - ez, r - ex);
  const q3 = pitch - q2;

  // Wrist: what is left of the wanted orientation after the first three axes.
  const up = Math.abs(x.z) > 0.95 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
  const y = up.cross(x).normalize();
  const z = x.clone().cross(y);
  const want = new Matrix4().makeBasis(x, y, z).multiply(new Matrix4().makeRotationX(roll));
  const arm = new Matrix4().makeRotationZ(q1).multiply(new Matrix4().makeRotationY(pitch));
  const e = arm.transpose().multiply(want).elements;
  const q5 = Math.acos(Math.min(1, Math.max(-1, e[0]!)));
  const s = Math.sin(q5);
  const q4 = s < 1e-4 ? 0 : Math.atan2(e[1]!, -e[2]!);
  const q6 = s < 1e-4 ? roll : Math.atan2(e[4]!, e[8]!);
  // The other way round the wrist is the same place with less winding.
  if (Math.abs(q4) > Math.PI / 2) return [q1, q2, q3, q4 - Math.sign(q4) * Math.PI, -q5, q6 - Math.sign(q6) * Math.PI];
  return [q1, q2, q3, q4, q5, q6];
}

export const LINKS = ["base", "l1", "cyl", "pis", "l2", "l3", "l4", "l5", "l6", "gun"] as const;
export type Link = (typeof LINKS)[number];

const T = new Matrix4();
const R = new Matrix4();
const step = (out: Matrix4, from: Matrix4, x: number, y: number, z: number, axis: "x" | "y" | "z", q: number) => {
  T.makeTranslation(x, y, z);
  if (axis === "x") R.makeRotationX(q);
  else if (axis === "y") R.makeRotationY(q);
  else R.makeRotationZ(q);
  return out.copy(from).multiply(T).multiply(R);
};

/** Fills `out` with the world matrix of every link. */
export function forward(root: Matrix4, q: Pose, out: Record<Link, Matrix4>) {
  out.base.copy(root);
  step(out.l1, out.base, 0, 0, SHOULDER_Z, "z", q[0]);
  step(out.cyl, out.l1, -0.349, -0.194, -0.142, "y", -0.25 * q[1]);
  // The rod slides out of the cylinder along its own axis as the arm leans.
  out.pis.copy(out.cyl).multiply(T.makeTranslation(0.15 * q[1], 0, 0));
  step(out.l2, out.l1, SHOULDER_X, 0, 0, "y", q[1]);
  step(out.l3, out.l2, 0, 0, UPPER, "y", q[2]);
  step(out.l4, out.l3, 0, 0, FORE_Z, "x", q[3]);
  step(out.l5, out.l4, FORE_X, 0, 0, "y", q[4]);
  step(out.l6, out.l5, WRIST_TO_FLANGE, 0, 0, "x", q[5]);
  out.gun.copy(out.l6);
}

/** Which link's origin sits at each axis: where the bearing of that axis is. */
export const AXIS_LINK: Link[] = ["l1", "l2", "l3", "l4", "l5", "l6"];
