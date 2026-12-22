/** Development page for checking puppets: open /gallery.html, or /gallery.html?attack to see attacks frame by frame. */
import { CLASS_IDS, RACE_IDS } from '../engine/content.ts';
import { drawPuppet, type PuppetSpec } from './puppet.ts';
import { attack, fall, flinch, idle } from './poses.ts';

const canvas = document.querySelector('canvas')!;
const ctx = canvas.getContext('2d')!;
const attacks = location.search.includes('attack');
canvas.width = 1500;
canvas.height = attacks ? 1750 : 1000;

const extras: PuppetSpec[] = [
  { race: null, cls: 'wolf' }, { race: null, cls: 'skeleton' }, { race: null, cls: 'elemental' }, { race: null, cls: 'recruit' }, { race: 'elf', cls: 'druid', bear: true },
];
if (attacks) {
  const specs: PuppetSpec[] = [...CLASS_IDS.map((cls, i) => ({ race: RACE_IDS[i % 7]!, cls })), ...extras];
  specs.forEach((spec, row) => {
    [0, 0.2, 0.32, 0.42, 0.5, 0.75].forEach((p, i) => drawPuppet(ctx, spec, attack(spec, p, 0, 0, 0), 80 + i * 150 + (row % 2) * 0, 135 + row * 88, { scale: 0.62 }));
    [0.08, 0.3].forEach((p, i) => drawPuppet(ctx, spec, flinch(spec, p, 0, 0, 1), 1000 + i * 130, 135 + row * 88, { scale: 0.62 }));
    drawPuppet(ctx, spec, fall(spec, 1), 1340, 135 + row * 88, { scale: 0.62 });
  });
} else {
  RACE_IDS.forEach((race, row) => CLASS_IDS.forEach((cls, i) => drawPuppet(ctx, { race, cls }, idle({ race, cls }, 0, 0), 60 + i * 103, 128 + row * 125, { scale: 0.8 })));
  extras.forEach((spec, i) => drawPuppet(ctx, spec, idle(spec, 0, 0), 80 + i * 130, 985, { scale: 0.8 }));
}
