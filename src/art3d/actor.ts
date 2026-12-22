/** One character on the field: its mesh, its skeleton, and where things attach to it. */
import * as THREE from 'three';
import { skin, type Skin } from './material.ts';
import type { Model } from './model.ts';
import { Rig, type Pose } from './rig.ts';

export class Actor {
  readonly rig: Rig;
  readonly mesh: THREE.SkinnedMesh;
  readonly material: Skin;
  readonly model: Model;

  constructor(model: Model) {
    this.model = model;
    this.rig = new Rig(model.info);
    this.material = skin(model);
    const mesh = (this.mesh = new THREE.SkinnedMesh(model.geometry, this.material));
    const skeleton = new THREE.Skeleton(this.rig.names.map(() => new THREE.Bone()), this.rig.names.map(() => new THREE.Matrix4()));
    // The solver writes bone matrices itself, so three.js must not.
    skeleton.update = () => {};
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(skeleton, new THREE.Matrix4());
    skeleton.computeBoneTexture();
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
  }

  pose(pose: Pose, drag?: THREE.Vector3, wind?: number): void {
    this.rig.solve(pose, drag, wind);
    const { skeleton } = this.mesh;
    this.rig.write(skeleton.boneMatrices as Float32Array);
    skeleton.boneTexture!.needsUpdate = true;
  }

  /** Where a point fixed to a bone is in the world, after the latest pose. */
  where(bone: string, point: [number, number, number], out = new THREE.Vector3()): THREE.Vector3 {
    return this.rig.place(bone, point, out).applyMatrix4(this.mesh.matrixWorld);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.skeleton.dispose();
    this.material.dispose();
  }
}
