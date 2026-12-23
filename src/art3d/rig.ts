/**
 * Turns a pose into bone matrices.
 *
 * Characters face +z with +x on their left. Movement is led by the weapon and
 * the feet: a pose says where those are, and the limbs are solved to reach them.
 * That keeps blows landing and feet planted on every body shape.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { ModelInfo } from './model.ts';

export type V3 = [number, number, number];

export interface Pose {
  /** Offset of the hips from standing, and [pitch, yaw, roll]. Positive pitch leans forward, positive yaw turns left. */
  hips: V3;
  hipR: V3;
  torso: V3;
  head: V3;
  jaw: number;
  /** Weapon grip relative to the chest, its orientation (y along the weapon), and the left hand's place on it. */
  w: V3;
  wq: Quaternion;
  /** 1 when the left hand holds the weapon `lg` metres up from the grip, 0 when it holds the offhand item. */
  two: number;
  lg: number;
  o: V3;
  oq: Quaternion;
  /** Feet: [side, forward, lift, pitch, yaw], from the middle of the stance. */
  fl: number[];
  fr: number[];
  /** Spell or anger glow. */
  charge: number;
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** Orientation with y along `dir` and x kept near `edge`. */
export function aim(dir: V3, edge: V3 = [1, 0, 0]): Quaternion {
  const y = new Vector3(...dir).normalize();
  const x = new Vector3(...edge);
  x.addScaledVector(y, -x.dot(y));
  if (x.lengthSq() < 1e-5) x.set(y.y, -y.x, 0.01);
  x.normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)));
}

const euler = (out: Quaternion, [pitch, yaw, roll]: V3, share = 1): Quaternion => {
  const q = tmpQ;
  out.setFromAxisAngle(Y, yaw * share);
  out.multiply(q.setFromAxisAngle(X, pitch * share));
  return out.multiply(q.setFromAxisAngle(Z, roll * share));
};
const tmpQ = new Quaternion();

/** Rotation taking the frame (y, z near hint) at rest to the same frame in the pose. */
function turn(out: Quaternion, restY: Vector3, restZ: Vector3, y: Vector3, z: Vector3): Quaternion {
  basis(m1, restY, restZ);
  basis(m2, y, z);
  m2.multiply(m1.transpose());
  return out.setFromRotationMatrix(m2);
}
const m1 = new Matrix4();
const m2 = new Matrix4();
const bx = new Vector3();
const by = new Vector3();
const bz = new Vector3();
function basis(m: Matrix4, y: Vector3, z: Vector3): void {
  by.copy(y).normalize();
  bz.copy(z).addScaledVector(by, -z.dot(by));
  if (bz.lengthSq() < 1e-8) bz.set(by.y, by.z, by.x).addScaledVector(by, -(by.y * by.x + by.z * by.y + by.x * by.z));
  bz.normalize();
  bx.crossVectors(by, bz);
  m.makeBasis(bx, by, bz);
}

export class Rig {
  readonly names: string[];
  readonly index: Record<string, number> = {};
  readonly parent: number[];
  readonly rest: Vector3[];
  readonly points: Record<string, Vector3> = {};
  /** World matrices of the last solved pose, in character space. */
  readonly pos: Vector3[];
  readonly rot: Quaternion[];
  /** Arm length relative to a human's: gear distances in poses scale by this. */
  readonly reach: number;
  readonly tall: number;
  private arm: [number, number, number];
  private leg: [number, number];
  /** Walks on all fours. */
  private beast: boolean;

