import * as THREE from "three";

/** The light the metal sees: rows of tubes in a dark hall. Drawn once, at load. */
export function studio(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0.012, 0.014, 0.018);
  const lamp = (w: number, h: number, d: number, x: number, y: number, z: number, k: number, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint[0]! * k, tint[1]! * k, tint[2]! * k) }));
    m.position.set(x, y, z);
    s.add(m);
  };
  // PMREM looks at y-up; the line is z-up, and environmentRotation is set by the caller's scene.
  for (const y of [-3.4, -1.15, 1.15, 3.4]) lamp(26, 0.34, 0.1, 0, y, 5, 15, [0.95, 0.98, 1]);
  lamp(0.1, 9, 2.2, 13, 0, 1.6, 1.6, [0.6, 0.76, 1]);
  lamp(0.1, 9, 1.4, -13, 0, 2.6, 1.0, [1, 0.9, 0.8]);
  lamp(30, 0.1, 0.5, 0, -9, 2.6, 1.8, [0.9, 0.95, 1]);
  lamp(30, 0.1, 0.35, 0, 9, 3.2, 2.4, [0.7, 0.82, 1]);
  lamp(40, 40, 0.1, 0, 0, -4, 0.02);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.012).texture;
  p.dispose();
  return t;
}
