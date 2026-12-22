/**
 * Storybook cutout puppets, drawn in code.
 *
 * Every character is one jointed skeleton. The race decides body shape, skin
 * and head; the class decides outfit, headgear and weapon. All 98 combinations
 * share the same poses, so an animation only has to be made once.
 *
 * Feet are at (0, 0), up is negative y, and the puppet faces right.
 */
import type { ClassId, RaceId, SummonId } from '../engine/content.ts';

export interface Pose {
  /** Whole-body offset and rotation. */
  x: number;
  y: number;
  rot: number;
  /** Forward lean of the torso, in radians. */
  lean: number;
  head: number;
  /** [shoulder, elbow]: 0 hangs down, positive swings forward. */
  front: [number, number];
  back: [number, number];
  legs: [number, number];
  /** Absolute weapon angle: 0 points forward, positive points up. */
  weapon: number;
  /** Bowstring pull or spell charge, 0 to 1. */
  charge: number;
  squash: number;
  eyes: 'open' | 'shut' | 'wide';
}

export interface PuppetSpec {
  race: RaceId | null;
  cls: ClassId | SummonId;
  bear?: boolean;
}

export const INK = '#22283a';
const PAPER = '#fbf8ec';
const STEEL = '#b9c4cc';
const WOOD = '#8a5a3a';
const GOLD = '#eab13c';

type Weapon = 'spear' | 'fork' | 'sword' | 'greatsword' | 'axe' | 'hatchet' | 'bow' | 'staff' | 'claws';
type Hat = 'kettle' | 'greathelm' | 'crown' | 'hood' | 'feather' | 'straw' | 'pot' | 'antlers' | 'flame' | 'mitre' | 'headdress' | 'wizard' | 'pelt' | 'cowl';

interface Outfit {
  main: string;
  trim: string;
  weapon: Weapon;
  hat: Hat;
  robe?: boolean;
  shield?: 'round' | 'kite';
  cape?: string;
  /** Colour of a caster's staff head and spells. */
  magic?: string;
}

const OUTFITS: Record<ClassId | 'recruit', Outfit> = {
  soldier: { main: '#c8432f', trim: '#e9d7a8', weapon: 'spear', hat: 'kettle', shield: 'round' },
  archer: { main: '#5d8a3c', trim: '#c79a55', weapon: 'bow', hat: 'hood' },
  avenger: { main: '#3b3346', trim: '#b3273a', weapon: 'axe', hat: 'cowl', cape: '#b3273a' },
  beastmaster: { main: '#9a6b3f', trim: '#e0c38f', weapon: 'hatchet', hat: 'pelt' },
  champion: { main: '#e2a52b', trim: '#fff1c4', weapon: 'greatsword', hat: 'crown', cape: '#a52745' },
  druid: { main: '#47775a', trim: '#b9c96a', weapon: 'staff', hat: 'antlers', robe: true, magic: '#9fd356' },
  elementalist: { main: '#cf5d2e', trim: '#f6c453', weapon: 'staff', hat: 'flame', robe: true, magic: '#ff9b3d' },
  knight: { main: '#8c9bab', trim: '#2f5f9e', weapon: 'sword', hat: 'greathelm', shield: 'kite' },
  militia: { main: '#a88250', trim: '#5c7ea6', weapon: 'fork', hat: 'straw' },
  recruit: { main: '#c2ad84', trim: '#8a6f4a', weapon: 'fork', hat: 'pot' },
  necromancer: { main: '#4b3a63', trim: '#a7d8b0', weapon: 'staff', hat: 'cowl', robe: true, magic: '#8ff0b4' },
  priest: { main: '#efe7d0', trim: '#d8a531', weapon: 'staff', hat: 'mitre', robe: true, magic: '#ffe28a' },
  ranger: { main: '#2e6b6b', trim: '#c9b079', weapon: 'bow', hat: 'feather', cape: '#1f4a50' },
  shaman: { main: '#b5622f', trim: '#4fb3a5', weapon: 'staff', hat: 'headdress', robe: true, magic: '#5fe0cf' },
  wizard: { main: '#3f58a8', trim: '#f0c64f', weapon: 'staff', hat: 'wizard', robe: true, magic: '#8fb7ff' },
};

interface Body {
  scale: number;
  wide: number;
  head: number;
  skin: string;
  hair: string;
  blood: string;
}

