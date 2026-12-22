/** Powerup emblems, struck in metal: the frame says what kind it is, the field whom it is for, and the sign what it does. */
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { POWERS } from '../engine/powers.ts';
import { CREST } from './cast.ts';
import { NOISE } from './material.ts';
import type { Studio } from './studio.ts';
import { World } from './world.ts';

/** Signs on a 24x24 grid. */
const SIGNS: Record<string, string> = {
  sword: 'M12 1 14 4V14H18V16.5H13.4V20L14.6 22 12 23 9.4 22 10.6 20V16.5H6V14H10V4Z',
  swords: 'M3 2 6.5 3 12 9.5 17.5 3 21 2 20 5.5 14.2 12 18.2 16 20 15 21.5 16.5 16.5 21.5 15 20 16 18.2 12 14.2 8 18.2 9 20 7.5 21.5 2.5 16.5 4 15 5.8 16 9.8 12 4 5.5Z',
  axe: 'M10.7 2H13.3V4.2C16.5 2.6 19.5 3 21.5 5.5 19.8 7 19.6 11 21.5 13 19 15.2 15.8 15 13.3 13V22.5H10.7V13C8.2 15 5 15.2 2.5 13 4.4 11 4.2 7 2.5 5.5 4.5 3 7.5 2.6 10.7 4.2Z',
  shield: 'M12 1.5 20.5 4.5C20.5 13 18.4 18.6 12 22.5 5.6 18.6 3.5 13 3.5 4.5ZM12 5 6.4 7C6.6 12.6 8.3 16.4 12 19Z',
  heart: 'M12 21.5C4.5 15.5 2 12 2 8 2 4.6 4.6 2.5 7.3 2.5 9.4 2.5 11 3.6 12 5.5 13 3.6 14.6 2.5 16.7 2.5 19.4 2.5 22 4.6 22 8 22 12 19.5 15.5 12 21.5Z',
  skull: 'M12 1.5C6.5 1.5 3 5.2 3 10.2 3 13.4 4.4 15.6 6.6 16.8L7 20.5 9.4 22 10.2 20 12 21.8 13.8 20 14.6 22 17 20.5 17.4 16.8C19.6 15.6 21 13.4 21 10.2 21 5.2 17.5 1.5 12 1.5ZM8.2 8.6C9.8 8.6 10.8 9.8 10.6 11.6 10.4 13.2 7 13.6 6.2 12 5.6 10.4 6.6 8.6 8.2 8.6ZM15.8 8.6C17.4 8.6 18.4 10.4 17.8 12 17 13.6 13.6 13.2 13.4 11.6 13.2 9.8 14.2 8.6 15.8 8.6ZM12 13.4 13.3 16.4H10.7Z',
  flame: 'M12.5 1C13.5 5 19 8 19 14.5 19 19.5 16 22.8 12 22.8 8 22.8 5 19.8 5 15.2 5 11.6 7.6 9.6 8 6.4 9.8 7.6 10.4 9.2 10.4 11 12.4 8.4 13 4.6 12.5 1ZM12.2 13C11.8 15.4 9.6 16.2 9.6 18.6 9.6 20.2 10.7 21.2 12.1 21.2 13.6 21.2 14.8 20 14.8 18.2 14.8 16 13 15 12.2 13Z',
  bolt: 'M14.5 1 4 13.8H10.4L8.4 23 20 9.4H13Z',
  eye: 'M1 12C4 7 7.8 4.6 12 4.6 16.2 4.6 20 7 23 12 20 17 16.2 19.4 12 19.4 7.8 19.4 4 17 1 12ZM12 7.2A4.8 4.8 0 1 0 12 16.8 4.8 4.8 0 1 0 12 7.2ZM12 9.6A2.4 2.4 0 1 1 12 14.4 2.4 2.4 0 1 1 12 9.6Z',
  drop: 'M12 1C15.5 7 19 10.8 19 15.4 19 19.6 16 22.6 12 22.6 8 22.6 5 19.6 5 15.4 5 10.8 8.5 7 12 1ZM8.4 14.6C8 17.4 9.4 19.8 12.2 20.2 10.6 18.6 9.8 17 10 14.4Z',
  drops: 'M8 1.5C10.4 5.6 12.6 8 12.6 11 12.6 13.8 10.6 15.6 8 15.6 5.4 15.6 3.4 13.8 3.4 11 3.4 8 5.6 5.6 8 1.5ZM17 10C18.8 13.2 20.6 15 20.6 17.4 20.6 19.8 19 21.2 17 21.2 15 21.2 13.4 19.8 13.4 17.4 13.4 15 15.2 13.2 17 10Z',
  glass: 'M5 1.5H19V5H17.6C17.4 8.6 15.4 10.4 13.6 12 15.4 13.6 17.4 15.4 17.6 19H19V22.5H5V19H6.4C6.6 15.4 8.6 13.6 10.4 12 8.6 10.4 6.6 8.6 6.4 5H5ZM12 14C10.4 15.2 9.2 16.8 8.8 19H15.2C14.8 16.8 13.6 15.2 12 14Z',
  wing: 'M2 4C8 3 14 5 17 10 19 13.4 19.4 17 22 21 17 20.6 14.4 19.4 12.4 17.6 12.6 19 13 20 13.6 21 9.6 19.6 8 17.4 7.4 14.8 7 16 7 17 7.2 18 4 14.6 3.4 9 2 4Z',
  moth: 'M12 6 14 1.5 13.4 7C16 3.4 20 2.6 22.6 4.4 22.4 9 20 12.4 16 13 19 14.4 19.6 18 17.6 21 14.8 20.4 13.2 17.6 12.8 14.6L12 21 11.2 14.6C10.8 17.6 9.2 20.4 6.4 21 4.4 18 5 14.4 8 13 4 12.4 1.6 9 1.4 4.4 4 2.6 8 3.4 10.6 7L10 1.5Z',
  link: 'M8.5 1.5C12.4 1.5 14.6 4.2 14.6 7.6 14.6 8.8 14.3 9.8 13.8 10.7L11.2 9.4C11.5 8.8 11.6 8.3 11.6 7.6 11.6 5.8 10.4 4.5 8.5 4.5 6.6 4.5 5.4 5.8 5.4 7.6V9C5.4 10.8 6.6 12.1 8.5 12.1L8.9 15.1C5 15.3 2.4 12.6 2.4 9V7.6C2.4 4.2 4.6 1.5 8.5 1.5ZM15.1 8.9C19 8.7 21.6 11.4 21.6 15V16.4C21.6 19.8 19.4 22.5 15.5 22.5 11.6 22.5 9.4 19.8 9.4 16.4 9.4 15.2 9.7 14.2 10.2 13.3L12.8 14.6C12.5 15.2 12.4 15.7 12.4 16.4 12.4 18.2 13.6 19.5 15.5 19.5 17.4 19.5 18.6 18.2 18.6 16.4V15C18.6 13.2 17.4 11.9 15.5 11.9Z',
  crown: 'M2 6.5 7 11 12 2.5 17 11 22 6.5 20 17.5H4ZM4 19H20V22H4Z',
  fist: 'M6.5 3.5H9.5V9H10.2V2.4H13.2V9H13.9V3.2H16.8V9.6H17.4V5.4H20V13.5C20 18.6 17.4 22.5 12.4 22.5 8.4 22.5 6.4 20.6 4.8 17.4L2.6 12.4 5 11.2 6.5 13.2Z',
  tree: 'M12 1 17 7.5H14.6L19 13H16L21 19H13.5V23H10.5V19H3L8 13H5L9.4 7.5H7Z',
  star: 'M12 1 14.2 9.8 23 12 14.2 14.2 12 23 9.8 14.2 1 12 9.8 9.8Z',
  arrow: 'M22 2 20.5 10 18 7.5 9 16.5 9.4 19.4 6 22.8 5 19 1.2 18 4.6 14.6 7.5 15 16.5 6 14 3.5Z',
  arrows: 'M12 1 15 6H13.2V17L15 19V23L12 21 9 23V19L10.8 17V6H9ZM4.5 5 7 9.4H5.6V17L7 18.6V22L4.5 20.4 2 22V18.6L3.4 17V9.4H2ZM19.5 5 22 9.4H20.6V17L22 18.6V22L19.5 20.4 17 22V18.6L18.4 17V9.4H17Z',
  banner: 'M4 1H6.6V3H21L18 8.5 21 14H6.6V23H4Z',
  cross: 'M9.8 1.5H14.2V7H20V11.4H14.2V22.5H9.8V11.4H4V7H9.8Z',
  mug: 'M4 6C3 3.6 5.4 1.6 7.6 2.8 9 .8 12 .8 13.2 2.8 15.6 1.8 17.6 3.6 16.6 6V8H19C21 8 22 9.4 22 11.4V15.6C22 17.6 21 19 19 19H16.6V22.5H4ZM16.6 10.4V16.6H18.6C19.3 16.6 19.6 16.2 19.6 15.4V11.6C19.6 10.8 19.3 10.4 18.6 10.4ZM7 10V19.5H8.8V10ZM11.6 10V19.5H13.4V10Z',
  pick: 'M2 9C5.6 3.6 12 1.4 19 3L21 5C22.6 12 20.4 18.4 15 22 17 16.4 17.2 12 15.4 8.6L15.2 8.8 4.6 22.4 1.6 19.4 15.2 8.8C12 6.8 7.6 7 2 9Z',
  hammer: 'M3 3H17L21.5 7.5 17 12H13.8V23H9.8V12H3Z',
  scales: 'M11 1H13V4L20 5.5 23 14C22 17 17.5 17 16.5 14L19 7.6 13 6.4V19H17V22H7V19H11V6.4L5 7.6 7.5 14C6.5 17 2 17 1 14L4 5.5 11 4Z',
  drum: 'M12 6C17.6 6 21.5 7.8 21.5 10V18C21.5 20.6 17.6 22.6 12 22.6 6.4 22.6 2.5 20.6 2.5 18V10C2.5 7.8 6.4 6 12 6ZM5 13.6 7.6 19 10.4 14.6 12 19.6 13.6 14.6 16.4 19 19 13.6 12 14.4ZM3 1 9.5 4.6 8 5.6 2 2.4ZM21 1 22 2.4 16 5.6 14.5 4.6Z',
  claw: 'M4 2C8 6 9 12 6.4 22 4 16 2.4 8 4 2ZM11 1C15 6 16 13 13 23 10 16 9 8 11 1ZM18.4 2C22 7 22 14 19 21.5 16.6 15 16 8 18.4 2Z',
  horn: 'M2 3C5 9 10 12 21 9L22.5 13C20 19 13.6 22 9 19 4.6 16 2 9 2 3ZM17.5 12.4 18.6 14.6 21 11.8Z',
  mask: 'M2 3C8 5.6 16 5.6 22 3 22.6 12 19.4 19 12 22.6 4.6 19 1.4 12 2 3ZM5.4 9.4C6 12.4 9 13.4 11 11.4 9.4 9.4 7.4 8.8 5.4 9.4ZM18.6 9.4C16.6 8.8 14.6 9.4 13 11.4 15 13.4 18 12.4 18.6 9.4ZM7.6 16C10.4 18 13.6 18 16.4 16 14.6 20 9.4 20 7.6 16Z',
  rune: 'M10.6 1H13.4V7.4L18.6 3.6V7L13.4 10.8V13.4L18.6 9.6V13L13.4 16.8V23H10.6V16.8L5.4 13V9.6L10.6 13.4V10.8L5.4 7V3.6L10.6 7.4Z',
  hex: 'M12 1 21.5 6.5V17.5L12 23 2.5 17.5V6.5ZM12 5 6 8.5V15.5L12 19 18 15.5V8.5ZM12 8 14.4 13.6 9 10.4H15L9.6 13.6Z',
  up: 'M12 1 20 10H15.4V15H8.6V10H4ZM8.6 17H15.4V19H8.6ZM8.6 21H15.4V23H8.6Z',
  coffin: 'M8 1H16L20.5 8 16.5 23H7.5L3.5 8ZM10.9 6V9.4H7.6V12H10.9V19H13.1V12H16.4V9.4H13.1V6Z',
  torch: 'M12 1C12.6 3.6 16 5.4 16 9 16 11.4 14.4 13 12 13 9.6 13 8 11.4 8 9 8 7 9.4 6 9.6 4.2 10.6 5 11 5.8 11 6.8 12 5.2 12.4 3.2 12 1ZM7.6 14H16.4L15.4 16.6H13.8L13 23H11L10.2 16.6H8.6Z',
  target: 'M10.8 1H13.2V3.6C17 4 20 7 20.4 10.8H23V13.2H20.4C20 17 17 20 13.2 20.4V23H10.8V20.4C7 20 4 17 3.6 13.2H1V10.8H3.6C4 7 7 4 10.8 3.6ZM12 6A6 6 0 1 0 12 18 6 6 0 1 0 12 6ZM12 9.4A2.6 2.6 0 1 1 12 14.6 2.6 2.6 0 1 1 12 9.4Z',
  helm: 'M12 1.5C17.6 1.5 20.5 5.4 20.5 11V20L16 22.5V14H13.4V22.5H10.6V14H8V22.5L3.5 20V11C3.5 5.4 6.4 1.5 12 1.5ZM6.5 9.6V11.8H17.5V9.6Z',
  wolf: 'M3 1.5 8.4 6H15.6L21 1.5 21.6 11 17.6 15 14.4 22.5H9.6L6.4 15 2.4 11ZM6.6 10 9.8 12.4 7.4 12.8ZM17.4 10 16.6 12.8 14.2 12.4ZM10.4 18.4H13.6L12 20.6Z',
  split: 'M12 2.5A4.5 4.5 0 1 1 11.9 2.5ZM5.6 13A4.6 4.6 0 1 1 5.5 13ZM18.4 13A4.6 4.6 0 1 1 18.3 13ZM10.8 11.4H13.2V13.4L16 15.6 14.6 17.4 12 15.4 9.4 17.4 8 15.6 10.8 13.4Z',
  boot: 'M7 1.5H14.5V12.5C17 14.4 21.5 14.6 21.5 19V20H6ZM5.6 21H21.6V23H5.6Z',
  crowd: 'M12 2A3.6 3.6 0 1 1 11.9 2ZM5 6.4A2.9 2.9 0 1 1 4.9 6.4ZM19 6.4A2.9 2.9 0 1 1 18.9 6.4ZM7.4 21.5V13C7.4 11 9 10 12 10 15 10 16.6 11 16.6 13V21.5ZM1 21.5V15.6C1 13.8 2.6 13 5.6 13V21.5ZM23 21.5V15.6C23 13.8 21.4 13 18.4 13V21.5Z',
  wart: 'M12 3C18 3 22 7.4 22 13H17.4C16.6 11.6 15.4 11 14.4 11.6V20C14.4 23 9.6 23 9.6 20V11.6C8.6 11 7.4 11.6 6.6 13H2C2 7.4 6 3 12 3ZM8 6A1.6 1.6 0 1 0 8.1 6ZM14 5A1.4 1.4 0 1 0 14.1 5ZM17.6 8A1.2 1.2 0 1 0 17.7 8Z',
  brew: 'M8.6 1.5H15.4V4H14.4V8.4C18.4 9.6 20.6 12.6 20.6 16 20.6 20 17.4 22.6 12 22.6 6.6 22.6 3.4 20 3.4 16 3.4 12.6 5.6 9.6 9.6 8.4V4H8.6ZM6.2 16H17.8C17.6 13.4 15.4 11.4 12 11.2 8.6 11.4 6.4 13.4 6.2 16Z',
};

