# Session 001 (2026-12-22)

Seven Contest matches between two blind agents each, 270 predicted battles, 606 hypotheses, 53 deliberately worse decisions, 35 staged bouts. No mass simulation.

| Matches | Rules |
|---|---|
| m1 to m4 | As in commit `de9141b` |
| m5, m6 | After pass 1 |
| m7 | After pass 2, the current rules |

The players' predictions are worth trusting: they expected to win 49% of battles and won 49%. When they said 75% or more they won 41 of 44, and at 34% or less, 2 of 77.

> **Partly reversed in [session 002](../002/REPORT.md).** Champions and Avengers count summons again, and Against the Odds, Odd Couple and Forsaken are gone.

## Most surprising findings

1. **Sunder did more to Units without armor than to tanks.** Armor could go below zero without limit, so -10 a hit was +10 damage for the whole team. In one fight it let in 120 extra damage on a Troll Champion with 1 armor and 18 on a Dwarf Soldier with 7. *(P1, m1 and m2)*
2. **A Knight dealt 566 damage without taking a turn.** Dine in Hell struck back 26 times, and each strike carried Sunder. The tank was the top damage dealer. *(C3, m2)*
3. **Support Units were damage dealers who also did a little support.** Across m1 to m4 a Priest dealt 65 and healed 61 a battle. A Shaman dealt 60 and handed out 6.5 damage. *(C2)*
4. **Winning with few Units mostly doesn't work.** In m1 to m4 a smaller party beat a bigger player party about one time in five, or two in five with a powerup for small parties. This is the game's stated aim, so it matters more than any number here. *(M1)*
5. **Bringing summons often helped the enemy.** Dying Wolves, Recruits and Skeletons healed enemy Champions, fed Seeing Red and Chain Reaction, multiplied Spell Echo, and spread Curses. They also strengthened their own Avenger. *(C7)*
6. **Two agents' favourite villain was innocent.** Players blamed Odd Couple, but pairs with it won 8 of 17 against bigger parties. Only with Against the Odds on top did it run away: 8 of 10.
7. **Spell Echo grew twice with the number of enemies**, in targets and in repeats. One Wizard did 1007 damage in 6 turns, and still lost. *(m1)*

**Deliberately worse decisions:** 41 of 53 were as bad as predicted. Only 2 turned out fine: Hold the Standard, passed over for Fervor, healed 120 in one battle, and a party with no front line did better than one with a Militia in front.

## What changed

Each change breaks a listed expectation and has a known cause. "Played" means it came up in a match under the new rule; otherwise only staged bouts and re-fought battles support it.

| What | Before | Now | Why | Checked |
|---|---|---|---|---|
| Priest | 11 damage, Mend 6 | 8 damage, Mend 9 | C2: healed no more than it hit | Played. m5 and m6: deals 37, heals 89 |
| Shaman | 13 damage. Enhance +2 damage, +1 rate | 10 damage. Enhance +3, +2, and also at the start of battle | C2: died after 2 to 4 turns, before it mattered | Played. Grants 13 damage a battle, was 6.5 |
| Valor (Champion) | Any kill | Units only | C2, C7: a damage dealer healed as much as a Priest, by killing summons | Played. 63 healing down to about 25 |
| Conjure (Elementalist) | Every third turn | Every second turn | C7: 0.8 Elementals a battle | Played. 2.7 in m7 |
| Vengeance (Avenger) | Any ally's death | Units only | C6: own Wolves were fuel | Played |
| Sunder | -10 armor a hit, no floor | Destroys all armor, never below 0 | P1, C3 | Staged only |
| Stall Warts | +2 armor a hit, no limit | First 5 hits | R2: a Dwarf Necromancer reached +194 armor | Staged only |
| Spell Echo | Repeats per 2 enemies | One repeat with 2 or more enemies, not on Storm Rods strikes | C8: one Unit did a party's work | First half played, Storm Rods half staged only |
| Spreading Curse | Passes on all Hex, plus 1 | 1 Hex, or 2 if the dead one had any | M4: doubled with each death, up to 358 | Played |
| Arcane Choir | 20 readiness | 12 | M4: four casters took about 2.5 times the turns | Not seen again |
| Against the Odds | +20% per Unit outnumbered | +20% if outnumbered | M4: with Odd Couple, two Units beat four | Staged only. The interim version was played in m6 |
| Throwing Axes | Ranged only after battle start | Ranged from the start | P7: Mixed Company ignored it | Played |
| Gargantuan Zeal | | Text only: works without a Troll | P7: misled both players in m5 | |

### Corrected along the way

- Pass 1 cut Against the Odds to 12% per Unit. m6 showed that was too weak.
- Pass 1 gave the Shaman less damage and a stronger Enhance, which made it worse overall. The cause was timing, so Enhance now also fires at the start.
- Restricting both Vengeance and Witness to Units swung one battle from 39% rival health left to a 100% win. Only Vengeance is restricted now.

## Caution

- Pass 2 has one match behind it. Arcane Choir, Sunder, Stall Warts and the final Against the Odds have none since they changed.
- Averages come from battles the players chose to fight, including deliberately bad ones.
- Agents made fewer deliberately worse decisions than asked, and too many were hopeless solo attacks that taught little.
- The re-fought battles use the same parties under new rules, not the parties people would pick.

## Questions without a clean answer

See [QUESTIONS.md](../../QUESTIONS.md).