const BODIES: Record<RaceId, Body> = {
  human: { scale: 1, wide: 1, head: 1, skin: '#e3b08a', hair: '#6b4128', blood: '#c22c35' },
  elf: { scale: 1.07, wide: 0.86, head: 0.94, skin: '#efd5b4', hair: '#e8cf7a', blood: '#c22c35' },
  goblin: { scale: 0.76, wide: 0.95, head: 1.24, skin: '#93b04f', hair: '#4e5f2a', blood: '#6f9a2b' },
  troll: { scale: 1.3, wide: 1.28, head: 0.92, skin: '#7198ab', hair: '#4f7d4a', blood: '#3f6f9c' },
  dwarf: { scale: 0.8, wide: 1.32, head: 1.14, skin: '#dc9f7e', hair: '#c4602a', blood: '#c22c35' },
  orc: { scale: 1.13, wide: 1.22, head: 0.98, skin: '#6b9259', hair: '#2a2632', blood: '#8f2432' },
  fae: { scale: 0.84, wide: 0.8, head: 1.12, skin: '#d3b0e0', hair: '#4bb0ad', blood: '#c65bb8' },
};

const BONE: Body = { scale: 0.88, wide: 0.75, head: 1.05, skin: '#ece5cf', hair: '#ece5cf', blood: '#e8e0c8' };
const RECRUIT: Body = { ...BODIES.human, scale: 0.8 };

export function bloodColor(spec: PuppetSpec): string {
  if (spec.cls === 'skeleton') return BONE.blood;
  if (spec.cls === 'elemental') return '#d98a4a';
  return spec.race ? BODIES[spec.race].blood : '#c22c35';
}

export function magicColor(spec: PuppetSpec): string {
  return OUTFITS[spec.cls as ClassId]?.magic ?? '#ffffff';
}

/** Roughly how tall the puppet stands, for placing labels and aiming. */
export function puppetHeight(spec: PuppetSpec): number {
  if (spec.bear) return 98;
  if (spec.cls === 'wolf') return 48;
  if (spec.cls === 'elemental') return 74;
  return 92 * bodyOf(spec).scale;
}

function bodyOf(spec: PuppetSpec): Body {
  if (spec.cls === 'skeleton') return BONE;
  return spec.race ? BODIES[spec.race] : RECRUIT;
}

export function weaponOf(spec: PuppetSpec): Weapon {
  if (spec.bear || spec.cls === 'wolf' || spec.cls === 'elemental') return 'claws';
  if (spec.cls === 'skeleton') return 'sword';
  return OUTFITS[spec.cls as ClassId].weapon;
}

// ---- Drawing helpers --------------------------------------------------------

type Ctx = CanvasRenderingContext2D;

/**
 * Draws shapes twice over: first a thick paper edge for the whole puppet, then
 * the inked shapes. That is what makes it look cut out of card.
 */
class Pen {
  readonly ctx: Ctx;
  pass: 'edge' | 'ink' = 'edge';
  flash = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
  }

  shape(path: Path2D, fill: string, line = 2): void {
    const { ctx } = this;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (this.pass === 'edge') {
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = line + 5;
      ctx.stroke(path);
      return;
    }
    ctx.fillStyle = this.flash > 0 ? mix(fill, '#ffffff', this.flash) : fill;
    ctx.fill(path);
    if (line > 0) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = line;
      ctx.stroke(path);
    }
  }

  /** A line with an ink outline: limbs, shafts, strings. */
  rod(x1: number, y1: number, x2: number, y2: number, width: number, color: string): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineCap = 'round';
    if (this.pass === 'edge') {
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = width + 7;
      ctx.stroke();
      return;
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = width + 3.4;
    ctx.stroke();
    ctx.strokeStyle = this.flash > 0 ? mix(color, '#ffffff', this.flash) : color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  detail(draw: (ctx: Ctx) => void): void {
    if (this.pass === 'ink') draw(this.ctx);
  }

  at(x: number, y: number, rot: number, draw: () => void): void {
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.rotate(rot);
    draw();
    this.ctx.restore();
  }
}

const paths = new Map<string, Path2D>();

/** Shapes barely change from frame to frame, so each is built once. */
function cached(key: string, build: () => Path2D): Path2D {
  let path = paths.get(key);
  if (!path) {
    if (paths.size > 4000) paths.clear();
    path = build();
    paths.set(key, path);
  }
  return path;
}

function svg(d: string): Path2D {
  return cached(d, () => new Path2D(d));
}

function poly(...points: number[]): Path2D {
  return cached(points.join(), () => new Path2D(`M${points.join(' ')}Z`));
}

function oval(x: number, y: number, rx: number, ry = rx): Path2D {
  return cached(`o${x},${y},${rx},${ry}`, () => {
    const path = new Path2D();
    path.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    return path;
  });
}