  constructor(info: ModelInfo) {
    const bones = info.bones!;
    this.names = bones.map((b) => b[0]);
    this.parent = bones.map((b) => b[1]);
    this.rest = bones.map((b) => new Vector3(b[2], b[3], b[4]));
    this.names.forEach((n, i) => (this.index[n] = i));
    for (const [k, v] of Object.entries(info.points!)) this.points[k] = new Vector3(...v);
    this.pos = this.rest.map((v) => v.clone());
    this.rot = this.rest.map(() => new Quaternion());
    const r = (n: string) => this.rest[this.index[n]!]!;
    this.arm = [r('arm.L').distanceTo(r('fore.L')), r('fore.L').distanceTo(r('hand.L')), r('hand.L').distanceTo(this.points.grip!)];
    this.leg = [r('leg.L').distanceTo(r('shin.L')), r('shin.L').distanceTo(r('foot.L'))];
    this.reach = (this.arm[0] + this.arm[1]) / 0.553;
    this.beast = !!info.beast;
    this.tall = r('hips').y / (this.beast ? 0.72 : 0.98);
  }

  private fk(name: string, local?: Quaternion): void {
    const i = this.index[name]!;
    const p = this.parent[i]!;
    this.rot[i]!.copy(this.rot[p]!);
    if (local) this.rot[i]!.multiply(local);
    this.pos[i]!.copy(this.rest[i]!).sub(this.rest[p]!).applyQuaternion(this.rot[p]!).add(this.pos[p]!);
  }

  /**
   * `drag` is how far cloth trails, in character space: roughly minus velocity.
   * `wind` is a slow sideways flutter in [-1, 1].
   */
  solve(pose: Pose, drag: Vector3 = ZERO, wind = 0): void {
    const { index, pos, rot, rest } = this;
    const s = this.reach;
    const at = (n: string) => index[n]!;
    const hips = at('hips');
    pos[hips]!.set(pose.hips[0] * this.tall, pose.hips[1] * this.tall, pose.hips[2] * this.tall).add(rest[hips]!);
    euler(rot[hips]!, pose.hipR);
    this.fk('spine', euler(qa, pose.torso, 0.45));
    this.fk('chest', euler(qa, pose.torso, 0.55));
    this.fk('neck', euler(qa, pose.head, 0.4));
    this.fk('head', euler(qa, pose.head, 0.6));
    this.fk('jaw', qa.setFromAxisAngle(X, pose.jaw));

    const chest = at('chest');
    const weapon = at('weapon');
    const off = at('off');
    if (this.beast) {
      this.paw('L', pose.o);
      this.paw('R', pose.w);
      pos[weapon]!.copy(this.points.muzzle!).sub(rest[at('head')]!).applyQuaternion(rot[at('head')]!).add(pos[at('head')]!);
      rot[weapon]!.copy(rot[at('head')]!).multiply(FORWARD);
      pos[off]!.copy(pos[weapon]!);
      rot[off]!.copy(rot[weapon]!);
    } else {
    pos[weapon]!.set(pose.w[0], pose.w[1], pose.w[2]).multiplyScalar(s).applyQuaternion(rot[chest]!).add(pos[chest]!);
    rot[weapon]!.copy(rot[chest]!).multiply(pose.wq);
    pos[off]!.set(pose.o[0], pose.o[1], pose.o[2]).multiplyScalar(s).applyQuaternion(rot[chest]!).add(pos[chest]!);
    rot[off]!.copy(rot[chest]!).multiply(pose.oq);

    this.reachFor('R', pos[weapon]!, rot[weapon]!, true);
    if (pose.two > 0.001) {
      va.set(0, pose.lg * s, 0).applyQuaternion(rot[weapon]!).add(pos[weapon]!);
      vb.copy(pos[off]!).lerp(va, pose.two);
      qb.copy(rot[off]!).slerp(rot[weapon]!, pose.two);
      this.reachFor('L', vb, qb, false);
    } else {
      this.reachFor('L', pos[off]!, rot[off]!, true);
    }
    }
    this.stand('L', pose.fl);
    this.stand('R', pose.fr);

    // Cape: hangs, trails, and never swings through the back.
    const down = vc.set(drag.x * 0.9 + wind * 0.10, -1, drag.z * 0.9 + wind * 0.05);
    let first = true;
    for (const [bone, next, loose] of CAPE) {
      this.fk(bone);
      const i = at(bone);
      const tail = index[next] !== undefined ? rest[index[next]!]! : this.points[next]!;
      const along = va.copy(tail).sub(rest[i]!).normalize();
      const body = vb.copy(along).applyQuaternion(rot[chest]!);
      const want = vd.copy(body).lerp(ve.copy(down).normalize(), loose).normalize();
      // Keep it behind the body: remove any part pointing forward of the hanging line.
      const back = vf.set(0, 0, -1).applyQuaternion(rot[hips]!);
      const inward = want.dot(back) - 0.06;
      if (inward < 0) want.addScaledVector(back, -inward).normalize();
      rot[i]!.setFromUnitVectors(along, want);
      if (!first) rot[i]!.slerp(rot[this.parent[i]!]!, 0.25);
      first = false;
    }
    // Cloth in front and behind is pushed by whichever thigh is further out.
    const swing = (side: 'L' | 'R') => {
      va.copy(pos[at(`shin.${side}`)]!).sub(pos[at(`leg.${side}`)]!).applyQuaternion(qa.copy(rot[hips]!).invert());
      return Math.atan2(va.z, -va.y);
    };
    const [l, r] = [swing('L'), swing('R')];
    const ahead = Math.max(0, l, r);
    const behind = Math.min(0, l, r);
    const fly = clampAbs(drag.z * 0.5, 0.9);
    this.fk('front1', qa.setFromAxisAngle(X, -Math.max(ahead * 0.8, fly * 0.4)));
    // Over the knees of someone seated, cloth falls straight down.
    this.fk('front2', qa.setFromAxisAngle(X, ahead * 0.55 + Math.max(0, ahead - 0.9) * 1.1 - fly * 0.5 + wind * 0.07));
    this.fk('back1', qa.setFromAxisAngle(X, -Math.min(behind * 0.8, fly * 0.5)));
    this.fk('back2', qa.setFromAxisAngle(X, behind * 0.3 - Math.min(0, fly) * 0.8 + wind * 0.09));
    if (this.beast) {
      // The same two bones carry the tail.
      const wag = wind * 0.35;
      this.fk('back1', euler(qa, [clampAbs(-drag.z * 0.8, 0.9), wag, 0]));
      this.fk('back2', euler(qa, [clampAbs(-drag.z * 0.5, 0.6), wag * 1.2, 0]));
    }
    const beat = Math.sin(wind * 2.6) * 0.16 + clampAbs(drag.z, 0.8) * 0.5;
    if (index['wing.L'] !== undefined) this.fk('wing.L', euler(qa, [0, beat, 0]));
    if (index['wing.R'] !== undefined) this.fk('wing.R', euler(qa, [0, -beat, 0]));
    this.fk('trinket', euler(qa, [-clampAbs(drag.z, 0.8) + wind * 0.05, 0, clampAbs(drag.x, 0.8)]));
  }

