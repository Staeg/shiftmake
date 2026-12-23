# Shiftmake design

## Core loop

A match lasts 10 cycles. Each cycle:

1. **Draft.** Once per cycle, take 1 of 3 Units and 1 of 3 powerups (one race, one class, one synergy). One side can be rerolled once. The cycle cannot end until the draft is done, but the player can switch between the draft and the Rifts.
2. **Send.** Drag Units onto Rifts, and off them to take them back. A party may not repeat a race or a class. There is no minimum and no injury or rest: the only cost of sending a Unit is that it can't be elsewhere this cycle.
3. **Fight.** Battles resolve on their own. The player predicts, then watches: every battle plays at 4x inside its Rift on the main screen, starting from exactly where its Units were placed. Clicking one opens the full battle screen with its log and rewind.

The skill is winning each Rift with as few Units as possible. Guardians obey the same no-overlap rule.

Players start with 2 races and gain a third at cycle 3 and a fourth at cycle 7. The number of races is the ceiling on party size.

## Modes

| Mode | Rules |
|---|---|
| Campaign | Beat wild Guardians, score VP |
| Ladder | Campaign, but your own past winning parties return as Guardians. Stored locally only |
| Contest | Against an AI. Rifts stay open, and whoever holds one earns its VP each cycle. The weakest closes when a stronger one opens |
| Play a friend | Contest rules, two browsers connected directly |

## Battle

- Stats: health, damage, rate, armor, Size. There is no range or position.
- Every beat a Unit gains readiness equal to its rate, and acts at 100.
- An attack deals damage minus armor, at least 1.
- A target is picked at random, weighted by **Size**. Double the Size means hit twice as often. Taunts, duels and hidden Units are the exceptions.
- At most 8 fighters a side, summons included. From beat 250 exhaustion sets in. If everyone falls, the attack fails.
- **Zeal and Hex** are stacks that do nothing alone. Powerups give them meaning, which makes them the glue for synergies.
- All maths is on integers from a seed, so the same input always gives the same battle.

## Interface

- Stats appear as icons, never as words, with a short explanation on hover. This covers rules text, the log and the battle canvas. Rules text in the engine keeps the words, and `StatText` swaps them.
- Clicking a Unit only inspects it. Assignment is by dragging, with mouse or touch.
- Units sent to a Rift stand inside it, across from the enemy, on the same ground the fight will use. Everyone else sits around a campfire in the middle of the board. The fire sits in a diamond cut out of the four Rifts' inner corners, so it takes little room from them. Fighters are always framed clear of the cut. A Unit is dragged from the fire to a Rift and back. Its seat stays empty while it is away, and seats only change when the company grows.
- Units are always shown from head to toe, never as cards or portraits. In a draft and the race choice they stand on the page and move.
- Friend or foe, a clicked Unit is described in the same panel on the right. Never in a popup.
- Every mode has exactly four Rifts at all times. A contest starts with four of tier 1. At cycles 3, 5 and 7 a Rift of tier 2, 3 and 4 takes the place of the weakest one, and of equals the first on the board. The board marks that Rift a cycle ahead. It still pays in its last cycle, then its Units go home.
- Nothing scrolls on a computer from 1280x600 up. On phones the Rifts scroll.
- The interface doesn't tell the player what to do where the picture already does: no headings over the draft, no enemy names or numbers on Rifts.
- Whatever is loading says so, over a still picture where there is one. Never an empty screen.
- Essence is internal to the engine (2 gained per cycle, 2 spent per draft) and never shown.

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

- **Balance.** Worked on in the lab: agents play predicted, explained matches against each other. [lab/README.md](lab/README.md) has the method, [lab/EXPECTATIONS.md](lab/EXPECTATIONS.md) the yardstick, [lab/QUESTIONS.md](lab/QUESTIONS.md) what is open. `npm run report` still gives rough win rates.
- The Contest AI plans its parties but drafts at random.

## Technology

| Need | Choice | Why |
|---|---|---|
| Host on GitHub Pages | Static Vite build, relative paths | Nothing to run |
| 1v1 without a server | WebRTC through PeerJS | A free public broker introduces the players, then they talk directly. The broker is a third party, and strict networks can block direct connections |
| Fairness | Both browsers simulate. Plans are exchanged as a hash, then revealed | Neither side can see the other's plan first |
| Rewind | The engine records a snapshot per scene, and drawing is a pure function of time | Any moment can be drawn directly |
| Art | Characters sculpted by scripts in Blender (`forge/`), drawn with three.js (`src/art3d/`) | See `GRAPHICS.md`. One body per race and one outfit per class, so both can always be recognised. Stills taken from the same models (`public/stills/`) fill in while 3D loads and replace it where there is none |
| UI | Preact | Small, and familiar component code |