export function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((x >> shift) & 255) * (1 - t) + ((y >> shift) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// ---- Weapons, drawn along +x from the hand -----------------------------------

function drawWeapon(pen: Pen, weapon: Weapon, pose: Pose, outfit: { trim: string; magic?: string }): void {
  switch (weapon) {
    case 'spear':
      pen.rod(-26, 0, 42, 0, 3, WOOD);
      pen.shape(poly(42, -5, 60, 0, 42, 5, 45, 0), STEEL);
      pen.shape(poly(36, -3, 30, -7, 28, 3, 36, 3), outfit.trim, 1.5);
      break;
    case 'fork':
      pen.rod(-20, 0, 34, 0, 3, WOOD);
      pen.rod(34, -7, 34, 7, 2, STEEL);
      for (const y of [-7, 0, 7]) pen.rod(34, y, 47, y, 1.6, STEEL);
      break;
    case 'sword':
      pen.shape(poly(4, -3, 36, -2.5, 43, 0, 36, 2.5, 4, 3), STEEL);
      pen.rod(4, -7, 4, 7, 2.4, GOLD);
      pen.rod(-5, 0, 2, 0, 3, WOOD);
      break;
    case 'greatsword':
      pen.shape(poly(6, -5, 54, -4, 64, 0, 54, 4, 6, 5), '#d5dde2');
      pen.detail((ctx) => {
        ctx.strokeStyle = '#8a98a3';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(54, 0);
        ctx.stroke();
      });
      pen.rod(6, -10, 6, 10, 3, GOLD);
      pen.rod(-12, 0, 3, 0, 3.4, WOOD);
      break;
    case 'axe': {
      pen.rod(-22, 0, 42, 0, 3.4, WOOD);
      const blade = svg('M32 -3 Q30 -18 46 -21 Q54 -8 44 -2 Z M32 3 Q30 18 46 21 Q54 8 44 2 Z');
      pen.shape(blade, STEEL);
      break;
    }
    case 'hatchet':
      pen.rod(-6, 0, 26, 0, 3, WOOD);
      pen.shape(svg('M18 -2 Q17 -14 30 -16 Q34 -6 27 2 Z'), STEEL);
      break;
    case 'bow': {
      const pull = -16 * pose.charge;
      pen.shape(svg('M-3 -30 Q14 -16 13 0 Q14 16 -3 30 Q9 14 8 0 Q9 -14 -3 -30 Z'), WOOD);
      pen.detail((ctx) => {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-3, -30);
        ctx.lineTo(-3 + pull, 0);
        ctx.lineTo(-3, 30);
        ctx.stroke();
      });
      if (pose.charge > 0.05) {
        pen.rod(-3 + pull, 0, 26 + pull, 0, 1.6, '#e8dcc0');
        pen.shape(poly(26 + pull, -4, 35 + pull, 0, 26 + pull, 4), STEEL, 1.4);
      }
      break;
    }
    case 'staff': {
      pen.rod(-30, 0, 34, 0, 3.4, WOOD);
      const magic = outfit.magic ?? '#ffffff';
      pen.detail((ctx) => {
        const r = Math.round(11 + pose.charge * 16);
        const glow = ctx.createRadialGradient(41, 0, 2, 41, 0, r);
        glow.addColorStop(0, magic);
        glow.addColorStop(1, `${magic}00`);
        ctx.fillStyle = glow;
        ctx.fill(oval(41, 0, r));
      });
      pen.shape(svg('M32 -5 Q36 -12 44 -11 Q38 -7 38 -2 M32 5 Q36 12 44 11 Q38 7 38 2'), WOOD);
      pen.shape(oval(41, 0, Math.round((5.5 + pose.charge * 1.5) * 4) / 4), magic);
      break;
    }
    case 'claws':
      break;
  }
}

// ---- Heads -------------------------------------------------------------------

