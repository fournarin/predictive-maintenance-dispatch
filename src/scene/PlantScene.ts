import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { LINES, MACHINES, type FaultKind } from "../engine/plant";
import { Flock, MIRROR, NEAR } from "./flock";
import { BOOTH, furnish, SHOW, tubes } from "./hall";
import { AXIS_LINK, forward, HOME, LINKS, reach, type Link, type Pose } from "./kinematics";
import { cars, CHAIN, END, heading, PLACES, PLINTH, RIDE, ROW, rowY, stationX, type Car, type Tool } from "./layout";
import { studio } from "./studio";
import { FLOOR_SHADER, GRADE_SHADER } from "./shaders";

// One stray pixel a thousand times brighter than its neighbours turns into a glowing blot. NaN fails the test and goes black.
THREE.ShaderChunk.opaque_fragment += "\ngl_FragColor.rgb = vec3(gl_FragColor.r > 0. ? min(gl_FragColor.r, 3.) : 0., gl_FragColor.g > 0. ? min(gl_FragColor.g, 3.) : 0., gl_FragColor.b > 0. ? min(gl_FragColor.b, 3.) : 0.);\n";
/** Height of the picture on a phone, as a share of the window the views were framed for. */
const STRIP = 0.45;
/** Seconds a car stands at a station, and the part of that spent moving to the next. */
export const TAKT = 60;
const MOVE = 7;

export type MachineLook = {
  /** 0 cold, 1 at its limit. */
  heat: number;
  /** Axis whose bearing is wearing, 1 to 6. */
  axis: number;
  kind: FaultKind;
  stopped: boolean;
};

/** What the camera is on: the whole plant, one line, or one machine. */
export type View = { on: "plant" } | { on: "line"; id: number } | { on: "machine"; id: number };
export const WHOLE: View = { on: "plant" };

/** Where the tool goes on the car, for a machine on the +y side, x measured along the car from its own place. */
type Spot = [x: number, y: number, z: number, dir: [number, number, number]];
const WELD: Spot[] = [
  [0.35, 0.93, 0.92, [0.1, -1, -0.12]],
  [0.1, 0.95, 0.95, [0, -1, -0.12]],
  [-0.15, 0.95, 0.98, [-0.1, -1, -0.1]],
  [-0.1, 0.72, 1.62, [0, -1, -0.62]],
  [0.2, 0.7, 1.66, [0.12, -1, -0.62]],
  [0.45, 0.92, 1.28, [0.15, -1, -0.3]],
];
const FLOORPAN: Spot[] = [
  [0.9, 0.7, 0.84, [0.2, -1, -0.7]],
  [0.45, 0.74, 0.84, [0.1, -1, -0.7]],
  [0, 0.7, 0.86, [0, -1, -0.8]],
  [-0.45, 0.74, 0.84, [-0.1, -1, -0.7]],
  [-0.9, 0.7, 0.84, [-0.2, -1, -0.7]],
];
const SPRAY: Spot[] = [
  [1.5, 0.95, 1.1, [0.3, -1, -0.15]],
  [0.8, 1.0, 1.0, [0.12, -1, -0.1]],
  [0, 1.0, 1.0, [0, -1, -0.1]],
  [-0.8, 1.0, 1.05, [-0.12, -1, -0.1]],
  [-1.4, 0.95, 1.2, [-0.25, -1, -0.2]],
  [-0.7, 0.6, 1.72, [-0.1, -0.75, -0.8]],
  [0.1, 0.55, 1.78, [0, -0.7, -0.85]],
  [0.9, 0.7, 1.42, [0.12, -0.75, -0.8]],
];
const GLAZE: Spot[] = [
  [0.1, 0.72, 1.56, [0, -1, -0.35]],
  [-0.65, 0.7, 1.56, [-0.1, -1, -0.35]],
];
const WHEEL: Spot[] = [
  [1.25, 1.24, 1.1, [0.1, -1, 0]],
  [-1.55, 1.24, 1.1, [-0.1, -1, 0]],
];

/** Colours the plant paints in. No red or orange: on this page those mean heat. */
const PAINTS = [0xc9ced4, 0x0f2f3f, 0x9aa7a4, 0x101317, 0x27433a, 0xe2e0d8, 0x1a2c57].map((c) => new THREE.Color(c));
const PRIMER = new THREE.Color(0x6e7378);
const paintOf = (id: number) => PAINTS[(((id * 7919) % PAINTS.length) + PAINTS.length) % PAINTS.length]!;
/** Where on a press each kind of part sits. */
const PRESS_PART: Record<FaultKind, [number, number, number]> = { bearing: [0.55, -2.05, 5.0], motor: [-1.05, -0.6, 6.1], grease: [-1.95, -2.05, 2.6] };

const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

type Eye = { pos: THREE.Vector3; at: THREE.Vector3; fov: number; /** Rows outside this stretch of y dissolve, so nothing stands in the way. */ keep: THREE.Vector2; /** Half width and depth the shadows cover. */ cover: THREE.Vector2 };
const newEye = (): Eye => ({ pos: new THREE.Vector3(), at: new THREE.Vector3(), fov: 25, keep: new THREE.Vector2(-90, 90), cover: new THREE.Vector2(17, 9) });
type Arm = { machine: number; tool: Tool; root: THREE.Matrix4; on: Pose[]; off: Pose[]; phase: number; joints: Record<Link, THREE.Matrix4>; slump: number };
const LAMPS_IN = [BOOTH, SHOW].map((b) => ({ lo: new THREE.Vector3(b.x0, b.y - b.half, -0.1), hi: new THREE.Vector3(b.x1, b.y + b.half, b.top) }));

