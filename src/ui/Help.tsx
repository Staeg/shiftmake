import { STAT_ICONS, type StatIconId } from '../art/icons.ts';
import { graphics, setGraphics, useRound, type Graphics } from './live.tsx';
import { Modal, StatIcon, StatText } from './parts.tsx';

const CHOICES: Record<Graphics, string> = { auto: 'Automatic', high: 'High', low: 'Low', still: 'Still pictures' };

export function GraphicsSetting() {
  useRound();
  return (
    <label class="setting">
      Graphics
      <select value={graphics()} onChange={(e) => setGraphics(e.currentTarget.value as Graphics)}>
        {(Object.keys(CHOICES) as Graphics[]).map((id) => <option key={id} value={id}>{CHOICES[id]}</option>)}
      </select>
    </label>
  );
}

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="How to play" onClose={onClose} wide>
      <div class="help">
        <section>
          <h3>The goal</h3>
          <p>Each cycle, Rifts open. Drag Units in to beat the Guardians, and drag them off to take them back. Click anyone, friend or foe, to see what they do. Winning pays victory points (VP) equal to the Rift's tier. You have 10 cycles.</p>
        </section>
        <section>
          <h3>The rule that shapes everything</h3>
          <p>A party can never contain two Units of the same race, or two of the same class. An Elven Archer cannot join another Elf or another Archer.</p>
          <p>Every Unit can fight once per cycle, so the fewer you need to win one Rift, the more you have left for the others.</p>
        </section>
        <section>
          <h3>Growing stronger</h3>
          <p>Draft once each cycle. You choose 1 of 3 Units, then 1 of 3 powerups: one for a race, one for a class, and one synergy that affects how your party works together.</p>
          <p>A new race joins you at cycles 3 and 7.</p>
        </section>
        <section>
          <h3>Stats</h3>
          <ul class="legend">
            {(Object.keys(STAT_ICONS) as StatIconId[]).map((id) => <li key={id}><StatIcon id={id} /> {STAT_ICONS[id].tip}</li>)}
          </ul>
        </section>
        <section>
          <h3>How battles work</h3>
          <p>Battles play out on their own. <StatText text="Units fill their readiness by their rate each beat, and act at 100." /></p>
          <p><StatText text="Attackers pick targets at random, weighted by Size. A Size 6 Knight is hit three times as often as a Size 2 Archer, which is how it protects its friends." /></p>
          <p>Zeal and Hex are stacks. They do nothing alone: your powerups decide what they do.</p>
        </section>
        <section>
          <h3>Contests</h3>
          <p>In a Contest, Rifts stay open. Win one and your party stays to hold it, earning its VP every cycle until your rival drives them out. There are always four Rifts. After cycles 2, 4 and 6 the weakest one closes, everyone in it goes home, and a stronger one opens. If you both beat the Guardians in the same cycle, your parties fight each other.</p>
        </section>
        <section>
          <h3>Graphics</h3>
          <p>Choose Low if the game stutters, or Still pictures if battles do not show.</p>
          <GraphicsSetting />
        </section>
      </div>
    </Modal>
  );
}
