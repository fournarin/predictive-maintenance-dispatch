import { Matrix4, Vector3 } from "three";
import { expect, test } from "vitest";
import { forward, GUN_LENGTH, LINKS, reach, type Link } from "./kinematics";

test("the tips arrive where the arm was sent", () => {
  const out = Object.fromEntries(LINKS.map((l) => [l, new Matrix4()])) as Record<Link, Matrix4>;
  let solved = 0;
  for (const x of [1.7, 2, 2.3])
    for (const y of [-0.8, 0, 0.8])
      for (const z of [0.2, 0.7, 1.2])
        for (const d of [new Vector3(1, 0, -0.2), new Vector3(1, 0.3, 0.2), new Vector3(0.6, 0, -1)]) {
          const tip = new Vector3(x, y, z);
          const q = reach(tip, d);
          if (!q) continue;
          solved++;
          forward(new Matrix4(), q, out);
          const got = new Vector3(GUN_LENGTH, 0, 0).applyMatrix4(out.gun);
          expect(got.distanceTo(tip)).toBeLessThan(1e-3);
        }
  expect(solved).toBeGreaterThan(60);
});