function drawFace(pen: Pen, race: RaceId | null, body: Body, pose: Pose, covered: boolean): void {
  const r = 13.5;
  // Ears sit behind the skull.
  if (!covered) {
    if (race === 'elf' || race === 'fae') pen.shape(poly(-5, -3, -21, -11, -7, 6), body.skin);
    if (race === 'goblin') pen.shape(poly(-4, -5, -27, -9, -8, 7), body.skin);
    if (race === 'troll') pen.shape(poly(-6, -2, -18, -4, -8, 6), body.skin);
    if (race === 'human' || race === 'dwarf' || race === 'orc') pen.shape(oval(-9, 1, 4, 5), body.skin);
  }
  pen.shape(oval(0, 0, r, r * 0.98), body.skin);
  if (race === 'orc' || race === 'troll') pen.shape(svg('M-2 4 Q12 1 14 7 Q10 14 0 12 Z'), body.skin);

  if (race === 'goblin') pen.shape(poly(9, -2, 24, 4, 9, 5), body.skin);
  else if (race === 'troll') pen.shape(oval(13, 1, 6, 4.5), body.skin);
  else pen.shape(poly(11, -1, 16.5, 3, 11, 4), body.skin, 1.6);

  if (race === 'orc') for (const x of [4, 10]) pen.shape(poly(x, 7, x + 2, 0, x + 4, 7), '#f5efd9', 1.4);
  if (race === 'troll') pen.shape(poly(6, 8, 11, -3, 11, 8), '#f5efd9', 1.4);
  if (race === 'dwarf') {
    pen.shape(svg('M-9 3 Q0 9 13 4 Q17 16 8 29 Q2 25 -2 27 Q-11 17 -9 3 Z'), body.hair);
    pen.detail((ctx) => {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke(svg('M1 13 Q3 19 2 24 M7 13 Q8 18 6 23'));
    });
  }

  pen.detail((ctx) => {
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    if (pose.eyes === 'shut') {
      ctx.stroke(svg('M3 -3 L9 -1 M3 1 L9 -1'));
    } else {
      const wide = pose.eyes === 'wide';
      if (race === 'fae' || race === 'goblin' || wide) {
        ctx.fillStyle = race === 'goblin' ? '#ffe36b' : '#ffffff';
        ctx.fill(oval(6.5, -2, 4, 4.4));
        ctx.lineWidth = 1.2;
        ctx.stroke(oval(6.5, -2, 4, 4.4));
        ctx.fillStyle = INK;
      }
      ctx.fill(oval(7.4, -1.8, 1.9, 2.4));
      ctx.lineWidth = 1.8;
      ctx.stroke(svg(race === 'orc' || race === 'troll' ? 'M1 -8 L11 -5' : 'M3 -8 L11 -7.5'));
    }
    if (race !== 'dwarf' && race !== 'orc' && race !== 'troll') {
      ctx.lineWidth = 1.5;
      ctx.stroke(svg(pose.eyes === 'shut' ? 'M6 9 Q9 6 12 9' : 'M6 7.5 Q9 9 12 7'));
    }
  });
}

function drawHair(pen: Pen, race: RaceId | null, body: Body): void {
  if (race === 'elf') pen.shape(svg('M10 -9 Q0 -20 -11 -10 Q-19 6 -16 24 Q-9 22 -8 8 Q-6 -5 10 -9 Z'), body.hair);
  else if (race === 'fae') pen.shape(svg('M11 -8 Q8 -20 -2 -18 Q-12 -22 -13 -10 Q-22 -6 -15 4 Q-18 12 -9 11 Q-6 -4 11 -8 Z'), body.hair);
  else if (race === 'troll') pen.shape(svg('M7 -11 L10 -22 L3 -16 L1 -27 L-5 -17 L-12 -24 L-11 -11 L-18 -12 L-12 -2 Q-4 -12 7 -11 Z'), body.hair);
  else if (race === 'orc') pen.shape(svg('M4 -12 Q-4 -15 -11 -7 Q-17 -14 -11 -25 Q-3 -26 -4 -15 Z'), body.hair);
  else if (race === 'goblin') pen.shape(poly(-3, -12, -8, -21, -9, -10), body.hair);
  else pen.shape(svg('M12 -7 Q6 -17 -5 -15 Q-16 -11 -13 5 Q-8 6 -8 -3 Q-1 -4 2 -9 Q7 -6 12 -7 Z'), body.hair);
}

