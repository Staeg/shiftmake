# Balancing and design lab

Two agents play real Contest matches against each other. They state what they expect of every decision, then check whether it happened. A pilot (Claude) runs the session, compares the findings with [EXPECTATIONS.md](EXPECTATIONS.md), and makes a balancing pass.

**No brute force.** Nothing here runs a battle many times to measure a win rate. Evidence comes from a few battles, explained in detail: who dealt what, what each powerup contributed, what armor stopped.

## A session, end to end

1. **Prepare.** Make `sessions/<nnn>/`. Read [QUESTIONS.md](QUESTIONS.md) and turn open questions into a different focus for each match.
2. **Play.** `new` a few matches with different seeds. Give each seat its own agent with [PLAYER.md](PLAYER.md), its match, seat and focus. Agents play blind: they don't see the source, other matches or earlier findings.
3. **Collect.** `summary <session>`, then read the surprises, the refuted deliberately-bad decisions, and the debriefs.
4. **Check.** For each suspicion, stage one or two bouts that isolate it (`stage`). Write the expected result first. Work out the arithmetic from the stats before trusting the dice.
5. **Pass.** Change a number or rule only when all three hold:
   - an expectation is broken, by its id;
   - at least two independent pieces of evidence agree: different matches, or a match and the arithmetic;
   - you can say *why* it happens, not only that it does.

   Prefer the smallest change that fixes the reason. Anything short of that becomes a question.
6. **Re-check.** `rerun <session>` fights the recorded battles again under the new numbers. Stage the isolating bouts again. Then play at least one more match. Run `npm test` and `npm run typecheck`.
7. **Report.** `sessions/<nnn>/REPORT.md`: most surprising findings, what changed and why, questions without a clean answer. Move those questions to QUESTIONS.md, and strike the ones that were answered.

## Reading the evidence

- One battle is one roll of the dice. The winner says little; the breakdown says a lot.
- `whatif` and `rerun` keep the seed, but any change shifts every later roll. They are new samples, not controlled experiments.
- "did nothing" means the powerup fitted the party and never fired. Targeting effects such as Honorable Duel leave no trace and are never listed.
- Check agents' retellings against `battles.jsonl` before acting. In session 001 they blamed the wrong powerup, and called one healer better on the strength of its best fights.
- Don't change the engine or the lab while a match is running.
- When both agents misjudge the same thing, suspect the game's text before the game's numbers.
- A deliberately bad decision that worked is worth more than a good one that did.

## Commands

`node lab/cli.ts` lists them. Records live in `sessions/<session>/<match>/`: `A.json` and `B.json` hold hypotheses and reviews, `battles.jsonl` every battle with its inputs and breakdown, `staged.jsonl` the pilot's bouts.
