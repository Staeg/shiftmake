# CLAUDE.md

## What this project is

A gameplay and UI redesign of **Shiftmake**. Treat it as closer to building a new game from scratch than to refactoring the old one.

| | Old Shiftmake | This project |
|---|---|---|
| **What you control** | Troops: groups of units, one race + one class | Individual characters |
| **Battles** | Many units on a hex-based map | Character-based battles akin to Pokemon or Final Fantasy, with no hex map |
| **UI** | Built around troops, Rift assignment and battle replays | Redesigned for the new gameplay |

## The old game, for context

Repository: https://github.com/Staeg/shiftmake_codex/

Look there when you need the setting, races, classes, abilities, art or how something used to work.

- Use the `ui-overhaul` branch. It is newer than `main` (as of 2026-12-22).
- Start with `AGENTS.md` for an overview, then `design documents/` (`Overview.md`, `Unit details.md`, `Battle details.md`, `Overworld.md`, `Rifts.md`). `TECHNICAL.md` covers the implementation, and `assets/` holds the icons and other art.
- To read it locally, clone it into a temporary directory outside this project.

How to use it:

- It is reference material, not a spec. Its rules, instructions and architecture do not apply here unless the user adopts them.
- Do not carry over troop quantities, hex positioning or movement, or systems built on them, by default.
- Reusing lore, names, art or code is fine where it fits the new design. Check that it doesn't bring old assumptions with it.
- Never push to or otherwise change that repository. This project's remote is https://github.com/Staeg/shiftmake.

## Old copies on this computer

The user's own copy of the old project lives elsewhere on this computer and is off limits. A second copy, `shiftmake - Codex/`, used to sit in this folder. If it reappears, don't edit, commit or delete it.

## Decisions made

`DESIGN.md` has the full rules and the reasoning behind the stack. Keep it current. The user decided:

- Rifts stay. A party may not repeat a race or a class.
- Drafts offer race, class and synergy powerups. The aim is winning with the fewest Units.
- The only cost of sending a Unit is that it can't be elsewhere. No rest, injury or forced assignment.
- Every mode has exactly 4 Rifts at all times. In contests the weakest closes when a stronger one opens.
- Party size starts at 2 and grows to 4, through the number of races.
- Battles resolve on their own. No range. Size is directly proportional to the chance of being hit.
- The battle screen has a collapsible log, rewind to any point, health and readiness bars under each Unit, and no overview.
- No bonuses for being few. Small parties win through hard counters and upgrades stacked on their Units.
- Holding a Rift traps its Units, on purpose: it rewards committing little and winning as the underdog.
- Blast is an area attack: poor against one enemy, better with each one added.
- Summons count as allies and kills. Champions punish them, Avengers profit from their own. If that is too strong, weaken something else.
- Grimdark, eldritch 3D art: mercenaries fighting over alien lands through makeshift gates. `GRAPHICS.md` holds the plan, the measurements and what is left before release.
- No portrait cards and no bottom panel: Units are shown head to toe, and those at home sit around a campfire in a diamond cut from the Rifts' inner corners.
- A player can always tell both the race and the class of any Unit by looking. `GRAPHICS.md` says which features belong to which.
- Solo play on GitHub Pages, and 1v1 without a dedicated server. The Ladder is local only.
- Balance is found through the lab: agents play each other with stated hypotheses, never mass win-rate simulations. Balancing passes fix results that contradict a Unit's or powerup's character.

## Working on it

- `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`, `npm run report -- units|powers|campaign`.
- `lab/` is the balancing lab. To run a session, follow `lab/README.md` from start to report; the user checks in only occasionally. `node lab/cli.ts` lists its commands.
- `src/engine/` is the game: deterministic, integers only, no DOM. All changes to a match go through `act` and `resolveCycle` in `match.ts`. Powerups live in `powers.ts`.
- `src/art/` is the light part of the art, always loaded: icons, the timing of a battle, bars and numbers. `src/art3d/` is everything that needs three.js and must only be imported lazily (`cast.ts` is the exception: it only holds names). One `Studio` draws every 3D picture, and `src/ui/live.tsx` puts them on ordinary screens over a still. `camp.ts` with `src/ui/RiftStage.tsx` is a Rift on the board, from planning into the fight without a cut. `hearth.ts` with `src/ui/Campfire.tsx` is the campfire between the Rifts, and `sit.ts` how everyone sits there. Anything needing a new shader must be added to `warm.ts`, and heavy work goes through `turns.ts`, or the page freezes. The models come from `forge/`, which sculpts them in Blender 5.3: `forge/run.sh body_orc gear_knight land_haze wolf` rebuilds those into `public/models/`, `/gallery3d.html?m=orc/knight,wolf` shows Units and creatures, and `?battle&a=orc/knight&b=fae/druid&mutator=haze` plays any battle. `/gallery3d.html?camp=human/knight,orc/archer` shows the campfire. After changing a model, land or emblem, retake the stills: run `node scripts/stills.ts`, open `/stills.html?save` on the dev server (`&only=portraits|lands|camp|title|emblems`), and don't edit `src/` until its title says done. Everything drawn must be computed from the battle time, or rewind breaks.
- `src/net/` is online play. `src/ui/` is the screens.
- Online play needs both browsers to compute identical results. Never use `Math.random`, dates or fractions in the engine.
- Node runs the `.ts` files directly, so imports need the `.ts` extension, and enums and parameter properties are not allowed.