function drawHat(pen: Pen, hat: Hat, outfit: Outfit): void {
  const { main, trim } = outfit;
  switch (hat) {
    case 'kettle':
      pen.shape(svg('M-13 -5 Q-12 -20 1 -20 Q13 -19 14 -5 Z'), STEEL);
      pen.shape(svg('M-20 -3 Q0 -11 21 -4 Q0 0 -20 -3 Z'), STEEL);
      break;
    case 'pot':
      pen.shape(svg('M-12 -5 L-11 -18 Q1 -23 12 -17 L13 -5 Z'), '#8b8f93');
      pen.rod(-12, -9, -22, -11, 2.4, '#6e7277');
      break;
    case 'greathelm':
      pen.shape(svg('M-14 11 L-14 -8 Q-10 -19 2 -19 Q14 -18 16 -6 L14 12 Q0 16 -14 11 Z'), STEEL);
      pen.shape(svg('M0 -19 Q-6 -34 -21 -31 Q-15 -26 -17 -18 Q-9 -24 0 -19 Z'), trim);
      pen.detail((ctx) => {
        ctx.fillStyle = INK;
        ctx.fillRect(1, -5, 14, 3.4);
        for (const [x, y] of [[6, 3], [10, 3], [6, 7], [10, 7]] as const) ctx.fill(oval(x, y, 1.1));
      });
      break;
    case 'crown':
      pen.shape(poly(-12, -8, -14, -22, -6, -15, 0, -25, 6, -15, 14, -21, 12, -7), GOLD);
      pen.shape(oval(0, -12, 2.4), '#c22c35', 1);
      break;
    case 'hood':
      pen.shape(svg('M12 -9 Q4 -21 -9 -17 Q-24 -16 -20 -2 Q-18 12 -10 14 Q-5 6 -7 -2 Q0 -9 12 -9 Z'), main);
      break;
    case 'cowl':
      pen.shape(svg('M15 -5 Q8 -24 -7 -19 Q-20 -14 -17 3 L-19 17 Q-10 19 -6 13 Q-8 0 -3 -7 Q6 -11 15 -5 Z'), main);
      pen.detail((ctx) => {
        ctx.fillStyle = 'rgba(20,16,34,.42)';
        ctx.fill(svg('M13 -6 Q4 -12 -4 -6 Q-8 1 -5 9 Q3 -4 13 -1 Z'));
      });
      break;
    case 'feather':
      pen.shape(svg('M-12 -8 Q-10 -21 3 -19 Q11 -17 23 -7 Q4 -12 -12 -8 Z'), main);
      pen.shape(svg('M-8 -13 Q-20 -25 -31 -20 Q-22 -12 -8 -11 Z'), '#e6553f');
      break;
    case 'straw':
      pen.shape(svg('M-10 -10 Q-8 -22 1 -22 Q10 -21 11 -10 Z'), '#e8c667');
      pen.shape(svg('M-25 -7 Q0 -16 26 -8 Q0 -3 -25 -7 Z'), '#e8c667');
      pen.rod(-9, -12, 10, -12, 1.6, trim);
      break;
    case 'antlers':
      for (const dx of [-5, 4]) {
        pen.rod(dx, -12, dx - 5, -27, 2.4, '#d8c39a');
        pen.rod(dx - 5, -27, dx - 13, -33, 2, '#d8c39a');
        pen.rod(dx - 4, -24, dx + 4, -33, 2, '#d8c39a');
      }
      pen.shape(svg('M12 -8 Q0 -17 -13 -7 Q0 -11 12 -8 Z'), trim);
      break;
    case 'flame':
      pen.shape(svg('M11 -7 Q15 -17 7 -24 Q7 -17 2 -17 Q4 -28 -7 -35 Q-5 -24 -13 -20 Q-20 -11 -13 0 Q-6 -10 11 -7 Z'), '#ff8a34');
      pen.shape(svg('M5 -9 Q6 -15 1 -16 Q-1 -23 -6 -24 Q-6 -17 -10 -13 Q-3 -13 5 -9 Z'), '#ffd35c', 0);
      break;
    case 'mitre':
      pen.shape(svg('M-12 -8 Q-14 -22 0 -35 Q14 -22 13 -7 Q0 -12 -12 -8 Z'), main);
      pen.rod(1, -26, 1, -15, 2, trim);
      pen.rod(-4, -21, 6, -21, 2, trim);
      break;
    case 'headdress':
      ['#e6553f', '#f2c14e', trim, '#e6553f'].forEach((color, i) => {
        pen.at(-3, -11, -0.95 + i * 0.42, () => pen.shape(svg('M-3 0 Q-7 -14 0 -24 Q7 -14 3 0 Z'), color));
      });
      pen.shape(svg('M13 -11 Q0 -15 -14 -7 L-13 -3 Q0 -10 13 -6 Z'), '#7a4a2c');
      break;
    case 'wizard':
      pen.shape(svg('M-12 -8 Q-8 -26 -17 -44 Q4 -34 12 -9 Z'), main);
      pen.shape(svg('M-25 -5 Q0 -17 26 -7 Q0 -1 -25 -5 Z'), main);
      pen.shape(oval(-3, -23, 2.4), trim, 0);
      pen.shape(oval(3, -15, 1.8), trim, 0);
      break;
    case 'pelt':
      pen.shape(svg('M19 -10 Q10 -23 -2 -19 L-5 -28 L-10 -18 Q-21 -13 -18 6 L-20 18 Q-10 16 -7 8 Q-9 -3 0 -8 Q9 -10 19 -10 Z'), '#7d6a5b');
      pen.detail((ctx) => {
        ctx.fillStyle = '#ffd35c';
        ctx.fill(oval(5, -15, 1.7));
      });
      break;
  }
}

// ---- Bodies --------------------------------------------------------------------

