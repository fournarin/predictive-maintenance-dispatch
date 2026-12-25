import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { AXIS_LINK, forward, HOME, LINKS, reach, type Link, type Pose } from "./kinematics";
import { studio } from "./studio";
import { FLOOR_SHADER, GRADE_SHADER } from "./shaders";

export const STATIONS = 4;
export const PER_STATION = 4;
export const ROBOTS = STATIONS * PER_STATION;
// One stray pixel a thousand times brighter than its neighbours turns into a glowing blot. NaN fails the test and goes black.
THREE.ShaderChunk.opaque_fragment += "\ngl_FragColor.rgb = vec3(gl_FragColor.r > 0. ? min(gl_FragColor.r, 5.) : 0., gl_FragColor.g > 0. ? min(gl_FragColor.g, 5.) : 0., gl_FragColor.b > 0. ? min(gl_FragColor.b, 5.) : 0.);\n";
const PITCH = 6.4;
/** Height of the picture on a phone, as a share of the window the views were framed for. */
const STRIP = 0.45;
const RIDE = 0.56; // height of the car's wheel line above the floor
const PLINTH = 0.48;
/** Seconds a car stands at a station, and the part of that spent moving to the next. */
export const TAKT = 60;
const MOVE = 7;

export type RobotLook = {
  /** 0 cold, 1 at its limit. */
  heat: number;
  /** Axis whose bearing is wearing, 1 to 6. */
  axis: number;
  stopped: boolean;
};

const place = (i: number) => {
  const station = Math.floor(i / PER_STATION);
  const k = i % PER_STATION;
  const side = k < 2 ? -1 : 1; // the first two stand on the near side
  const fore = k % 2 === 0 ? -1 : 1;
  return { station, side, fore, x: (station - (STATIONS - 1) / 2) * PITCH + fore * 1.5, y: side * 3.05 };
};

// Where the tips go on the body, for a robot on the +y side, x measured along the car from its own place.
const SPOTS: [x: number, y: number, z: number, dir: [number, number, number]][] = [
  [0.35, 0.93, 0.92, [0.1, -1, -0.12]],
  [0.1, 0.95, 0.95, [0, -1, -0.12]],
  [-0.15, 0.95, 0.98, [-0.1, -1, -0.1]],
  [-0.1, 0.72, 1.62, [0, -1, -0.62]],
  [0.2, 0.7, 1.66, [0.12, -1, -0.62]],
  [0.45, 0.92, 1.28, [0.15, -1, -0.3]],
];

const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

type Eye = { pos: THREE.Vector3; at: THREE.Vector3; fov: number };
const newEye = (): Eye => ({ pos: new THREE.Vector3(), at: new THREE.Vector3(), fov: 25 });
type Arm = { root: THREE.Matrix4; on: Pose[]; off: Pose[]; phase: number; joints: Record<Link, THREE.Matrix4>; slump: number };

