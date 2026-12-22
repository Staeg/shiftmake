# Shiftmake design

## Core loop

A match lasts 10 cycles. Each cycle:

1. **Draft.** 2 Essence buys 1 of 3 Units and 1 of 3 powerups (one race, one class, one synergy). One side can be rerolled once.
2. **Send.** Assign Units to Rifts. A party may not repeat a race or a class. There is no minimum and no injury or rest: the only cost of sending a Unit is that it can't be elsewhere this cycle.
3. **Fight.** Battles resolve on their own. The player predicts, then watches.

The skill is winning each Rift with as few Units as possible. Guardians obey the same no-overlap rule.

Players start with 2 races and gain a third at cycle 3 and a fourth at cycle 7. The number of races is the ceiling on party size.

## Modes

| Mode | Rules |
|---|---|
| Campaign | Beat wild Guardians, score VP |
| Ladder | Campaign, but your own past winning parties return as Guardians. Stored locally only |
| Contest | Against an AI. Rifts stay open, and whoever holds one earns its VP each cycle |
| Play a friend | Contest rules, two browsers connected directly |

## Battle

- Stats: health, damage, rate, armor, Size. There is no range or position.
- Every beat a Unit gains readiness equal to its rate, and acts at 100.
- An attack deals damage minus armor, at least 1.
- A target is picked at random, weighted by **Size**. Double the Size means hit twice as often. Taunts, duels and hidden Units are the exceptions.
- At most 8 fighters a side, summons included. From beat 250 exhaustion sets in. If everyone falls, the attack fails.
- **Zeal and Hex** are stacks that do nothing alone. Powerups give them meaning, which makes them the glue for synergies.
- All maths is on integers from a seed, so the same input always gives the same battle.

## What changed from the old game

| Old | New |
|---|---|
| Troop, Type | Unit, Class |
| No race overlap in a Rift | No race **or class** overlap. Upgrades that lifted the rule are gone |
| Quantity, hexes, Move, range, Capacity, roles | Gone |
| Size affects hex capacity | Size is the chance of being hit |
| Effects on adjacent hexes | Effects on random or all allies or enemies |
| Effects per unit in a troop | Rescaled to one character |
| Summoned troops | Summoned fighters: Wolf, Skeleton, Elemental, Recruit |
| Forced assignment | Gone |
| Guided tutorial | A How to play page |

## Not settled

- **Balance.** Numbers are a first pass. `npm run report -- units`, `powers` or `campaign` measures them.
- The Contest AI plans its parties but drafts at random.

## Technology

| Need | Choice | Why |
|---|---|---|
| Host on GitHub Pages | Static Vite build, relative paths | Nothing to run |
| 1v1 without a server | WebRTC through PeerJS | A free public broker introduces the players, then they talk directly. The broker is a third party, and strict networks can block direct connections |
| Fairness | Both browsers simulate. Plans are exchanged as a hash, then revealed | Neither side can see the other's plan first |
| Rewind | The engine records a snapshot per scene, and drawing is a pure function of time | Any moment can be drawn directly |
| Art | Characters drawn in code on Canvas 2D from race and class parts | All 98 combinations and their animations come from one rig |
| UI | Preact | Small, and familiar component code |