  /** Two-bone arm. The hand rolls round the grip to whatever the forearm finds natural. */
  private reachFor(side: 'L' | 'R', grip: Vector3, item: Quaternion, carry: boolean): void {
    const { index, pos, rot, rest } = this;
    const flip = side === 'L' ? 1 : -1;
    const chest = index.chest!;
    const [clav, upper, fore, hand] = [`clav.${side}`, `arm.${side}`, `fore.${side}`, `hand.${side}`].map((n) => index[n]!) as [number, number, number, number];
    const [la, lb, lh] = this.arm;

    // The shoulder follows a raised or crossing hand a little.
    this.fk(this.names[clav]!);
    const local = a1.copy(grip).sub(pos[clav]!).applyQuaternion(qa.copy(rot[chest]!).invert()).normalize();
    const lift = Math.max(-0.15, local.y) * 0.5;
    const across = Math.max(-0.4, local.z) * 0.28;
    rot[clav]!.multiply(euler(qa, [0, -across * flip, lift * flip]));
    this.fk(this.names[upper]!);

    const S = pos[upper]!;
    const axis = a2.copy(Y).applyQuaternion(item);
    const u = a3.copy(grip).sub(S);
    u.addScaledVector(axis, -u.dot(axis));
    if (u.lengthSq() < 1e-5) u.copy(Z).applyQuaternion(rot[chest]!);
    u.normalize();
    // Lean the hand a little along the weapon, as a real grip does.
    const wrist = a4.copy(grip).addScaledVector(u, -lh);
    const span = a5.copy(wrist).sub(S);
    let d = span.length();
    const max = (la + lb) * 0.985;
    if (d > max) {
      const short = a6.copy(span).multiplyScalar((max - d) / d);
      wrist.add(short);
      // What the hand can't reach comes to the hand.
      if (carry) grip.add(short);
      d = max;
      span.copy(wrist).sub(S);
    }
    const least = Math.abs(la - lb) + 0.05 * (la + lb);
    if (d < least) d = least;
    span.normalize();
    const pole = a6.set(0.55 * flip, -0.75, -0.5).applyQuaternion(rot[chest]!);
    pole.addScaledVector(span, -pole.dot(span)).normalize();
    const cos = Math.min(1, Math.max(-1, (la * la + d * d - lb * lb) / (2 * la * d)));
    const elbow = pos[fore]!.copy(S).addScaledVector(span, la * cos).addScaledVector(pole, la * Math.sqrt(1 - cos * cos));
    pos[hand]!.copy(wrist);

    const restUp = r1.copy(rest[fore]!).sub(rest[upper]!);
    const restFo = r2.copy(rest[hand]!).sub(rest[fore]!);
    const bend = r3.set(0.25 * flip, -0.25, -1);
    turn(rot[upper]!, restUp, bend, r4.copy(elbow).sub(S), pole);
    turn(rot[fore]!, restFo, bend, r4.copy(wrist).sub(elbow), pole);
    const restHand = r1.copy(this.points.grip!).setX(this.points.grip!.x * flip).sub(rest[hand]!);
    turn(rot[hand]!, restHand, Z, u, axis);
    // Share the wrist's twist with the forearm.
    const rel = qa.copy(rot[fore]!).invert().multiply(rot[hand]!);
    restFo.normalize();
    const dot = rel.x * restFo.x + rel.y * restFo.y + rel.z * restFo.z;
    const angle = 2 * Math.atan2(dot, rel.w);
    const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
    rot[fore]!.multiply(qa.setFromAxisAngle(restFo, wrapped * 0.55));
  }