export class LineScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(24, 1, 0.5, 120);
  private scene = new THREE.Scene();
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private parts: { mesh: THREE.InstancedMesh; link: Link; local: THREE.Matrix4 }[] = [];
  private cars: THREE.InstancedMesh[] = [];
  private carLocal: THREE.Matrix4[] = [];
  private arms: Arm[] = [];
  private heatAttr = new THREE.InstancedBufferAttribute(new Float32Array(ROBOTS * 4), 4);
  private lookAttr = new THREE.InstancedBufferAttribute(new Float32Array(ROBOTS), 1);
  private sparks: THREE.Points;
  private sparkPos = new Float32Array(ROBOTS * 3);
  private sparkSize = new Float32Array(ROBOTS);
  private pools: THREE.Mesh[] = [];
  private looks: RobotLook[] = Array.from({ length: ROBOTS }, () => ({ heat: 0, axis: 2, stopped: false }));
  private shown = new Float32Array(ROBOTS);
  private hits: THREE.Mesh[] = [];
  private floor: Reflector;
  private watching = -1;
  private lead = -1;
  private arrived = false;
  private travel = 1;
  private from: Eye = newEye();
  private to: Eye = newEye();
  private eye: Eye = newEye();
  private focus = new THREE.Vector3();
  private drift = new THREE.Vector2();
  private leaning = new THREE.Vector2();
  private size = { w: 1, h: 1, dpr: 1 };
  private inset = { left: 0, bottom: 0 };
  ready: Promise<void>;
  lineStopped = false;
  hover = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    const r = this.renderer;
    r.toneMapping = THREE.NoToneMapping; // graded in the last pass
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.camera.up.set(0, 0, 1);

    const s = this.scene;
    s.background = new THREE.Color(0x050608);
    s.fog = new THREE.Fog(0x050608, 20, 52);
    s.environment = studio(r);
    s.environmentIntensity = 0.4;

    const key = new THREE.DirectionalLight(0xf4f6ff, 1.25);
    key.position.set(-6, -3.5, 14);
    key.castShadow = true;
    key.shadow.mapSize.set(3072, 2048);
    Object.assign(key.shadow.camera, { left: -17, right: 17, top: 9, bottom: -9, near: 2, far: 26 });
    key.shadow.radius = 5;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    s.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xa9c4ff, 0.5);
    rim.position.set(16, 12, 5);
    s.add(rim);

    this.floor = this.makeFloor();
    this.makeRails();
    this.sparks = this.makeSparks();

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, target);
    this.composer.addPass(new RenderPass(s, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 1.3);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GRADE_SHADER);
    this.composer.addPass(this.grade);

    this.ready = this.load();
  }

  private makeFloor() {
    const base = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 90),
      new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.7, metalness: 0, envMapIntensity: 0.12 }),
    );
    base.receiveShadow = true;
    this.scene.add(base);
    const f = new Reflector(new THREE.PlaneGeometry(140, 90), { textureWidth: 1024, textureHeight: 512, multisample: 0, shader: FLOOR_SHADER, clipBias: 0.002 });
    const t = f.getRenderTarget().texture;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    const m = f.material as THREE.ShaderMaterial;
    m.transparent = true;
    m.blending = THREE.AdditiveBlending;
    m.depthWrite = false;
    f.position.z = 0.004;
    f.renderOrder = 1;
    this.scene.add(f);

    // Light tubes over the aisles. The camera sees them in the floor and in the metal.
    const tube = new THREE.BoxGeometry(2.5, 0.09, 0.05);
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.5, 3.9), fog: true });
    const spots: THREE.Matrix4[] = [];
    for (let x = -8; x <= 8; x++) for (const y of [-6.4, -2.1, 2.1, 6.4]) spots.push(new THREE.Matrix4().makeTranslation(x * 3.2, y, 7.2));
    const lamps = new THREE.InstancedMesh(tube, lamp, spots.length);
    spots.forEach((m4, i) => lamps.setMatrixAt(i, m4));
    lamps.visible = false; // seen in the floor only: overhead they would run through the page's header
    this.scene.add(lamps);
    const mirror = f.onBeforeRender;
    f.onBeforeRender = (...a) => {
      lamps.visible = true;
      mirror.apply(f, a);
      lamps.visible = false;
    };
    return f;
  }

  private makeRails() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.42, metalness: 0.8 });
    for (const y of [-0.52, 0.52]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(70, 0.16, 0.16), metal);
      rail.position.set(0, y, 0.2);
      rail.castShadow = rail.receiveShadow = true;
      this.scene.add(rail);
    }
    const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1.3, 0.12), metal, 44);
    for (let i = 0; i < 44; i++) legs.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i - 21.5) * 1.6, 0, 0.06));
    this.scene.add(legs);
  }

  private makeSparks() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3));
    g.setAttribute("size", new THREE.BufferAttribute(this.sparkSize, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 1 } },
      vertexShader: `attribute float size; uniform float uScale; varying float v;
        void main(){ v=size; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_Position.z-=.004*gl_Position.w; gl_PointSize=size*uScale/-p.z; }`,
      fragmentShader: `varying float v; void main(){ if(v<.01) discard; vec2 q=gl_PointCoord*2.-1.; float d=length(q);
        float star=exp(-abs(q.x)*22.)*exp(-abs(q.y)*3.2)+exp(-abs(q.y)*22.)*exp(-abs(q.x)*3.2);
        float a=exp(-d*d*80.)*5.+exp(-d*7.)*.3+star*.35; a*=smoothstep(1.,.55,d); gl_FragColor=vec4(vec3(.72,.86,1.)*a,1.); }`,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    this.scene.add(p);
    return p;
  }

  private paint(m: THREE.MeshStandardMaterial) {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>\nattribute vec4 heatAt; attribute float lookAt; varying vec4 vHeat; varying vec3 vW; varying float vLook;`)
        .replace("#include <project_vertex>", `#include <project_vertex>\nvHeat=heatAt; vLook=lookAt; vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec4 vHeat; varying vec3 vW; varying float vLook;
          vec3 ember(float t){ return mix(mix(vec3(.55,.03,.0),vec3(1.,.17,.02),smoothstep(0.,.5,t)),vec3(1.,.55,.2),smoothstep(.55,1.,t)); }`)
        .replace("#include <color_fragment>", `diffuseColor.rgb*=mix(.22,1.,vColor.r)*mix(1.,.34,clamp(-vLook,0.,1.));`)
        .replace("#include <emissivemap_fragment>", `
          float hd=distance(vW,vHeat.xyz); float hk=abs(vHeat.w);
          float hot=hk*exp(-hd*hd/(.05+.09*hk));
          float halo=hk*exp(-hd*hd/.7);
          totalEmissiveRadiance+=ember(clamp(hot*1.15,0.,1.))*(hot*hot*7.+hot*1.2)+vec3(1.,.16,.03)*halo*.3*mix(.4,1.,vColor.r);
          totalEmissiveRadiance+=vec3(.5,.62,.8)*max(vLook,0.)*pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.5)*.9;`);
    };
  }

  private async load() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const { scene: g } = await loader.loadAsync(`${import.meta.env.BASE_URL}line.glb`);
    const named = new Set<string>([...LINKS, "car", "skid"]);
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      // Which link a mesh belongs to, and where it sits inside that link.
      let n: THREE.Object3D | null = o;
      const local = new THREE.Matrix4();
      while (n) {
        n.updateMatrix();
        if (named.has(n.name) && !(n === o || local.equals(new THREE.Matrix4()))) break;
        local.premultiply(n.matrix);
        if (named.has(n.name)) break;
        n = n.parent;
      }
      const name = n!.name;
      const src = o.material as THREE.MeshStandardMaterial;
      const moving = name === "car" || name === "skid";
      const key = src.name + (moving ? "-m" : "");
      let m = mats.get(key);
      if (!m) {
        m = src.clone();
        m.vertexColors = true;
        if (src.name === "shell") Object.assign(m, { roughness: 0.36, metalness: 0 });
        if (src.name === "body") Object.assign(m, { roughness: 0.27, metalness: 1, envMapIntensity: 1.25, side: THREE.DoubleSide });
        if (src.name === "skid" && moving) m.side = THREE.DoubleSide;
        if (moving) m.onBeforeCompile = (sh) => (sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb*=mix(.12,1.,vColor.r);"));
        else this.paint(m);
        mats.set(key, m);
      }
      const geo = o.geometry as THREE.BufferGeometry;
      if (moving) {
        const mesh = new THREE.InstancedMesh(geo, m, STATIONS + 3);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.cars.push(mesh);
        this.carLocal.push(local);
        this.scene.add(mesh);
        return;
      }
      const own = geo.clone();
      own.setAttribute("heatAt", this.heatAttr);
      own.setAttribute("lookAt", this.lookAttr);
      const mesh = new THREE.InstancedMesh(own, m, ROBOTS);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.parts.push({ mesh, link: name as Link, local });
      this.scene.add(mesh);
    });

    for (let i = 0; i < ROBOTS; i++) {
      const p = place(i);
      const root = new THREE.Matrix4().makeTranslation(p.x, p.y, PLINTH).multiply(new THREE.Matrix4().makeRotationZ((-p.side * Math.PI) / 2));
      const inv = root.clone().invert();
      const on: Pose[] = [];
      const off: Pose[] = [];
      const order = SPOTS.map((_, k) => SPOTS[(k + i) % SPOTS.length]!);
      for (const [x, y, z, d] of order) {
        const tip = new THREE.Vector3(p.x + x * -p.fore, y * p.side, z);
        const dir = new THREE.Vector3(d[0] * -p.fore, d[1] * p.side, d[2]).normalize();
        const a = reach(tip.clone().applyMatrix4(inv), dir.clone().transformDirection(inv));
        const b = reach(tip.addScaledVector(dir, -0.26).applyMatrix4(inv), dir.transformDirection(inv));
        if (a && b) (on.push(a), off.push(b));
      }
      this.arms.push({ root, on, off, phase: (i * 0.37) % 1, slump: 0, joints: Object.fromEntries(LINKS.map((l) => [l, new THREE.Matrix4()])) as Record<Link, THREE.Matrix4> });
      const hit = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.6, 2.6), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(p.x, p.y - p.side * 0.6, 1.4);
      hit.userData.robot = i;
      hit.updateMatrixWorld();
      this.hits.push(hit);

      // Heat on the floor around the plinth.
      const pool = new THREE.Mesh(
        new THREE.PlaneGeometry(5, 5),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } },
          vertexShader: `varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
          fragmentShader: `varying vec2 v; uniform float k; void main(){ float d=dot(v,v); gl_FragColor=vec4(vec3(1.,.2,.03)*k*(exp(-d*7.)*.22+exp(-d*2.6)*.1)*smoothstep(1.,.5,d),1.); }`,
        }),
      );
      pool.position.set(p.x, p.y - p.side * 0.35, 0.008);
      pool.visible = false;
      this.pools.push(pool);
      this.scene.add(pool);
    }
  }

  setLooks(looks: RobotLook[]) {
    this.looks = looks;
  }

  /** The robot to keep in view when the window is too small for the line. */
  follow(robot: number) {
    if (robot === this.lead) return;
    const first = this.lead < 0;
    this.lead = robot;
    if (this.watching < 0 && this.size.w < 760) this.look(-1, first);
  }

  /** Turns the camera to one robot, or back to the whole line with -1. */
  look(robot: number, atOnce = false) {
    this.watching = robot;
    this.arrived = false;
    if (atOnce) this.travel = 1;
    else (this.travel = 0), this.from.pos.copy(this.eye.pos), this.from.at.copy(this.eye.at), (this.from.fov = this.eye.fov);
  }

  /** Where the camera wants to be. The line keeps its whole length in view whatever the shape of the window. */
  private wanted(out: Eye) {
    this.frame(out);
    // On a phone the picture is a strip, so the same view goes through a longer lens.
    if (this.size.w < 760) out.fov *= STRIP;
  }

  private frame(out: Eye) {
    const free = Math.max(0.4, (this.size.w - this.inset.left) / Math.max(1, this.size.h - this.inset.bottom));
    if (this.watching < 0) {
      const back = clamp(1.86 / free, 0.92, 2.4);
      out.at.set(0.9, 0, 1.0);
      out.pos.set(-13.5, -25.5, 10.2).multiplyScalar(back).add(out.at);
      out.fov = 24;
      // A phone cannot hold the whole line, so it stands closer, by the robot that matters.
      if (this.size.w < 760) {
        const p = place(Math.max(0, this.lead));
        out.at.set(clamp(p.x - 1.2, -8, 8), p.y * 0.3, 1.75);
        out.pos.set(-19, -36, 15).multiplyScalar(clamp(1.15 / free, 0.8, 1.5)).add(out.at);
      }
      return;
    }
    const p = place(this.watching);
    const arm = this.arms[this.watching];
    const joint = arm ? new THREE.Vector3().setFromMatrixPosition(arm.joints[AXIS_LINK[this.looks[this.watching]!.axis - 1]!]) : new THREE.Vector3(p.x, p.y, 1.4);
    // Follow the joint loosely: the arm works, the camera should not twitch with it.
    this.focus.lerp(joint, this.arrived ? 0.02 : 1);
    this.arrived = true;
    out.at.copy(this.focus).lerp(new THREE.Vector3(p.x, p.y, 1.5), 0.45);
    const back = clamp(1.5 / free, 0.95, 1.7);
    out.pos.set(p.x - 3.1 * back, p.y + p.side * 5.4 * back, 2.7);
    out.fov = 30;
  }

  private fly(dt: number) {
    const to = this.to;
    this.wanted(to);
    this.travel = dt === 0 ? 1 : Math.min(1, this.travel + dt / 1.7);
    const k = ease(this.travel);
    this.eye.pos.lerpVectors(this.from.pos, to.pos, k);
    // Over the line rather than through it.
    if (this.travel < 1) this.eye.pos.z += Math.sin(Math.PI * k) * Math.min(3, Math.abs(this.from.pos.y - to.pos.y) * 0.22);
    this.eye.at.lerpVectors(this.from.at, to.at, k);
    this.eye.fov = THREE.MathUtils.lerp(this.from.fov, to.fov, k);
    this.camera.position.copy(this.eye.pos);
    this.camera.position.x += this.drift.x;
    this.camera.position.z += this.drift.y;
    this.camera.fov = this.eye.fov;
    const far = this.eye.pos.distanceTo(this.eye.at);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = far - 1;
    fog.far = far + 36;
    this.camera.lookAt(this.eye.at);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** A slight turn of the head after the pointer, -1 to 1 each way. */
  lean(x: number, y: number) {
    this.leaning.set(x, y);
  }

  /** Room the page's own words take, in CSS pixels, so the line is centred in what is left. */
  setInset(left: number, bottom: number) {
    this.inset = { left, bottom };
    this.applyInset();
  }

  private applyInset() {
    const { w, h } = this.size;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, -this.inset.left / 2, this.inset.bottom / 2, w, h);
  }

  resize(w: number, h: number, dpr: number) {
    this.size = { w, h, dpr };
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloom.setSize((w * dpr) / 2, (h * dpr) / 2);
    this.floor.getRenderTarget().setSize(Math.round(Math.min(1280, w * dpr * 0.5)), Math.round(Math.min(800, h * dpr * 0.5)));
    this.applyInset();
  }

  pick(x: number, y: number) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2), this.camera);
    const hit = ray.intersectObjects(this.hits, false)[0];
    return hit ? (hit.object.userData.robot as number) : -1;
  }

  /** Where the arms are on the page, as points to keep words away from. */
  crowd(): { robot: number; x: number; y: number }[] {
    const v = new THREE.Vector3();
    return this.arms.flatMap((arm, robot) =>
      LINKS.flatMap((l) => {
        v.setFromMatrixPosition(arm.joints[l]).project(this.camera);
        return v.z < 1 ? [{ robot, x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }] : [];
      }),
    );
  }

  /** Where a robot's worn axis is on the page, in CSS pixels. */
  locate(i: number, lift = 0) {
    const arm = this.arms[i];
    if (!arm) return null;
    const v = new THREE.Vector3().setFromMatrixPosition(arm.joints[AXIS_LINK[this.looks[i]!.axis - 1]!]);
    v.z += lift;
    v.project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  private pose(arm: Arm, t: number, stopped: boolean, out: Pose): number {
    const n = arm.on.length;
    const local = t % TAKT;
    let weld = 0;
    let q: Pose;
    if (local < MOVE || n === 0) {
      // Out of the way while the bodies move on.
      const back = ease(clamp(local / 1.6));
      const fwd = ease(clamp((local - (MOVE - 1.6)) / 1.6));
      q = HOME.map((h, k) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(arm.off[0]?.[k] ?? h, h, back), arm.off[0]?.[k] ?? h, fwd)) as Pose;
    } else {
      const span = TAKT - MOVE;
      const beats = n * 3;
      const beat = span / beats;
      const at = (local - MOVE) / beat;
      const k = Math.floor(at) % n;
      const u = at % 1;
      const a = arm.on[k]!;
      const b = arm.off[k]!;
      const c = arm.off[(k + 1) % n]!;
      const go = ease(clamp(u / 0.16));
      const leave = ease(clamp((u - 0.6) / 0.12));
      const cross = ease(clamp((u - 0.72) / 0.28));
      q = b.map((v, j) => {
        const pressed = THREE.MathUtils.lerp(v, a[j]!, go);
        const freed = THREE.MathUtils.lerp(pressed, v, leave);
        return THREE.MathUtils.lerp(freed, c[j]!, cross);
      }) as Pose;
      if (u > 0.2 && u < 0.56) weld = Math.sin(((u - 0.2) / 0.36) * Math.PI);
    }
    arm.slump += ((stopped ? 1 : 0) - arm.slump) * 0.08;
    for (let j = 0; j < 6; j++) out[j] = THREE.MathUtils.lerp(q[j]!, HOME[j]!, arm.slump);
    return weld * (1 - arm.slump);
  }

  /** Draws the line as it is `t` seconds into its run. */
  render(t: number, dt = 0.016) {
    if (this.parts.length) {
      const q: Pose = [0, 0, 0, 0, 0, 0];
      const m = new THREE.Matrix4();
      const v = new THREE.Vector3();
      const settle = dt === 0 ? 1 : 1 - Math.exp(-dt * 4);
      this.arms.forEach((arm, i) => {
        const look = this.looks[i]!;
        const weld = this.pose(arm, t + arm.phase * 2.2, look.stopped || this.lineStopped, q);
        forward(arm.root, q, arm.joints);
        this.shown[i]! += (look.heat - this.shown[i]!) * settle;
        v.setFromMatrixPosition(arm.joints[AXIS_LINK[look.axis - 1]!]);
        this.heatAttr.setXYZW(i, v.x, v.y, v.z, this.shown[i]!);
        const want = this.hover === i ? 1 : look.stopped ? -1 : 0;
        this.lookAttr.setX(i, this.lookAttr.getX(i) + (want - this.lookAttr.getX(i)) * (dt === 0 ? 1 : 1 - Math.exp(-dt * 10)));
        const pool = this.pools[i]!;
        pool.visible = this.shown[i]! > 0.02;
        (pool.material as THREE.ShaderMaterial).uniforms.k!.value = this.shown[i]!;
        v.set(0.8, 0, 0).applyMatrix4(arm.joints.gun);
        v.toArray(this.sparkPos, i * 3);
        const flick = 0.55 + 0.45 * Math.sin(t * 61 + i * 7) * Math.sin(t * 37 + i);
        this.sparkSize[i] = weld > 0.05 ? weld * flick : 0;
      });
      for (const p of this.parts) {
        for (let i = 0; i < ROBOTS; i++) p.mesh.setMatrixAt(i, m.multiplyMatrices(this.arms[i]!.joints[p.link], p.local));
        p.mesh.instanceMatrix.needsUpdate = true;
      }
      const local = t % TAKT;
      const slide = this.lineStopped ? 1 : ease(clamp(local / MOVE));
      this.cars.forEach((mesh, c) => {
        for (let i = 0; i < mesh.count; i++) {
          const x = (i - 2 - (STATIONS - 1) / 2 + slide) * PITCH;
          mesh.setMatrixAt(i, m.makeTranslation(x, 0, RIDE).multiply(this.carLocal[c]!));
        }
        mesh.instanceMatrix.needsUpdate = true;
      });
      this.heatAttr.needsUpdate = this.lookAttr.needsUpdate = true;
      this.sparks.geometry.attributes.position!.needsUpdate = true;
      this.sparks.geometry.attributes.size!.needsUpdate = true;
      (this.sparks.material as THREE.ShaderMaterial).uniforms.uScale!.value = this.size.h * this.size.dpr * 2.6;
    }
    this.drift.lerp(new THREE.Vector2(this.leaning.x * 0.7, this.leaning.y * -0.3), dt === 0 ? 1 : 1 - Math.exp(-dt * 2));
    this.fly(dt);
    this.grade.uniforms.uTime!.value = t % 10;
    this.composer.render();
  }

  dispose() {
    this.composer.dispose();
    this.renderer.dispose();
  }
}
