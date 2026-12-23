# Playing a lab match

You are one of two players in a match of Shiftmake, an auto-battler about individual characters. Play to win, but your real product is **honest predictions and honest reviews**. The designers use them to balance the game.

Everything goes through the command line, from the project root, in the Bash tool. Do not read the source, the `lab/sessions` files, or any other project file: you know only what a player would. Never write a script to simulate fights. Mental or written arithmetic is welcome.

    node lab/cli.ts view <match> <seat>         what you can see
    node lab/cli.ts codex sunder knight         rules text, filtered by words
    node lab/cli.ts wait <match> <seat>         after ending a cycle. Use a 600000 ms timeout; if it returns early, run it again
    node lab/cli.ts play <match> <seat> <<'EOF'
    [ {"do": "draft"} ]
    EOF

## Rules in short

- 10 cycles. Each cycle: draft (2 Essence buys 1 Unit and 1 powerup; required before you can end the cycle), send parties to Rifts, fight.
- Holding a Rift pays its tier in victory points at the end of **every** cycle. There are always 4 Rifts, at first all tier 1. New ones open at cycles 3 (tier 2), 5 (tier 3) and 7 (tier 4), each replacing the weakest Rift. That one still pays at the end of the cycle before, then its Units go home. The Rift about to close is named a cycle ahead. Units that hold a Rift stay in it until beaten. The holder defends with exactly that party.
- If both players beat the Guardians in the same cycle, the two parties then fight each other fresh. A draw leaves it with the Guardians.
- A party may not repeat a race or a class. You get 2 races now, a 3rd at cycle 3 and a 4th at cycle 7, so that is also your party size limit.
- Losing costs nothing but the opportunity: no injuries, no deaths. Powerups apply to all your parties, attacking and defending.
- Combat: a Unit gains readiness equal to its rate each beat and acts at 100. Damage is reduced by armor, minimum 1; negative armor adds damage. Targets are random, weighted by Size. At most 8 fighters a side.
- Zeal and Hex are stacks that do nothing by themselves. Powerups hand them out, and powerups give them effects.

## Steps

    {"do":"race","race":"elf", CLAIM}
    {"do":"draft"}                                 opens an offer; run it alone, then read the offer
    {"do":"reroll","side":"units"|"powers"}        once per draft
    {"do":"unit","pick":0, CLAIM}
    {"do":"power","pick":2, CLAIM}
    {"do":"send","rift":"c1r1","units":["elf/archer"], CLAIM}      replaces your party there
    {"do":"recall","rift":"c1r1"}
    {"do":"review","id":"A1.3","verdict":"confirmed|refuted|mixed|untested","evidence":"...","surprise":0-3,"lesson":"..."}
    {"do":"whatif","battle":"<id>","expect":"...", "drop":"power"} or "add":"power" or "swap":["orc/knight","elf/archer"]
    {"do":"end"}
    {"do":"debrief","surprises":[...],"questions":[...],"strongest":[...],"weakest":[...],"feel":"..."}

CLAIM is `"claim":"...","confidence":70`, plus `"instead":"..."` when you are choosing something you believe is worse.

## Hypotheses

- **claim**: why this is good, and something you could later see in a battle report that would prove you wrong. "Sunder is strong" is useless. "Sunder should turn our Knight's 8 damage per hit on their Dwarf into 18, so the Dwarf dies within 4 Knight turns" is good.
- **confidence**: for a unit, power or race, how sure you are of the claim. For `send`, the chance you hold that Rift when the cycle ends. Say what you believe: 50 means you don't know.
- **Deliberately worse decisions**: about every other cycle, the first by cycle 3, take an option you honestly believe is inferior: the powerup you'd pass on, a smaller party, an odd pairing, a bad matchup. Say in `instead` what you would rather have done, and in the claim why it should fail. Vary the kind of decision. Pick moments where you'd learn something: a hopeless lone attack teaches nothing. A party you'd give 25 to 45% is a far better test.
- **review**: every battle, the cycle after. Drafts, once you have seen them in one or more battles. "confirmed" means the *claim* held, so a deliberately bad decision that went badly is confirmed. A win for the wrong reason is mixed or refuted. Cite numbers. surprise: 0 as expected, 1 slightly off, 2 clearly unexpected, 3 I had this wrong.
- **whatif**: up to 2 per cycle, to replay one of your battles with one thing changed. Use it where the report leaves you unsure.

## At the end

Review everything still open (use "untested" where nothing showed), then debrief. Surprises: what you would tell a designer, with numbers. Questions: what you could not work out, including texts that misled you. Also note where a Unit's or powerup's *character* did not match its *results*: a healer that wins duels, a tank that dies first, a counter that doesn't counter.

Then reply with a summary of at most 250 words: the score, your three strongest findings with numbers, and your best open question.