  /** A front leg: the elbow folds back and the paw stays on the ground. */
  private paw(side: 'L' | 'R', at: V3): void {
    const { index, pos, rot, rest } = this;
    const [clav, upper, fore, hand] = [`clav.${side}`, `arm.${side}`, `fore.${side}`, `hand.${side}`].map((n) => index[n]!) as [number, number, number, number];
    const [la, lb] = this.arm;
    this.fk(this.names[clav]!);
    this.fk(this.names[upper]!);
    const S = pos[upper]!;
    const target = pos[hand]!.set(at[0] * this.tall, rest[hand]!.y + at[2] * this.tall, at[1] * this.tall);
    const span = a5.copy(target).sub(S);
    let d = span.length();
    const max = (la + lb) * 0.99;
    if (d > max) {
      target.copy(S).addScaledVector(span, max / d);
      d = max;
    }
    span.normalize();
    const pole = a6.set(0, 0.1, -1).applyQuaternion(rot[index.chest!]!);
    pole.addScaledVector(span, -pole.dot(span)).normalize();
    const cos = Math.min(1, Math.max(-1, (la * la + d * d - lb * lb) / (2 * la * d)));
    const elbow = pos[fore]!.copy(S).addScaledVector(span, la * cos).addScaledVector(pole, la * Math.sqrt(1 - cos * cos));
    const bend = r3.set(0, 0.1, -1);
    turn(rot[upper]!, r1.copy(rest[fore]!).sub(rest[upper]!), bend, r4.copy(elbow).sub(S), pole);
    turn(rot[fore]!, r1.copy(rest[hand]!).sub(rest[fore]!), bend, r4.copy(target).sub(elbow), pole);
    // Paws in the air reach out, claws first.
    euler(rot[hand]!, [-Math.min(1.1, at[2] * 1.4), 0, 0]);
  }

