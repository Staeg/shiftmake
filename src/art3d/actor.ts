/** One character on the field: its body, what it wears, its skeleton, and where things attach to it. */
import * as THREE from 'three';
import { dress, tailor, undress } from './fit.ts';
import { skin, type Skin } from './material.ts';
import type { Library, Model, ModelInfo } from './model.ts';
import { Rig, type Pose } from './rig.ts';
import { inTurn } from './turns.ts';

/** A finished character: one or two layers sharing a skeleton. */
export interface Figure {
  info: ModelInfo;
  /** The outfit as it was made, for a human. */
  gear?: Model;
  layers: { geometry: THREE.BufferGeometry; model: Model }[];
}

const wardrobes = new WeakMap<Library, Map<string, Promise<Figure>>>();

/** Loads and dresses a character, given as "race/class" or the name of a creature. Each is only made once per library. */
export function figure(library: Library, name: string, close = false): Promise<Figure> {
  let made = wardrobes.get(library);
  if (!made) wardrobes.set(library, (made = new Map()));
  const key = close ? `${name}+` : name;
  let f = made.get(key);
  if (!f) {
    const [race, cls] = name.split('/');
    f = cls === undefined
      ? library.load(name, close).then((model) => ({ info: model.info, layers: [{ geometry: model.geometry, model }] }))
      : Promise.all([library.load(`body_${race}`, close), library.load(`gear_${cls}`, close)]).then(async ([body, gear]) => ({
        // The outfit says how its wearer moves; the body says how big everything is.
        info: { ...gear.info, ...body.info, weapon: gear.info.weapon, tall: (body.info.height ?? 2) * ((gear.info.crest as number) ?? 1), gear: body.info.gear },
        gear,
        layers: [{ geometry: await inTurn(() => undress(body, (gear.info.hides as string[]) ?? [])), model: body }, { geometry: await inTurn(() => dress(gear, body)), model: gear }],
      }));
    f.catch(() => made!.delete(key));
    made.set(key, f);
  }
  return f;
}

export class Actor {
  readonly rig: Rig;
  /** Holds every layer. Move and turn this. */
  readonly mesh = new THREE.Group();
  readonly materials: Skin[];
  readonly info: ModelInfo;
  /** How far an archer's string is pulled back, 0 to 1. */
  drawn = 0;
  private skeleton: THREE.Skeleton;
  private fitted?: THREE.Matrix4[];

  private figure: Figure;

  constructor(figure: Figure) {
    this.figure = figure;
    this.info = figure.info;
    this.rig = new Rig(figure.info);
    this.skeleton = new THREE.Skeleton(this.rig.names.map(() => new THREE.Bone()), this.rig.names.map(() => new THREE.Matrix4()));
    // The solver writes bone matrices itself, so three.js must not.
    this.skeleton.update = () => {};
    this.skeleton.computeBoneTexture();
    this.materials = figure.layers.map(({ geometry, model }, i) => {
      const material = skin(model);
      // All layers share one set of dials.
      if (i) Object.assign(material.fx, this.first!.fx);
      else this.first = material;
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(this.skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.mesh.add(mesh);
      return material;
    });
  }

  private first?: Skin;

  get look(): Skin['fx'] {
    return this.first!.fx;
  }

  pose(pose: Pose, drag?: THREE.Vector3, wind?: number): void {
    this.rig.solve(pose, drag, wind);
    this.rig.write(this.skeleton.boneMatrices as Float32Array);
    this.skeleton.boneTexture!.needsUpdate = true;
  }

  /** Where a point fixed to a bone is in the world, after the latest pose. */
  where(bone: string, point: [number, number, number], out = new THREE.Vector3()): THREE.Vector3 {
    return this.rig.place(bone, point, out).applyMatrix4(this.mesh.matrixWorld);
  }

  /** How far it reaches from where it stands in its latest pose, weapon included. Too slow for every frame. */
  reach(): THREE.Box3 {
    const box = new THREE.Box3();
    const { boneMatrices } = this.skeleton;
    const [bone, v, sum, one] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const { geometry } of this.figure.layers) {
      const { position, skinIndex, skinWeight } = geometry.attributes as Record<string, THREE.BufferAttribute>;
      for (let i = 0; i < position!.count; i += 2) {
        v.fromBufferAttribute(position!, i);
        sum.set(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const weight = skinWeight!.getComponent(i, k);
          if (weight) sum.addScaledVector(one.copy(v).applyMatrix4(bone.fromArray(boneMatrices as Float32Array, skinIndex!.getComponent(i, k) * 16)), weight);
        }
        box.expandByPoint(sum);
      }
    }
    return box;
  }

  /** Like `where`, for a point on an outfit as it was sculpted, before it was refitted to this body. */
  wear(bone: string, point: [number, number, number]): THREE.Vector3 {
    const { gear } = this.figure;
    if (gear) {
      this.fitted ??= tailor(gear.info, this.info);
      const v = new THREE.Vector3(...point).applyMatrix4(this.fitted[gear.info.bones!.findIndex((b) => b[0] === bone)]!);
      return this.where(bone, v.toArray());
    }
    return this.where(bone, point);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.skeleton.dispose();
    this.materials.forEach((m) => m.dispose());
  }
}
