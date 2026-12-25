import * as THREE from "three";

/** Layers: what the eye sees close by, and what only the floor's mirror sees in its place. */
export const NEAR = 1;
export const MIRROR = 2;

const extras = ["heatAt", "lookAt", "tint"] as const;
export type Extra = { heatAt?: ArrayLike<number>; lookAt?: number; tint?: ArrayLike<number> };

/**
 * Many copies of one part. Those in the line being looked at are drawn from the
 * fine mesh; the rest, and everything in the floor, from the light one.
 */
export class Flock {
  readonly meshes: THREE.InstancedMesh[];
  private counts = [0, 0, 0];
  private m = new THREE.Matrix4();

  constructor(near: THREE.BufferGeometry, far: THREE.BufferGeometry, material: THREE.Material, room: number, private local = new THREE.Matrix4(), readonly shadow = true) {
    this.meshes = [near, far, far].map((g, i) => {
      const geo = g.clone();
      geo.setAttribute("heatAt", new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4));
      geo.setAttribute("lookAt", new THREE.InstancedBufferAttribute(new Float32Array(room), 1));
      geo.setAttribute("tint", new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4));
      const mesh = new THREE.InstancedMesh(geo, material, room);
      mesh.frustumCulled = false;
      mesh.castShadow = shadow && i < 2;
      mesh.receiveShadow = true;
      if (i !== 1) mesh.layers.set(i === 0 ? NEAR : MIRROR);
      return mesh;
    });
  }

  /** The light copies of whatever stands outside the line being looked at. */
  get far() {
    return this.meshes[1]!;
  }

  begin() {
    this.counts.fill(0);
  }

  add(at: THREE.Matrix4, near: boolean, x: Extra = {}) {
    this.m.multiplyMatrices(at, this.local);
    for (const k of near ? [0, 2] : [1]) {
      const mesh = this.meshes[k]!;
      const i = this.counts[k]!++;
      mesh.setMatrixAt(i, this.m);
      const a = mesh.geometry.attributes;
      if (x.heatAt) (a.heatAt!.array as Float32Array).set(x.heatAt, i * 4);
      (a.lookAt!.array as Float32Array)[i] = x.lookAt ?? 0;
      if (x.tint) (a.tint!.array as Float32Array).set(x.tint, i * 4);
    }
  }

  end() {
    this.meshes.forEach((mesh, k) => {
      mesh.count = this.counts[k]!;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      for (const n of extras) (mesh.geometry.attributes[n] as THREE.InstancedBufferAttribute).needsUpdate = true;
    });
  }
}