/** Which sign each powerup wears. */
export const SIGN_OF: Record<string, keyof typeof SIGNS> = {
  tubthumping: 'fist', combinedArms: 'swords', holdStandard: 'banner', felineGrace: 'claw', silvershot: 'arrow', unerring: 'target', gallowsworn: 'coffin', horde: 'crowd', overwhelmHex: 'hex',
  gargantuanZeal: 'flame', mossblood: 'drop', rowdyRegrowth: 'heart', diggyHole: 'pick', aleHearty: 'mug', stallWarts: 'wart', seeingRed: 'eye', firstBlood: 'drops', berserk: 'axe', glamour: 'mask', changeling: 'moth', whimsy: 'wing',
  shieldDrill: 'shield', dreamwork: 'swords', martyrsZeal: 'flame', cripplingShots: 'arrow', barrage: 'arrows', hexingShots: 'hex', sevenfold: 'skull', witness: 'eye', wagesOfVirtue: 'scales', throwingAxes: 'axe', opening: 'claw', thrillHunt: 'wolf',
  anointed: 'cross', duel: 'sword', triumphantZeal: 'crown', forestFriends: 'tree', trueForm: 'up', entsVisage: 'mask', mitosis: 'split', livingCircuit: 'bolt', crackExploits: 'pick', dineInHell: 'flame', sentinelRunes: 'rune', sunder: 'hammer',
  rSelected: 'crowd', dogpile: 'boot', cripplingHex: 'hex', hemomancy: 'drop', explosion: 'star', saintbane: 'coffin', bolstering: 'up', mercy: 'heart', holyConstructs: 'helm', onTheHunt: 'wolf', shadowsEmbrace: 'moth', huntersZeal: 'horn',
  warDrums: 'drum', graveVigor: 'skull', finalHex: 'eye', stormRods: 'bolt', spellEcho: 'split', vulnerability: 'hex',
  kindredBlades: 'swords', masterwork: 'hammer', upperHand: 'fist', mixedCompany: 'crowd', arcaneChoir: 'star', shieldAndSpear: 'shield', giantSlayers: 'sword', menagerie: 'wolf', noLossTooSmall: 'skull', fervor: 'flame', contagiousZeal: 'torch',
  malediction: 'hex', spreadingCurse: 'brew', chainReaction: 'link', lastStand: 'banner', overflow: 'brew', openWounds: 'claw', passTheTorch: 'torch', focusFire: 'target', inStep: 'boot',
};