export class PlantScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(24, 1, 0.5, 260);
  private scene = new THREE.Scene();
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private key: THREE.DirectionalLight;
  private links: { flock: Flock; link: Link; tool?: Tool }[] = [];
  private flocks: Partial<Record<string, Flock[]>> = {};
  private arms: Arm[] = [];
  private armOf: (Arm | undefined)[] = [];
  private sparks: THREE.Points;
  private sparkPos = new Float32Array(MACHINES * 3);
  private sparkSize = new Float32Array(MACHINES);
  private mist: THREE.InstancedMesh;
  private pools: THREE.InstancedMesh;
  private looks: MachineLook[] = Array.from({ length: MACHINES }, () => ({ heat: 0, axis: 2, kind: "bearing", stopped: false }));
  private shown = new Float32Array(MACHINES);
  private lit = new Float32Array(MACHINES);
  private hits: THREE.Mesh[] = [];
  private floor: Reflector;
  private keep = { value: new THREE.Vector2(-90, 90) };
  private boxLo = { value: LAMPS_IN.map((b) => b.lo) };
  private boxHi = { value: LAMPS_IN.map((b) => b.hi) };
  private view: View = WHOLE;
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
  private loaded = false;
  private train: { minute: number; key: number; cars: Car[] } = { minute: NaN, key: 0, cars: [] };
  /** Whether a line ran in a given minute of the plant's clock, and which minute it is. */
  private clock = { minute: 0, running: (_line: number, _minute: number) => true };
  private changed = 0;
  ready: Promise<void>;
  hover: View | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    const r = this.renderer;
    r.toneMapping = THREE.NoToneMapping; // graded in the last pass
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.camera.up.set(0, 0, 1);
    this.camera.layers.enable(NEAR);

    const s = this.scene;
    s.background = new THREE.Color(0x050608);
    s.fog = new THREE.Fog(0x050608, 20, 52);
    s.environment = studio(r);
    s.environmentIntensity = 0.4;

    this.key = new THREE.DirectionalLight(0xf4f6ff, 1.25);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(3072, 2048);
    this.key.shadow.radius = 4;
    this.key.shadow.bias = -0.0008;
    this.key.shadow.normalBias = 0.03;
    s.add(this.key, this.key.target);
    const rim = new THREE.DirectionalLight(0xa9c4ff, 0.5);
    rim.position.set(16, 12, 5);
    s.add(rim);

    this.floor = this.makeFloor();
    const { pane } = furnish(s, (m) => this.wash(m));
    pane.uniforms.uKeep = this.keep;
    this.sparks = this.makeSparks();
    this.mist = this.makeMist();
    this.pools = this.makePools();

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
    const plane = new THREE.PlaneGeometry(220, 180);
    const slab = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.7, metalness: 0, envMapIntensity: 0.12 });
    // Walkways between the lines: worn paint, and the light of the tubes above them.
    slab.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vP;").replace("#include <project_vertex>", "#include <project_vertex>\nvP=position.xy;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vP;
        float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`)
        .replace("#include <color_fragment>", `
          float lane=abs(fract(vP.y/${ROW.toFixed(1)})-.5)*${ROW.toFixed(1)}; // 0 in the middle of an aisle
          float inHall=smoothstep(${(END + 6).toFixed(1)},${(END + 4).toFixed(1)},abs(vP.x))*smoothstep(${(ROW * 2.7).toFixed(1)},${(ROW * 2.6).toFixed(1)},abs(vP.y));
          float w=fwidth(vP.y); float mark=smoothstep(.05+w,.05,abs(lane-.78))*w/max(w,.03);
          float worn=.55+.45*n2(vP*vec2(.7,3.))*smoothstep(.2,.7,n2(vP*5.));
          diffuseColor.rgb+=inHall*(vec3(.075,.08,.086)*mark*worn+vec3(.016,.018,.021)*exp(-lane*lane*.5));`);
    };
    const base = new THREE.Mesh(plane, slab);
    base.receiveShadow = true;
    this.scene.add(base);
    const f = new Reflector(plane, { textureWidth: 1024, textureHeight: 512, multisample: 0, shader: FLOOR_SHADER, clipBias: 0.002 });
    const mirror = (f as unknown as { getReflectionCamera(c: THREE.Camera): THREE.Camera }).getReflectionCamera(this.camera); // there, but not in the types
    mirror.layers.set(0);
    mirror.layers.enable(MIRROR);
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
    const lamps = tubes();
    lamps.layers.set(MIRROR);
    this.scene.add(lamps);
    return f;
  }

  private makeSparks() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3));
    g.setAttribute("size", new THREE.BufferAttribute(this.sparkSize, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 1 }, uKeep: this.keep },
      vertexShader: `attribute float size; uniform float uScale; uniform vec2 uKeep; varying float v;
        void main(){ v=size*step(uKeep.x,position.y)*step(position.y,uKeep.y); vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_Position.z-=.004*gl_Position.w; gl_PointSize=v*uScale/-p.z; }`,
      fragmentShader: `varying float v; void main(){ if(v<.01) discard; vec2 q=gl_PointCoord*2.-1.; float d=length(q);
        float star=exp(-abs(q.x)*22.)*exp(-abs(q.y)*3.2)+exp(-abs(q.y)*22.)*exp(-abs(q.x)*3.2);
        float a=exp(-d*d*80.)*5.+exp(-d*7.)*.3+star*.35; a*=smoothstep(1.,.55,d); gl_FragColor=vec4(vec3(.72,.86,1.)*a,1.); }`,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    this.scene.add(p);
    return p;
  }

  /** Paint in the air between the bell and the car. */
  private makeMist() {
    const g = new THREE.ConeGeometry(0.34, 0.34, 28, 1, true).translate(0, -0.17, 0).rotateZ(Math.PI / 2).translate(0.5, 0, 0);
    g.setAttribute("tint", new THREE.InstancedBufferAttribute(new Float32Array(MACHINES * 4), 4));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uKeep: this.keep },
      vertexShader: `attribute vec4 tint; varying vec4 c; varying float u; varying float e; uniform vec2 uKeep;
        void main(){ u=clamp((position.x-.5)/.34,0.,1.); vec4 w=instanceMatrix*vec4(position,1.); c=tint; c.a*=step(uKeep.x,w.y)*step(w.y,uKeep.y);
          vec3 n=normalize(mat3(instanceMatrix)*normal); e=abs(dot(n,normalize(cameraPosition-w.xyz))); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec4 c; varying float u; varying float e; void main(){ gl_FragColor=vec4(c.rgb,c.a*(1.-u)*.5*e*smoothstep(0.,.06,u)); }`,
    });
    const mesh = new THREE.InstancedMesh(g, m, MACHINES);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.scene.add(mesh);
    return mesh;
  }

  /** Heat on the floor around a machine that is wearing. */
  private makePools() {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute("k", new THREE.InstancedBufferAttribute(new Float32Array(MACHINES), 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uKeep: this.keep },
      vertexShader: `attribute float k; varying vec2 v; varying float vk; uniform vec2 uKeep; void main(){ v=uv*2.-1.; vec4 w=instanceMatrix*vec4(position,1.); vk=k*step(uKeep.x,instanceMatrix[3].y)*step(instanceMatrix[3].y,uKeep.y); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec2 v; varying float vk; void main(){ float d=dot(v,v); gl_FragColor=vec4(vec3(1.,.2,.03)*vk*(exp(-d*7.)*.22+exp(-d*2.6)*.1)*smoothstep(1.,.5,d),1.); }`,
    });
    const mesh = new THREE.InstancedMesh(g, m, MACHINES);
    PLACES.forEach((p, i) => {
      const r = p.type === "press" ? 10 : 5;
      mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(r, r, 1).setPosition(p.x, p.y - p.side * 0.35, 0.075));
    });
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    return mesh;
  }

  /**
   * What every surface in the hall has in common: rows in the way of the camera
   * dissolve, and whatever stands in the booth or under the arches is lit from above.
   */
  private wash<M extends THREE.MeshStandardMaterial>(m: M, more?: (sh: THREE.WebGLProgramParametersWithUniforms) => void, key = "plain"): M {
    m.customProgramCacheKey = () => key; // or three takes them all for the same program
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uKeep = this.keep;
      sh.uniforms.uLo = this.boxLo;
      sh.uniforms.uHi = this.boxHi;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n#ifdef USE_INSTANCING\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vW; uniform vec2 uKeep; uniform vec3 uLo[2]; uniform vec3 uHi[2];
          float grain(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }`)
        .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
          float keepK=smoothstep(uKeep.x-1.2,uKeep.x+.2,vW.y)*smoothstep(uKeep.y+1.2,uKeep.y-.2,vW.y); if(keepK<.999&&keepK<=grain(gl_FragCoord.xy)) discard;`)
        .replace("#include <opaque_fragment>", `
          { vec3 up=inverseTransformDirection(normal,viewMatrix); vec3 eyeW=normalize(cameraPosition-vW); vec3 bounce=reflect(-eyeW,up);
            for(int i=0;i<2;i++){ vec3 a=smoothstep(uLo[i]-.25,uLo[i]+.25,vW)*smoothstep(uHi[i]+.25,uHi[i]-.25,vW); float in1=a.x*a.y*a.z;
              float strips=i==0?smoothstep(.2,.5,abs(sin((vW.x+bounce.x*2.)*1.9))):smoothstep(.75,.95,abs(sin((vW.x+bounce.x*2.)*.98)));
              float gloss=(1.-roughnessFactor)*smoothstep(.15,.75,bounce.z)*strips;
              outgoingLight+=in1*(diffuseColor.rgb*(i==0?.5:.32)*(.3+.7*max(up.z,0.)+.25*abs(up.y))+vec3(.5,.56,.64)*gloss*(.04+.5*pow(1.-abs(dot(up,eyeW)),3.)+metalnessFactor*.35*diffuseColor.rgb)); } }
          #include <opaque_fragment>`);
      more?.(sh);
    };
    return m;
  }

  /** Paintwork of a machine: soft shading in the corners, the ember of a worn part, a rim of light under the pointer. */
  private paint(m: THREE.MeshStandardMaterial, reachOut: number) {
    return this.wash(m, (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>\nattribute vec4 heatAt; attribute float lookAt; varying vec4 vHeat; varying float vLook;`)
        .replace("#include <project_vertex>", `#include <project_vertex>\nvHeat=heatAt; vLook=lookAt;`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec4 vHeat; varying float vLook;
          vec3 ember(float t){ return mix(mix(vec3(.55,.03,.0),vec3(1.,.17,.02),smoothstep(0.,.5,t)),vec3(1.,.55,.2),smoothstep(.55,1.,t)); }`)
        .replace("#include <color_fragment>", `diffuseColor.rgb*=mix(.22,1.,vColor.r)*mix(1.,.34,clamp(-vLook,0.,1.));`)
        .replace("#include <emissivemap_fragment>", `
          float hd=distance(vW,vHeat.xyz)/${reachOut.toFixed(2)}; float hk=abs(vHeat.w);
          float hot=hk*exp(-hd*hd/(.05+.09*hk));
          float halo=hk*exp(-hd*hd/.6);
          totalEmissiveRadiance+=ember(clamp(hot*1.15,0.,1.))*(hot*hot*7.+hot*1.2)+vec3(1.,.16,.03)*halo*.3*mix(.4,1.,vColor.r);
          totalEmissiveRadiance+=vec3(.5,.62,.8)*max(vLook,0.)*pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.5)*.9;`);
    }, `machine${reachOut}`);
  }

  /** Sheet metal and paint of a car; each one carries its own colour. */
  private coat(m: THREE.MeshStandardMaterial, tinted: boolean) {
    return this.wash(m, (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>\nattribute vec4 tint; attribute float lookAt; varying vec4 vTint; varying float vLook;`)
        .replace("#include <project_vertex>", `#include <project_vertex>\nvTint=tint; vLook=lookAt;`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec4 vTint; varying float vLook;")
        .replace("#include <color_fragment>", tinted ? "diffuseColor.rgb=vTint.rgb*mix(.12,1.,vColor.r);" : "diffuseColor.rgb*=mix(.12,1.,vColor.r);");
    }, tinted ? "tinted" : "bare");
  }

  private async load() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const { scene: g } = await loader.loadAsync(`${import.meta.env.BASE_URL}plant.glb`);
    const moving = ["car", "pan", "glass", "wheels", "skid", "hood", "blank"];
    const own = [...LINKS, "bell", "grip", "nuts", "press", "ram", ...moving];
    const named = new Set([...own, ...own.map((n) => `${n}_far`)]);
    type Piece = { geo: THREE.BufferGeometry; local: THREE.Matrix4; mat: string };
    const found = new Map<string, Piece[]>();
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      // A part of several materials is a group of meshes; the name is on the group.
      const n = named.has(o.name) ? o : o.parent!;
      if (!named.has(n.name)) return;
      o.updateWorldMatrix(true, false);
      const local = o.matrixWorld.clone();
      const list = found.get(n.name) ?? [];
      list.push({ geo: o.geometry as THREE.BufferGeometry, local, mat: (o.material as THREE.Material).name });
      found.set(n.name, list);
    });
    this.build(found, g);

    PLACES.forEach((p, machine) => {
      const hit = new THREE.Mesh(p.type === "press" ? new THREE.BoxGeometry(5, 5, 6.2) : new THREE.BoxGeometry(1.5, 2.6, 2.6), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(p.x, p.y - p.side * 0.6, p.type === "press" ? 3.1 : 1.4);
      hit.userData.machine = machine;
      hit.updateMatrixWorld();
      this.hits.push(hit);
      if (!p.tool) return;
      const root = new THREE.Matrix4().makeTranslation(p.x, p.y, PLINTH).multiply(new THREE.Matrix4().makeRotationZ((-p.side * Math.PI) / 2));
      const inv = root.clone().invert();
      const on: Pose[] = [], off: Pose[] = [];
      const spots = p.tool === "bell" ? SPRAY : p.tool === "grip" ? GLAZE : p.tool === "nuts" ? WHEEL : LINES[p.line]!.id === "under" ? FLOORPAN : WELD;
      const back = p.tool === "gun" ? 0.26 : p.tool === "bell" ? 0 : 0.42;
      const flip = LINES[p.line]!.id === "body" ? -p.fore : heading(p.line);
      const first = p.tool === "bell" ? 0 : machine;
      spots.forEach((_, k) => {
        const [x, y, z, d] = spots[(k + first) % spots.length]!;
        const tip = new THREE.Vector3(p.x + x * flip, rowY(p.line) + y * p.side, z);
        const dir = new THREE.Vector3(d[0] * flip, d[1] * p.side, d[2]).normalize();
        const a = reach(tip.clone().applyMatrix4(inv), dir.clone().transformDirection(inv));
        const b = reach(tip.addScaledVector(dir, -back).applyMatrix4(inv), dir.transformDirection(inv));
        if (a && b) (on.push(a), off.push(b));
      });
      const arm: Arm = { machine, tool: p.tool, root, on, off, phase: p.tool === "bell" ? 0 : (machine * 0.37) % 1, slump: 0, joints: Object.fromEntries(LINKS.map((l) => [l, new THREE.Matrix4()])) as Record<Link, THREE.Matrix4> };
      this.arms.push(arm);
      this.armOf[machine] = arm;
    });
    this.loaded = true;
  }

  private build(found: Map<string, { geo: THREE.BufferGeometry; local: THREE.Matrix4; mat: string }[]>, g: THREE.Object3D) {
    const source = new Map<string, THREE.MeshStandardMaterial>();
    g.traverse((o) => o instanceof THREE.Mesh && source.set((o.material as THREE.Material).name, o.material as THREE.MeshStandardMaterial));
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    const dress = (name: string, use: "machine" | "press" | "bare" | "painted", part: string): THREE.MeshStandardMaterial => {
      const key = `${name}/${use}${part === "pan" ? "/pan" : ""}`;
      const known = mats.get(key);
      if (known) return known;
      const m = source.get(name)!.clone();
      m.vertexColors = true;
      if (name === "shell") Object.assign(m, { roughness: 0.36, metalness: 0 });
      if (name === "glow") Object.assign(m, { color: new THREE.Color(0), emissive: new THREE.Color(2, 2.15, 2.4) });
      if (name === "glass") Object.assign(m, { roughness: 0.06, metalness: 0, envMapIntensity: 1.6 });
      if (use === "bare" || use === "painted") m.side = THREE.DoubleSide;
      if (name === "body" && use === "bare") Object.assign(m, { roughness: 0.27, metalness: 1, envMapIntensity: 1.25 });
      if (name === "body" && part === "pan") Object.assign(m, { roughness: 0.46, metalness: 0.9, envMapIntensity: 0.9 });
      if (name === "body" && use === "painted") Object.assign(m, { roughness: 0.2, metalness: 0.25, envMapIntensity: 1.5 });
      mats.set(key, use === "machine" ? this.paint(m, 1) : use === "press" ? this.paint(m, 1.9) : this.coat(m, name === "body" && use === "painted"));
      return mats.get(key)!;
    };
    const make = (part: string, use: Parameters<typeof dress>[1], room: number, shadow = true) => {
      const near = found.get(part)!, far = found.get(`${part}_far`) ?? near;
      return near.map((p) => {
        const q = far.find((x) => x.mat === p.mat) ?? p;
        // Both cuts of a part come with their own scale, so it goes into the points themselves.
        const f = new Flock(whole(p), whole(q), dress(p.mat, use, part), room, undefined, shadow);
        f.meshes.forEach((m) => this.scene.add(m));
        return f;
      });
    };
    const arms = PLACES.filter((p) => p.tool).length;
    for (const link of LINKS) for (const flock of make(link, "machine", arms)) this.links.push(link === "gun" ? { flock, link, tool: "gun" } : { flock, link });
    for (const tool of ["bell", "grip", "nuts"] as const) for (const flock of make(tool, "machine", 8)) this.links.push({ flock, link: "gun", tool });
    const F = this.flocks;
    F.press = make("press", "press", 4);
    F.ram = make("ram", "press", 4);
    F.pan = make("pan", "bare", 24);
    F.bare = make("car", "bare", 24);
    F.painted = make("car", "painted", 24);
    F.glass = make("glass", "bare", 16, false);
    F.wheels = make("wheels", "bare", 16);
    F.skid = make("skid", "bare", 40);
    F.hood = make("hood", "bare", 40);
    F.blank = make("blank", "bare", 40);
  }

  setLooks(looks: MachineLook[]) {
    this.looks = looks;
  }

  /** The plant's clock, and which lines ran when, so that cars pile up and run out where they really would. */
  setClock(minute: number, running: (line: number, minute: number) => boolean) {
    this.clock = { minute, running };
    this.changed++;
  }

  /** The machine to keep in view when the window is too small for the plant. */
  follow(machine: number) {
    if (machine === this.lead) return;
    const first = this.lead < 0;
    this.lead = machine;
    if (this.view.on === "plant" && this.size.w < 760) this.look(this.view, first);
  }

  /** Turns the camera to the plant, a line, or a machine. */
  look(view: View, atOnce = false) {
    this.view = view;
    this.arrived = false;
    if (atOnce) this.travel = 1;
    else {
      this.travel = 0;
      const { from, eye } = this;
      from.pos.copy(eye.pos), from.at.copy(eye.at), from.keep.copy(eye.keep), from.cover.copy(eye.cover), (from.fov = eye.fov);
    }
  }

  /** Whether the camera is on its way somewhere. */
  get moving() {
    return this.travel < 0.8;
  }

  /** The line drawn from the fine meshes, or -1. */
  private get near() {
    return this.view.on === "plant" ? -1 : this.view.on === "line" ? this.view.id : PLACES[this.view.id]!.line;
  }

  /** Where the camera wants to be. The view keeps its whole width in the picture whatever the shape of the window. */
  private wanted(out: Eye) {
    this.frame(out);
    // On a phone the picture is a strip, so the same view goes through a longer lens.
    if (this.size.w < 760) out.fov *= STRIP;
  }

  private frame(out: Eye) {
    const free = Math.max(0.4, (this.size.w - this.inset.left) / Math.max(1, this.size.h - this.inset.bottom));
    const small = this.size.w < 760;
    if (this.view.on === "plant") {
      // As near as the free part of the picture allows, both ways.
      const { w, h } = this.size;
      const back = clamp(Math.max((1.8 * h) / (w - this.inset.left), (1.04 * h) / Math.max(1, h - this.inset.bottom - 110)), 0.98, 3);
      out.at.set(3.2, -1.5, 1.2);
      out.pos.set(-25, -64, 31).multiplyScalar(back).add(out.at);
      out.fov = 24;
      out.keep.set(-90, 90);
      out.cover.set(30, 36);
      if (small) out.at.set(1, 0, 0), out.pos.set(-34, -78, 62).multiplyScalar(clamp(1.75 / free, 1.1, 2.2)).add(out.at);
      return;
    }
    if (this.view.on === "line") {
      const y = rowY(this.view.id);
      const tall = LINES[this.view.id]!.type === "press";
      const back = clamp(1.86 / free, 0.92, 2.4) * (tall ? 1.18 : 1.06);
      out.at.set(0.9, y, tall ? 2.2 : 1.0);
      out.pos.set(-13.5, -25.5, 10.2).multiplyScalar(back).add(out.at);
      out.fov = 24;
      out.keep.set(y - ROW / 2 + 0.4, 90);
      out.cover.set(20, 10);
      if (small) {
        const lead = this.lead >= 0 && PLACES[this.lead]!.line === this.view.id ? PLACES[this.lead]!.x : -3;
        out.at.set(clamp(lead - 1.2, -8, 8), y, tall ? 2.8 : 1.75);
        out.pos.set(-19, -36, 15).multiplyScalar(clamp(1.15 / free, 0.8, 1.5) * (tall ? 1.5 : 1)).add(out.at);
      }
      return;
    }
    const id = this.view.id, p = PLACES[id]!, y = rowY(p.line);
    const joint = this.hot(id, new THREE.Vector3());
    // Follow the joint loosely: the arm works, the camera should not twitch with it.
    this.focus.lerp(joint, this.arrived ? 0.02 : 1);
    this.arrived = true;
    const back = clamp(1.5 / free, 0.95, 1.7);
    out.cover.set(20, 10);
    if (p.type === "press") {
      out.at.copy(this.focus).lerp(new THREE.Vector3(p.x, y, 3.2), 0.6);
      out.pos.set(p.x - 6.5 * back, y - 12.5 * back, 5.4);
      out.fov = 32;
      out.keep.set(y - ROW / 2 + 0.4, 90);
      return;
    }
    out.at.copy(this.focus).lerp(new THREE.Vector3(p.x, p.y, 1.5), 0.45);
    out.pos.set(p.x - 3.1 * back, p.y + p.side * 5.4 * back, 2.7);
    out.fov = 30;
    if (p.side < 0) out.keep.set(y - ROW / 2 + 0.4, 90);
    else out.keep.set(-90, y + ROW / 2 - 0.4);
  }

  private fly(dt: number) {
    const { to, from, eye } = this;
    this.wanted(to);
    this.travel = dt === 0 ? 1 : Math.min(1, this.travel + dt / 1.7);
    const k = ease(this.travel);
    eye.pos.lerpVectors(from.pos, to.pos, k);
    // Over the line rather than through it.
    if (this.travel < 1) eye.pos.z += Math.sin(Math.PI * k) * Math.min(3, Math.abs(from.pos.y - to.pos.y) * 0.1);
    eye.at.lerpVectors(from.at, to.at, k);
    eye.fov = THREE.MathUtils.lerp(from.fov, to.fov, k);
    eye.keep.lerpVectors(from.keep, to.keep, k);
    eye.cover.lerpVectors(from.cover, to.cover, k);
    this.keep.value.copy(eye.keep);
    this.camera.position.copy(eye.pos);
    const far = eye.pos.distanceTo(eye.at);
    this.camera.position.x += this.drift.x * (far / 30);
    this.camera.position.z += this.drift.y * (far / 30);
    this.camera.fov = eye.fov;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = far - 1;
    fog.far = far + 36 + Math.max(0, far - 45);
    this.camera.lookAt(eye.at);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    // The lamp's shadow goes with the eye: fine for one line, coarse for the whole hall.
    const c = this.key.shadow.camera, y = this.view.on === "plant" && this.travel === 1 ? 0 : eye.at.y;
    this.key.target.position.set(0, y, 0);
    this.key.position.set(-6, y - 3.5, 14).setLength(14).add(new THREE.Vector3(0, y * 0.0, 0));
    this.key.position.set(-6 * 2, y - 7, 28);
    Object.assign(c, { left: -eye.cover.x, right: eye.cover.x, top: eye.cover.y, bottom: -eye.cover.y, near: 2, far: 60 });
    c.updateProjectionMatrix();
  }

  /** A slight turn of the head after the pointer, -1 to 1 each way. */
  lean(x: number, y: number) {
    this.leaning.set(x, y);
  }

  /** Room the page's own words take, in CSS pixels, so the picture is centred in what is left. */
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

  /** What is under the pointer: a line while the whole plant is in view, a machine once inside a line. */
  pick(x: number, y: number): View | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2), this.camera);
    if (this.view.on === "plant") {
      const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -1), new THREE.Vector3());
      const line = p ? Math.round(2 - p.y / ROW) : -1;
      return p && LINES[line] && Math.abs(p.x) < END + 4 ? { on: "line", id: line } : null;
    }
    const hit = ray.intersectObjects(this.hits, false).find((h) => PLACES[h.object.userData.machine as number]!.line === this.near);
    return hit ? { on: "machine", id: hit.object.userData.machine as number } : null;
  }

  private onPage(v: THREE.Vector3) {
    v.project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h, z: v.z };
  }

  /** Where the machines are on the page, as points to keep words away from. */
  crowd(): { machine: number; x: number; y: number }[] {
    const v = new THREE.Vector3();
    return PLACES.flatMap((p, machine) => {
      if (p.y < this.keep.value.x || p.y > this.keep.value.y) return [];
      const arm = this.armOf[machine];
      const points = arm ? LINKS.map((l) => v.setFromMatrixPosition(arm.joints[l]).clone()) : [1, 3, 5].flatMap((z) => [-2, 0, 2].map((x) => new THREE.Vector3(p.x + x, p.y - 2, z)));
      return points.map((q) => ({ machine, ...this.onPage(q) })).filter((q) => q.z < 1);
    });
  }

  /** The worn part of a machine, in the hall. */
  private hot(i: number, out: THREE.Vector3) {
    const p = PLACES[i]!, arm = this.armOf[i], look = this.looks[i]!;
    if (arm) return out.setFromMatrixPosition(arm.joints[AXIS_LINK[look.axis - 1]!]);
    const [x, y, z] = PRESS_PART[look.kind];
    return out.set(p.x + x, p.y + y, z);
  }

  /** Where a machine's worn part is on the page, in CSS pixels. */
  locate(i: number, lift = 0) {
    if (!this.loaded) return null;
    const v = this.hot(i, new THREE.Vector3());
    v.z += lift;
    return this.onPage(v);
  }

  /** Where a line's name goes: at the end its cars come in. */
  locateLine(k: number) {
    return this.onPage(new THREE.Vector3(-END - 1.4, rowY(k), 0.2));
  }

  private pose(arm: Arm, t: number, still: boolean, out: Pose): number {
    const n = arm.on.length;
    const local = t % TAKT;
    let work = 0;
    let q: Pose;
    if (local < MOVE || n === 0) {
      // Out of the way while the bodies move on.
      const back = ease(clamp(local / 1.6));
      const fwd = ease(clamp((local - (MOVE - 1.6)) / 1.6));
      q = HOME.map((h, k) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(arm.off[0]?.[k] ?? h, h, back), arm.off[0]?.[k] ?? h, fwd)) as Pose;
    } else if (arm.tool === "bell") {
      // There and back along the car, never quite stopping.
      const at = (((local - MOVE) / (TAKT - MOVE)) * 4) % 2;
      const along = (at < 1 ? at : 2 - at) * (n - 1);
      const k = Math.min(n - 2, Math.floor(along));
      const u = along - k, s = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
      q = arm.on[k]!.map((v, j) => THREE.MathUtils.lerp(v, arm.on[k + 1]![j]!, s)) as Pose;
      const edge = Math.min(local - MOVE, TAKT - local);
      work = clamp(edge / 0.8);
      if (edge < 1.6 && local > TAKT / 2) q = q.map((v, j) => THREE.MathUtils.lerp(arm.off[0]![j]!, v, ease(edge / 1.6))) as Pose;
    } else {
      const span = TAKT - MOVE;
      const beats = arm.tool === "gun" ? n * 3 : n * 2;
      const beat = span / beats;
      const at = (local - MOVE) / beat;
      const k = Math.floor(at) % n;
      const u = at % 1;
      const a = arm.on[k]!, b = arm.off[k]!, c = arm.off[(k + 1) % n]!;
      const go = ease(clamp(u / 0.16));
      const leave = ease(clamp((u - 0.6) / 0.12));
      const cross = ease(clamp((u - 0.72) / 0.28));
      q = b.map((v, j) => {
        const pressed = THREE.MathUtils.lerp(v, a[j]!, go);
        const freed = THREE.MathUtils.lerp(pressed, v, leave);
        return THREE.MathUtils.lerp(freed, c[j]!, cross);
      }) as Pose;
      if (arm.tool === "gun" && u > 0.2 && u < 0.56) work = Math.sin(((u - 0.2) / 0.36) * Math.PI);
    }
    arm.slump += ((still ? 1 : 0) - arm.slump) * 0.08;
    for (let j = 0; j < 6; j++) out[j] = THREE.MathUtils.lerp(q[j]!, HOME[j]!, arm.slump);
    return work * (1 - arm.slump);
  }

  /** Draws the plant as it is `t` seconds into the clock on the wall. */
  render(t: number, dt = 0.016) {
    if (this.loaded) {
      if (dt === 0) for (const a of this.arms) a.slump = this.looks[a.machine]!.stopped ? 1 : a.slump;
      this.place(t, dt);
    }
    this.drift.lerp(new THREE.Vector2(this.leaning.x * 0.7, this.leaning.y * -0.3), dt === 0 ? 1 : 1 - Math.exp(-dt * 2));
    this.fly(dt);
    this.grade.uniforms.uTime!.value = t % 10;
    this.composer.render();
  }

  private place(t: number, dt: number) {
    const m = new THREE.Matrix4(), v = new THREE.Vector3();
    const minute = Math.floor(this.clock.minute), near = this.near;
    if (this.train.minute !== minute || this.train.key !== this.changed) this.train = { minute, key: this.changed, cars: cars(minute, this.clock.running) };
    const runs = LINES.map((_, l) => this.clock.running(l, minute));
    const busy = new Set(this.train.cars.map((c) => c.slot));
    const slotOf = (line: number, station: number) => CHAIN.findIndex((s) => s.line === line && s.station === station);
    const local = t % TAKT;
    const settle = dt === 0 ? 1 : 1 - Math.exp(-dt * 4);
    const glance = dt === 0 ? 1 : 1 - Math.exp(-dt * 10);
    const pools = this.pools.geometry.attributes.k as THREE.InstancedBufferAttribute;
    const every = [...this.links.map((l) => l.flock), ...Object.values(this.flocks).flatMap((f) => f ?? [])];
    // Rows that have dissolved must not leave their shadows behind.
    for (const f of every) f.begin(), f.far.castShadow = f.shadow && near < 0;

    // ── machines ──
    const heat = PLACES.map((p, i) => {
      const look = this.looks[i]!;
      this.shown[i]! += (look.heat - this.shown[i]!) * settle;
      const over = this.hover && (this.hover.on === "machine" ? this.hover.id === i : this.hover.on === "line" && this.hover.id === p.line);
      this.lit[i]! += ((over ? 1 : look.stopped ? -1 : 0) - this.lit[i]!) * glance;
      pools.setX(i, this.shown[i]!);
      return this.shown[i]!;
    });
    const q: Pose = [0, 0, 0, 0, 0, 0];
    const mist = this.mist.geometry.attributes.tint as THREE.InstancedBufferAttribute;
    let sprays = 0;
    for (const arm of this.arms) {
      const i = arm.machine, p = PLACES[i]!, look = this.looks[i]!;
      const slot = slotOf(p.line, p.station);
      const work = this.pose(arm, t + arm.phase * 2.2, look.stopped || !runs[p.line] || !busy.has(slot), q);
      forward(arm.root, q, arm.joints);
      this.hot(i, v);
      const x = { heatAt: [v.x, v.y, v.z, heat[i]!], lookAt: this.lit[i]! };
      for (const l of this.links) if (!l.tool || l.tool === arm.tool) l.flock.add(arm.joints[l.link], p.line === near, x);
      v.set(0.8, 0, 0).applyMatrix4(arm.joints.gun);
      v.toArray(this.sparkPos, i * 3);
      const flick = 0.55 + 0.45 * Math.sin(t * 61 + i * 7) * Math.sin(t * 37 + i);
      this.sparkSize[i] = arm.tool === "gun" && work > 0.05 ? work * flick : 0;
      if (arm.tool === "bell" && work > 0.02) {
        const car = this.train.cars.find((c) => c.slot === slot);
        const c = p.station === 1 || !car ? PRIMER : paintOf(car.id);
        this.mist.setMatrixAt(sprays, arm.joints.gun);
        mist.setXYZW(sprays++, c.r * 0.7 + 0.2, c.g * 0.7 + 0.2, c.b * 0.7 + 0.22, work);
      }
    }
    this.mist.count = sprays;
    this.mist.visible = sprays > 0;
    this.mist.instanceMatrix.needsUpdate = mist.needsUpdate = pools.needsUpdate = true;

    // ── presses, and the sheets that go through them ──
    const F = this.flocks;
    const stroke = 6;
    PLACES.forEach((p, i) => {
      if (p.type !== "press") return;
      this.hot(i, v);
      const x = { heatAt: [v.x, v.y, v.z, heat[i]!], lookAt: this.lit[i]! };
      const u = ((t + p.station * 0.35) % stroke) / stroke;
      const down = this.looks[i]!.stopped || !runs[0] ? 0.15 : ease(clamp((u - 0.42) / 0.16)) - ease(clamp((u - 0.68) / 0.2));
      for (const f of F.press!) f.add(m.makeTranslation(p.x, p.y, 0), near === 0, x);
      for (const f of F.ram!) f.add(m.makeTranslation(p.x, p.y, 0.55 - down * 0.96), near === 0, x);
    });
    const feed = runs[0] ? ease(clamp((t % stroke) / stroke / 0.34)) : 1;
    for (let k = -1; k < 5; k++) {
      const x = stationX(0, k - 1 + feed);
      const z = 1.34 + 0.16 * Math.sin(Math.PI * feed);
      m.makeTranslation(x, rowY(0), z);
      if (k < 1) for (const f of F.blank!) f.add(m, near === 0);
      else for (const f of F.hood!) f.add(m.multiply(LAY), near === 0);
    }
    // Finished panels, stacked for the next line.
    for (let s = 0; s < 3; s++)
      for (let k = 0; k < 7; k++) for (const f of F.hood!) f.add(m.makeTranslation(END + 1.2, rowY(0) - 0.4 - s * 2.1, 0.5 + k * 0.13).multiply(LAY), near === 0);

    // ── cars ──
    const slide = ease(clamp(local / MOVE));
    const tint = new THREE.Color();
    for (const c of this.train.cars) {
      const to = CHAIN[c.slot]!, from = CHAIN[c.from]!;
      const line = to.line;
      const x = THREE.MathUtils.lerp(from.x, to.x, slide), y = THREE.MathUtils.lerp(from.y, to.y, slide);
      m.makeTranslation(x, y, RIDE);
      const close = line === near || from.line === near;
      const id = LINES[line]!.id;
      for (const f of F.skid!) f.add(m, close);
      const first = slotOf(line, 0) - 1;
      const past = c.slot - first; // 1 at the first station, 5 and more once through
      if (id === "under") for (const f of F.pan!) f.add(m, close);
      else if (id === "body" && past === 0) for (const f of F.pan!) f.add(m, close);
      else if (id === "body" || (id === "paint" && past < 2)) for (const f of F.bare!) f.add(m, close);
      else {
        const done = id === "final" || past > 3 ? 1 : past === 3 ? clamp((local - MOVE) / (TAKT - MOVE - 4)) : 0;
        tint.copy(PRIMER).lerp(paintOf(c.id), done);
        for (const f of F.painted!) f.add(m, close, { tint: [tint.r, tint.g, tint.b, 1] });
        if (id === "final" && (past > 2 || (past === 2 && local > TAKT / 2))) for (const f of F.glass!) f.add(m, close);
        if (id === "final" && (past > 3 || (past === 3 && local > TAKT / 3))) for (const f of F.wheels!) f.add(m, close);
      }
    }
    for (const f of every) f.end();
    this.sparks.geometry.attributes.position!.needsUpdate = true;
    this.sparks.geometry.attributes.size!.needsUpdate = true;
    (this.sparks.material as THREE.ShaderMaterial).uniforms.uScale!.value = this.size.h * this.size.dpr * 2.6 * (this.size.w < 760 ? 1.6 : 1);
  }

  dispose() {
    this.composer.dispose();
    this.renderer.dispose();
  }
}

/** The compressor stores positions as whole numbers with a scale beside them. Here they become metres again. */
function whole({ geo, local }: { geo: THREE.BufferGeometry; local: THREE.Matrix4 }) {
  const g = geo.clone(), p = g.attributes.position!;
  const out = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) out.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i));
  g.setAttribute("position", out.applyMatrix4(local));
  return g;
}

/** Puts the bonnet flat on the feed bar, centred on its own middle. */
const LAY = new THREE.Matrix4().makeTranslation(-1.5, 0, -0.75);