  private stand(side: 'L' | 'R', foot: number[]): void {
    const { index, pos, rot, rest } = this;
    const [leg, shin, ankle] = [`leg.${side}`, `shin.${side}`, `foot.${side}`].map((n) => index[n]!) as [number, number, number];
    const [la, lb] = this.leg;
    this.fk(this.names[leg]!);
    const [x, z, lift, pitch, yaw] = foot as [number, number, number, number, number];
    const target = pos[ankle]!.set(x * this.tall, rest[ankle]!.y + lift * this.tall + Math.max(0, Math.sin(pitch * 0.75)) * 0.19 * this.tall, z * this.tall);
    const H = pos[leg]!;
    const span = a5.copy(target).sub(H);
    let d = span.length();
    const max = (la + lb) * 0.992;
    if (d > max) {
      target.copy(H).addScaledVector(span, max / d);
      d = max;
    }
    span.normalize();
    const pole = a6.set(Math.sin(yaw) * 0.8 + (side === 'L' ? 0.14 : -0.14), 0.1, 1).applyQuaternion(qa.setFromAxisAngle(Y, 0));
    pole.addScaledVector(span, -pole.dot(span)).normalize();
    const cos = Math.min(1, Math.max(-1, (la * la + d * d - lb * lb) / (2 * la * d)));
    const knee = pos[shin]!.copy(H).addScaledVector(span, la * cos).addScaledVector(pole, la * Math.sqrt(1 - cos * cos));
    turn(rot[leg]!, r1.copy(rest[shin]!).sub(rest[leg]!), Z, r4.copy(knee).sub(H), pole);
    turn(rot[shin]!, r1.copy(rest[ankle]!).sub(rest[shin]!), Z, r4.copy(target).sub(knee), pole);
    euler(rot[ankle]!, [pitch * 0.75, yaw, 0]);
  }

  /** Write skinning matrices for the graphics card. */
  write(out: Float32Array): void {
    for (let i = 0; i < this.rest.length; i++) {
      const held = this.parent[i]! < 0 && i > 0;
      mat.compose(this.pos[i]!, this.rot[i]!, held ? ONE.setScalar(1) : ONE.setScalar(1));
      if (!held) mat.multiply(back.makeTranslation(-this.rest[i]!.x, -this.rest[i]!.y, -this.rest[i]!.z));
      mat.toArray(out, i * 16);
    }
  }

  /** A point fixed to a bone (given in rest space, or the item's own space), where it is now. */
  place(bone: string, point: V3 | Vector3, out = new Vector3()): Vector3 {
    const i = this.index[bone]!;
    if (Array.isArray(point)) out.set(...point);
    else out.copy(point);
    return out.sub(this.rest[i]!).applyQuaternion(this.rot[i]!).add(this.pos[i]!);
  }
}

const CAPE: [string, string, number][] = [['cape1', 'cape2', 0.35], ['cape2', 'cape3', 0.65], ['cape3', 'cape4', 0.85], ['cape4', 'cape5', 1]];
const ZERO = new Vector3();
const FORWARD = new Quaternion().setFromAxisAngle(X, Math.PI / 2);
const ONE = new Vector3(1, 1, 1);
const clampAbs = (v: number, m: number) => Math.max(-m, Math.min(m, v));
const mat = new Matrix4();
const back = new Matrix4();
const [qa, qb] = [new Quaternion(), new Quaternion()];
const [va, vb, vc, vd, ve, vf, a1, a2, a3, a4, a5, a6, r1, r2, r3, r4] = Array.from({ length: 16 }, () => new Vector3()) as [
  Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3,
];