const RACE_FIELD: Record<string, string> = { human: '#8c3a2c', elf: '#a9a48c', goblin: '#8c9430', troll: '#3f7f98', dwarf: '#b0602a', orc: '#4f7a34', fae: '#8f5fc0' };

const FRAMES: Record<string, (r: number) => THREE.Shape> = {
  race: (r) => new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false) as THREE.Shape,
  class: (r) => new THREE.Shape(Array.from({ length: 8 }, (_, i) => new THREE.Vector2(Math.cos((i + 0.5) * Math.PI / 4), Math.sin((i + 0.5) * Math.PI / 4)).multiplyScalar(r * 1.05))),
  synergy: (r) => new THREE.Shape(Array.from({ length: 16 }, (_, i) => new THREE.Vector2(Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)).multiplyScalar(r * (i % 2 ? 0.86 : 1.06)))),
};

/** Metal that has been handled for a long time. */
function metal(tint: string, metalness: number, roughness: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: tint, metalness, roughness });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 here;').replace('#include <begin_vertex>', '#include <begin_vertex>\nhere = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 here; ${NOISE}`)
      .replace('#include <map_fragment>', 'float worn = fbm(here.xy * 3.1 + here.z * 4.); diffuseColor.rgb *= .45 + 1.1 * worn; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .022, .018), smoothstep(.5, .72, fbm(here.xy * 6. + 8.)) * .75);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + (fbm(here.xy * 9.) - .5) * .7, .15, 1.);')
      .replace('#include <normal_fragment_maps>', 'vec2 dent = vec2(fbm3(here.xy * 7.) - fbm3(here.xy * 7. + vec2(.12, 0.)), fbm3(here.xy * 7.) - fbm3(here.xy * 7. + vec2(0., .12))); normal = normalize(normal + vec3(dent * .45, 0.));');
  };
  return m;
}