function drawHumanoid(pen: Pen, spec: PuppetSpec, pose: Pose): void {
  const body = bodyOf(spec);
  const bone = spec.cls === 'skeleton';
  const outfit: Outfit = bone ? { main: '#b9b096', trim: '#7b3b3b', weapon: 'sword', hat: 'pot' } : OUTFITS[spec.cls as ClassId];
  const w = body.wide;
  const limb = bone ? 3.4 : 7.5 * w;
  const sleeve = bone ? body.skin : outfit.main;
  const boots = bone ? body.skin : '#4a3a35';
  const hipY = -31;

  const leg = (angle: number, x: number) => {
    const kx = x + Math.sin(angle) * 15;
    const ky = hipY + Math.cos(angle) * 15;
    const fx = kx + Math.sin(angle * 0.3 - Math.abs(angle) * 0.35) * 14;
    pen.rod(x, hipY, kx, ky, limb, bone ? body.skin : outfit.robe ? outfit.main : mixHex(outfit.main, INK, 0.35));
    pen.rod(kx, ky, fx, -3, limb * 0.9, boots);
    pen.rod(fx, -2.5, fx + 6, -2.5, limb * 0.75, boots);
  };

  const arm = (angles: [number, number], x: number, y: number, held: (() => void) | null) => {
    pen.at(x, y, -angles[0], () => {
      pen.rod(0, 0, 0, 13, limb, sleeve);
      pen.ctx.save();
      pen.ctx.translate(0, 13);
      pen.ctx.rotate(-angles[1]);
      pen.rod(0, 0, 0, 12, limb * 0.85, bone ? body.skin : outfit.robe ? outfit.main : body.skin);
      if (held) {
        pen.ctx.save();
        pen.ctx.translate(0, 13);
        // Undo the arm's rotation, so weapon angles are absolute.
        pen.ctx.rotate(angles[0] + angles[1] - pose.lean);
        held();
        pen.ctx.restore();
      }
      pen.shape(oval(0, 13.5, limb * 0.5), body.skin, 1.6);
      pen.ctx.restore();
    });
  };

  leg(pose.legs[1], -4 * w);

  pen.at(0, hipY, pose.lean, () => {
    if (spec.race === 'fae') {
      pen.ctx.save();
      pen.ctx.globalAlpha *= 0.82;
      pen.shape(svg('M-4 -22 Q-34 -50 -38 -26 Q-34 -12 -5 -16 Z'), '#bdeee6', 1.5);
      pen.shape(svg('M-4 -16 Q-30 -12 -26 4 Q-16 8 -4 -11 Z'), '#e4c8f4', 1.5);
      pen.ctx.restore();
    }
    if (outfit.cape) pen.shape(svg(`M${3 * w} -31 L${-11 * w} -30 Q${-24 * w} -4 ${-21 * w} 19 L${-4 * w} 17 Z`), outfit.cape);

    const twoHanded = outfit.weapon === 'greatsword' || outfit.weapon === 'axe';
    const drawsBow = outfit.weapon === 'bow';
    arm(drawsBow ? [pose.front[0], pose.front[1]] : pose.back, -5 * w, -26, drawsBow
      ? () => pen.at(0, 0, -pose.weapon, () => drawWeapon(pen, 'bow', pose, outfit))
      : null);

    if (bone) {
      pen.rod(0, 0, 0, -28, 3, body.skin);
      for (const y of [-25, -19, -13]) pen.rod(-8, y, 9, y + 2, 2.4, body.skin);
      pen.rod(-6, -1, 6, -1, 3.4, body.skin);
    } else {
      const torso = svg(`M${-9 * w} -30 Q0 -35 ${10 * w} -29 Q${14 * w} -12 ${9 * w} 2 L${-9 * w} 2 Q${-13 * w} -14 ${-9 * w} -30 Z`);
      pen.shape(torso, outfit.main);
      if (outfit.robe) pen.shape(svg(`M${-9 * w} -4 L${9 * w} -4 Q${15 * w} 14 ${17 * w} 27 Q0 32 ${-16 * w} 27 Q${-14 * w} 12 ${-9 * w} -4 Z`), outfit.main);
      pen.shape(poly(-10 * w, -4, 10 * w, -4, 10 * w, 1, -10 * w, 1), outfit.trim, 1.6);
      if (outfit.robe) pen.shape(poly(2 * w, 1, 8 * w, 1, 10 * w, 28, 3 * w, 29), outfit.trim, 1.4);
      if (outfit.hat === 'pelt') pen.shape(svg(`M${-11 * w} -31 Q0 -37 ${11 * w} -30 L${7 * w} -20 L${2 * w} -25 L${-3 * w} -19 L${-8 * w} -24 Z`), '#7d6a5b');
      if (outfit.weapon === 'bow') pen.rod(-8 * w, -27, 8 * w, -6, 2.2, '#6d4a2f');
      if (outfit.cape) pen.shape(svg(`M${-9 * w} -31 Q0 -36 ${10 * w} -30 Q${2 * w} -22 ${-9 * w} -31 Z`), outfit.cape, 1.6);
    }

    pen.at(1, -36, pose.head, () => {
      pen.ctx.scale(body.head, body.head);
      pen.ctx.translate(0, -7);
      if (bone) {
        pen.shape(oval(0, -2, 12.5, 12), body.skin);
        pen.shape(poly(-1, 6, 11, 6, 10, 13, 1, 13), body.skin);
        pen.detail((ctx) => {
          ctx.fillStyle = INK;
          ctx.fill(oval(6, -2, 3.4, 4));
          ctx.fill(poly(10, 3, 12.5, 6, 9, 6));
          ctx.fillStyle = '#8ff0b4';
          ctx.fill(oval(6.6, -1.6, 1.3));
        });
        return;
      }
      const helm = outfit.hat === 'greathelm';
      const covered = helm || outfit.hat === 'cowl' || outfit.hat === 'pelt';
      drawFace(pen, spec.race, body, pose, covered);
      if (!covered && outfit.hat !== 'hood' && outfit.hat !== 'flame') drawHair(pen, spec.race, body);
      drawHat(pen, outfit.hat, outfit);
      // A dwarf's beard spills out from under any helmet.
      if (helm && spec.race === 'dwarf') pen.shape(svg('M-8 11 Q2 16 13 11 Q13 22 5 31 Q-7 24 -8 11 Z'), body.hair);
    });

    // The off hand joins the weapon, holds the shield, or draws the string.
    const main = drawsBow ? null : () => pen.at(0, 0, -pose.weapon, () => drawWeapon(pen, outfit.weapon, pose, outfit));
    if (drawsBow) arm(pose.back, 5 * w, -26, null);
    else arm(pose.front, (twoHanded ? 3 : 6) * w, -26, main);
    if (outfit.shield) {
      pen.at(13 * w, -12, -0.1, () => {
        if (outfit.shield === 'round') {
          pen.shape(oval(0, 0, 10, 13), outfit.trim);
          pen.shape(oval(0, 0, 3.4, 4.4), STEEL, 1.5);
        } else {
          pen.shape(svg('M-10 -16 Q0 -20 10 -16 Q12 4 0 18 Q-12 4 -10 -16 Z'), outfit.trim);
          pen.rod(0, -13, 0, 10, 2.2, '#f1ead2');
          pen.rod(-7, -5, 7, -5, 2.2, '#f1ead2');
        }
      });
    }
  });

  if (!outfit.robe) leg(pose.legs[0], 4 * w);
}

