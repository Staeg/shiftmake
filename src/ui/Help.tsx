import { Modal } from './parts.tsx';

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="How to play" onClose={onClose} wide>
      <div class="help">
        <section>
          <h3>The goal</h3>
          <p>Each cycle, Rifts open. Send Units in to beat the Guardians. Winning pays victory points (VP) equal to the Rift's tier. You have 10 cycles.</p>
        </section>
        <section>
          <h3>The rule that shapes everything</h3>
          <p>A party can never contain two Units of the same race, or two of the same class. An Elven Archer cannot join another Elf or another Archer.</p>
          <p>Every Unit can fight once per cycle, so the fewer you need to win one Rift, the more you have left for the others.</p>
        </section>
        <section>
          <h3>Growing stronger</h3>
          <p>Spend 2 Essence to draft. You choose 1 of 3 Units, then 1 of 3 powerups: one for a race, one for a class, and one synergy that affects how your party works together.</p>
          <p>A new race joins you at cycles 3 and 7.</p>
        </section>
        <section>
          <h3>How battles work</h3>
          <p>Battles play out on their own. Units fill their readiness by their rate each beat, and act at 100.</p>
          <p>Attackers pick targets at random, weighted by Size. A Size 6 Knight is hit three times as often as a Size 2 Archer, which is how it protects its friends.</p>
          <p>Zeal and Hex are stacks. They do nothing alone: your powerups decide what they do.</p>
        </section>
        <section>
          <h3>Contests</h3>
          <p>In a Contest, Rifts stay open. Win one and your party stays to hold it, earning its VP every cycle until your rival drives them out. If you both beat the Guardians in the same cycle, your parties fight each other.</p>
        </section>
      </div>
    </Modal>
  );
}