/** Draws one emblem on a square canvas, clear outside its frame. */
export async function emblem(studio: Studio, id: string, size: number): Promise<HTMLCanvasElement> {
  const power = POWERS[id]!;
  const world = new World(studio, 'decay', false, await studio.borrow('decay', false));
  for (const name of ['sky', 'ground']) world.scene.getObjectByName(name)!.visible = false;
  world.scene.fog = null;
  world.scene.background = new THREE.Color('#000000');
  world.key.position.set(-4, 6, 7);
  world.key.intensity = 16;
  world.back.intensity = 0;
  world.riftLight.intensity = 0;
  const field = power.kind === 'race' ? RACE_FIELD[power.for!]! : power.kind === 'class' ? CREST[power.for!]! : '#6d4a96';
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.z = z;
    mesh.castShadow = mesh.receiveShadow = true;
    world.scene.add(mesh);
  };
  const outline = FRAMES[power.kind]!;
  const rim = outline(1);
  rim.holes.push(outline(0.8));
  add(new THREE.ExtrudeGeometry(rim, { depth: 0.12, bevelThickness: 0.05, bevelSize: 0.045, bevelSegments: 4, curveSegments: 48 }), metal('#6d6660', 0.95, 0.42), 0);
  add(new THREE.ExtrudeGeometry(outline(0.84), { depth: 0.02, bevelEnabled: false, curveSegments: 48 }), metal(new THREE.Color(field).multiplyScalar(0.2).getStyle(), 0.25, 0.4), 0);
  const { paths } = new SVGLoader().parse(`<svg><path fill-rule="evenodd" d="${SIGNS[SIGN_OF[id]!]}"/></svg>`);
  const sign = new THREE.ExtrudeGeometry(paths.flatMap((p) => SVGLoader.createShapes(p)), { depth: 1.7, bevelThickness: 0.7, bevelSize: 0.35, bevelSegments: 3, curveSegments: 10 });
  sign.translate(-12, -12, 0).scale(0.052, -0.052, 0.052);
  // Turned over to read the right way up, so its faces need turning back.
  const index = sign.index;
  const p = sign.attributes.position!;
  if (!index) for (let i = 0; i < p.count; i += 3) for (const a of Object.values(sign.attributes) as THREE.BufferAttribute[]) for (let k = 0; k < a.itemSize; k++) {
    const t = a.getComponent(i, k);
    a.setComponent(i, k, a.getComponent(i + 1, k));
    a.setComponent(i + 1, k, t);
  }
  sign.computeVertexNormals();
  add(sign, metal('#e0c48c', 0.9, 0.34), 0.05);
  world.camera.position.set(0, 0, 4.75);
  world.camera.lookAt(0, 0, 0);
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const ctx = out.getContext('2d')!;
  world.resize(size, size);
  world.camera.updateProjectionMatrix();
  world.camera.updateMatrixWorld();
  world.render(1, { jolt: 0, hush: 0 }, ctx, size, size);
  // Everything outside the frame is cut away.
  const v = new THREE.Vector3();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.beginPath();
  for (const q of outline(1.02).getPoints(48)) {
    v.set(q.x, q.y, 0.1).project(world.camera);
    ctx.lineTo((v.x * 0.5 + 0.5) * size, (0.5 - v.y * 0.5) * size);
  }
  ctx.fill();
  world.dispose();
  return out;
}
