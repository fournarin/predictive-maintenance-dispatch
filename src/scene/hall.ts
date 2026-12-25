import * as THREE from "three";
import { END, heading, ROW, rowY } from "./layout";

type Wash = (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial;
const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

function boxes(scene: THREE.Scene, size: [number, number, number], m: THREE.Material, where: THREE.Matrix4[], shadow = true) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(...size), m, where.length);
  where.forEach((w, i) => mesh.setMatrixAt(i, w));
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

/** The paint booth's box, and the stretch at the end where finished cars stand under light. */
export const BOOTH = { x0: -13, x1: 6.4, y: rowY(3), half: 4.55, top: 4.3 };
export const SHOW = { x0: -13.2, x1: 34, y: rowY(4), half: 2.6, top: 3.3 };

/** Everything in the hall that never moves: conveyors, the booth, the light arches. */
export function furnish(scene: THREE.Scene, wash: Wash) {
  const metal = wash(new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.42, metalness: 0.8 }));
  const frame = wash(new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.38, metalness: 0.7 }));
  const long: THREE.Matrix4[] = [], legs: THREE.Matrix4[] = [], cross: THREE.Matrix4[] = [], feet: THREE.Matrix4[] = [];
  for (let l = 1; l < 5; l++) {
    const y = rowY(l);
    for (const s of [-0.52, 0.52]) long.push(at(0, y + s, 0.2));
    for (let i = 0; i < 22; i++) legs.push(at((i - 10.5) * 1.6, y, 0.06));
    if (l < 4) {
      const x = heading(l) * END;
      for (const s of [-1.5, 1.5]) cross.push(at(x + s, y - ROW / 2, 0.2));
      for (let i = 0; i < 6; i++) feet.push(at(x, y - ROW / 2 + (i - 2.5) * 1.7, 0.06));
    }
  }
  boxes(scene, [END * 2 + 5.4, 0.16, 0.16], metal, long);
  boxes(scene, [0.1, 1.3, 0.12], metal, legs);
  boxes(scene, [0.18, ROW, 0.16], metal, cross);
  boxes(scene, [3.2, 0.1, 0.12], metal, feet);
  // The way out for finished cars, and the bar that feeds the presses.
  for (const s of [-0.52, 0.52]) boxes(scene, [14, 0.16, 0.16], metal, [at(END + 9.5, rowY(4) + s, 0.2)]);
  for (const s of [-1.35, 1.35]) boxes(scene, [END * 2 + 4, 0.09, 0.14], frame, [at(0, rowY(0) + s, 1.5)]);

  // ── paint booth ──
  const b = BOOTH, bays = 3, bay = (b.x1 - b.x0) / bays;
  const posts: THREE.Matrix4[] = [], beams: THREE.Matrix4[] = [];
  for (let i = 0; i <= bays; i++) {
    const x = b.x0 + i * bay;
    for (const s of [-1, 1]) posts.push(at(x, b.y + s * b.half, b.top / 2));
    beams.push(at(x, b.y, b.top));
  }
  boxes(scene, [0.14, 0.14, b.top], frame, posts);
  boxes(scene, [0.14, b.half * 2 + 0.14, 0.18], frame, beams);
  boxes(scene, [b.x1 - b.x0 + 0.14, 0.14, 0.2], frame, [-1, 1].map((s) => at((b.x0 + b.x1) / 2, b.y + s * b.half, b.top)));
  boxes(scene, [b.x1 - b.x0, 0.1, 0.12], frame, [-1, 1].map((s) => at((b.x0 + b.x1) / 2, b.y + s * b.half, 0.12)));
  const lamp = wash(new THREE.MeshStandardMaterial({ color: 0, emissive: new THREE.Color(1.7, 1.86, 2.1) }));
  const panels: THREE.Matrix4[] = [];
  for (let i = 0; i < bays * 2; i++) for (const s of [-1, 0, 1]) panels.push(at(b.x0 + (i + 0.5) * (bay / 2), b.y + s * 2.7, b.top + 0.02));
  // Seen from below and in the floor. From above there is no roof, so the work can be watched.
  const face = new THREE.PlaneGeometry(bay / 2 - 0.35, 1.5).rotateX(Math.PI);
  const ceiling = new THREE.InstancedMesh(face, lamp, panels.length);
  panels.forEach((p, i) => ceiling.setMatrixAt(i, p));
  ceiling.frustumCulled = false;
  scene.add(ceiling);
  const pane = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uKeep: { value: null } },
    vertexShader: `varying vec2 v; varying vec3 vW; void main(){ v=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec2 v; varying vec3 vW; uniform vec2 uKeep;
      void main(){ float s=v.x*3.+v.y*.55; float streak=smoothstep(.1,.16,fract(s))*smoothstep(.42,.3,fract(s)); float up=pow(v.y,3.);
        vec3 c=vec3(.55,.68,.85)*(.012+.03*streak*(.35+v.y)+.045*up); float k=step(uKeep.x,vW.y)*step(vW.y,uKeep.y); gl_FragColor=vec4(c*k,1.); }`,
  });
  for (const s of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(b.x1 - b.x0, b.top - 0.3), pane);
    g.rotation.x = Math.PI / 2;
    g.position.set((b.x0 + b.x1) / 2, b.y + s * b.half, b.top / 2 + 0.05);
    g.renderOrder = 3;
    scene.add(g);
  }
  // Its floor is a pale grate, lit from above.
  const grate = wash(new THREE.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.8 }));
  const slats: THREE.Matrix4[] = [];
  for (let i = 0; i < 64; i++) slats.push(at(b.x0 + 0.15 + i * ((b.x1 - b.x0 - 0.3) / 63), b.y, 0.05));
  boxes(scene, [0.2, b.half * 2 - 0.2, 0.03], grate, slats, false);

  // ── light arches over the finished cars ──
  const arch: THREE.Matrix4[] = [], stand: THREE.Matrix4[] = [], glow: THREE.Matrix4[] = [], side: THREE.Matrix4[] = [];
  for (const x of [-12.8, -9.6, 6.4, 9.6, 12.8, 21.6, 27.2]) {
    const y = rowY(4);
    arch.push(at(x, y, 3.29));
    glow.push(at(x, y, 3.222));
    for (const s of [-1, 1]) (stand.push(at(x, y + s * 2.35, 1.66)), side.push(at(x, y + s * 2.26, 1.72)));
  }
  boxes(scene, [0.2, 4.9, 0.18], frame, arch);
  boxes(scene, [0.2, 0.12, 3.32], frame, stand);
  const tube = wash(new THREE.MeshStandardMaterial({ color: 0, emissive: new THREE.Color(2.3, 2.45, 2.7) }));
  boxes(scene, [0.09, 4.4, 0.05], tube, glow, false);
  boxes(scene, [0.09, 0.05, 2.7], tube, side, false);
  return { pane };
}

/** Light tubes over the aisles. The camera sees them in the floor only. */
export function tubes() {
  const spots: THREE.Matrix4[] = [];
  for (let x = -9; x <= 9; x++)
    for (let l = 0; l < 5; l++) for (const s of [-1, 1]) spots.push(at(x * 3.2, rowY(l) + s * 4.6, 7.4));
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.09, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2.1, 2.35) }), spots.length);
  spots.forEach((s, i) => m.setMatrixAt(i, s));
  m.frustumCulled = false;
  return m;
}