function mixHex(a: string, b: string, t: number): string {
  const [r, g, bl] = mix(a, b, t).match(/\d+/g)!.map(Number);
  return `#${[r!, g!, bl!].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Wolves and Bears. */
function drawBeast(pen: Pen, bear: boolean, pose: Pose): void {
  const fur = bear ? '#8a5f3c' : '#7f8a99';
  const dark = bear ? '#6b472b' : '#5c6675';
  const k = bear ? 1.55 : 0.88;
  pen.ctx.save();
  pen.ctx.scale(k, k);
  const leg = (x: number, a: number, color: string) => {
    const thick = bear ? 9 : 5.5;
    pen.rod(x, -20, x + Math.sin(a) * 10, -10, thick, color);
    pen.rod(x + Math.sin(a) * 10, -10, x + Math.sin(a) * 12, -3, thick * 0.85, color);
  };
  leg(-16, pose.legs[1], dark);
  leg(14, -pose.legs[1] + pose.front[0] * 0.5, dark);
  pen.at(0, -26, -pose.lean, () => {
    if (!bear) pen.shape(svg('M-20 -6 Q-38 -14 -42 2 Q-32 0 -20 3 Z'), fur);
    else pen.shape(oval(-25, -5, 5), fur);
    pen.shape(svg(bear ? 'M-26 0 Q-26 -19 -6 -18 Q8 -27 22 -14 Q28 9 8 12 Q-22 16 -26 0 Z' : 'M-24 -4 Q-20 -17 0 -14 Q18 -19 24 -7 Q24 10 6 9 Q-16 13 -24 -4 Z'), fur);
    pen.at(20, -10, -pose.head, () => {
      pen.shape(bear ? oval(-3, -13, 4.5) : poly(-4, -10, -5, -23, 4, -13), dark);
      pen.shape(svg(bear ? 'M-11 -5 Q-9 -16 3 -15 Q12 -14 14 -7 L20 -5 Q24 1 18 4 L4 8 Q-11 9 -11 -5 Z' : 'M-8 -8 Q0 -17 11 -11 L25 -4 Q27 1 20 3 L4 7 Q-8 6 -8 -8 Z'), fur);
      const jaw = pose.charge * 0.6;
      pen.at(6, 4, jaw, () => pen.shape(poly(0, -1, 15, -1, 12, 4, 1, 4), dark, 1.6));
      pen.detail((ctx) => {
        ctx.fillStyle = '#ffd35c';
        ctx.fill(oval(9, -6, 2.4));
        ctx.fillStyle = INK;
        ctx.fill(oval(9.8, -6, 1.2));
        ctx.fill(oval(bear ? 19.5 : 24, -3, bear ? 3 : 2.4));
        ctx.fillStyle = '#ffffff';
        if (jaw > 0.05) ctx.fill(poly(12, 3, 14, 8, 16, 3, 18, 7, 20, 3));
      });
    });
  });
  leg(-20, pose.legs[0], fur);
  leg(18, -pose.legs[0] + pose.front[0], fur);
  pen.ctx.restore();
}

function drawElemental(pen: Pen, pose: Pose): void {
  const rock = '#8d7f86';
  const core = '#ff9b3d';
  pen.rod(-9, -16, -11, -4, 11, rock);
  pen.rod(9, -16, 11, -4, 11, rock);
  pen.at(0, -20, pose.lean, () => {
    pen.at(-15, -26, -pose.back[0], () => {
      pen.rod(0, 0, -2, 14, 9, rock);
      pen.shape(oval(-2, 21, 9, 8), rock);
    });
    pen.shape(poly(-18, -12, -20, -32, -6, -42, 14, -40, 22, -26, 17, -6, 2, 0, -12, -2), rock);
    pen.shape(poly(-7, -14, -9, -25, 4, -30, 12, -22, 7, -11), core, 1.6);
    pen.at(0, -42, pose.head, () => {
      pen.shape(poly(-10, 2, -11, -10, -2, -17, 10, -13, 13, -2, 7, 4), rock);
      pen.detail((ctx) => {
        ctx.fillStyle = '#ffe28a';
        ctx.fill(poly(1, -7, 9, -8, 8, -3, 2, -3));
      });
    });
    pen.at(17, -26, -pose.front[0], () => {
      pen.rod(0, 0, 2, 14, 10, rock);
      pen.shape(oval(3, 23, 11, 10), rock);
      pen.shape(poly(0, 20, 7, 18, 6, 26), core, 0);
    });
  });
}

export interface DrawOptions {
  flip?: boolean;
  scale?: number;
  alpha?: number;
  /** White flash, 0 to 1. */
  flash?: number;
  shadow?: boolean;
}

let layer: HTMLCanvasElement | null = null;

export function drawPuppet(ctx: Ctx, spec: PuppetSpec, pose: Pose, x: number, y: number, options: DrawOptions = {}): void {
  const { flip = false, scale = 1, alpha = 1, flash = 0, shadow = true } = options;
  if (alpha < 1) {
    // Fade the puppet as one flat picture, or its overlapping limbs show through.
    if (alpha <= 0) return;
    const half = 220 * scale;
    const density = 2;
    layer ??= document.createElement('canvas');
    layer.width = layer.height = Math.ceil(half * 2 * density);
    const flat = layer.getContext('2d')!;
    flat.scale(density, density);
    drawPuppet(flat, spec, { ...pose, x: 0 }, half, half * 1.4, { ...options, alpha: 1 });
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(layer, x + pose.x * scale * (flip ? -1 : 1) - half, y - half * 1.4, half * 2, half * 2);
    ctx.restore();
    return;
  }
  const beast = spec.bear || spec.cls === 'wolf';
  const size = beast || spec.cls === 'elemental' ? 1 : bodyOf(spec).scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * (flip ? -1 : 1), scale);
  if (shadow) {
    ctx.fillStyle = 'rgba(25,22,44,.28)';
    ctx.beginPath();
    ctx.ellipse(pose.x, 1, 24 * size, 6, 0, 0, 7);
    ctx.fill();
  }
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.rot);
  ctx.scale(size * (1 + pose.squash * 0.5), size * (1 - pose.squash));
  const pen = new Pen(ctx);
  pen.flash = flash;
  for (const pass of ['edge', 'ink'] as const) {
    pen.pass = pass;
    if (beast) drawBeast(pen, !!spec.bear, pose);
    else if (spec.cls === 'elemental') drawElemental(pen, pose);
    else drawHumanoid(pen, spec, pose);
  }
  ctx.restore();
}
