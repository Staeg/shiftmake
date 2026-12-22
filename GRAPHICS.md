# Graphics overhaul plan

Status: milestone 1 is built and waiting for the user's look on a computer and a phone. Open the game with `?3d` in the address to see it. Measurements are under Milestone 1.

**Goal:** replace the flat cutout art with real-time 3D: lit, detailed, grimdark characters fighting on alien ground, in the direction of Heroes of Might & Magic: Olden Era, Raid: Shadow Legends and Path of Exile 2. It must still load quickly and run well on a phone.

## The look

**A mercenary company that crosses between worlds on gates it built itself, and shouldn't have.**

- **Makeshift gates.** A Rift is held open by scrap pylons, chains, winches, bone and stolen relics. It looks like it could fail at any moment.
- **The Tether.** Every mercenary wears one: a caged, burning shard that keeps them from coming apart in a foreign world. It brightens as readiness builds and dies with its wearer. This one repeated object ties 98 different characters into one company. The readiness bar stays.
- **Worn, not shiny.** Dented plate, patched leather, trophies, straps, wax seals, dried blood. Colour is muted, so magic and the Tether are the brightest things on screen.
- **Eldritch pressure.** The alien lands leak into people: too many eyes, wrong shadows, growths on old armor. Casters show it most.
- **Readable first.** Each class is recognisable from its silhouette alone, and each race from its body and stance, even at the size of a Rift on the main screen.

**The rule everything else gives way to: a player can always tell both the race and the class of any Unit.** Each owns its own half of the figure:

| Race owns | Class owns |
|---|---|
| Face and skin color, always visible | Headgear shape, which never covers the face |
| Ears, tusks, beard, antennae and wings, which push through hats and hoods | Weapon, and whatever is on the back |
| Body, height and stance | One signature color no other class uses |
| Bare hands, wherever the outfit allows | The color of its magic |

Check any change with the gallery: `/gallery3d.html?race=all&cls=knight,wizard` shows a grid, and `&shade` turns everyone into black silhouettes.

| Race | Direction |
|---|---|
| Human | Gaunt, scarred veterans |
| Elf | Tall and too thin, porcelain skin, long swept ears |
| Goblin | Tiny and hunched, enormous ears, yellow-green |
| Troll | Huge, stooped, blue, tusked, with stone breaking through the hide |
| Dwarf | Broad and low, with a braided copper beard over everything |
| Orc | Green, corded muscle, lower tusks, topknot |
| Fae | Slight and violet, antennae, moth wings with eyes on them |

## How it gets made

| Need | Choice | Why |
|---|---|---|
| Characters | Sculpted by scripts in Blender, with fine detail baked into textures | Most of the detail at a fraction of the weight. Fully reproducible, so any change can be re-run across all 98 |
| All 98 combinations | 7 bodies and 14 gear sets, each made once and fitted to each other in the browser (`src/art3d/fit.ts`) | 21 downloads instead of 98, and every Unit wears its class exactly |
| Drawing | three.js on WebGL 2 | Runs on nearly every phone. Real lights, shadows, glow and fog |
| Animation | One set per weapon type, plus each race's own way of moving | An attack is made once and still looks different on a goblin and a troll |
| Rewind | Everything, particles and capes included, is calculated from the battle time | Keeps rewind and scrubbing exact, as now |
| Small Rift battles | One shared 3D renderer for all of them | Browsers limit how many 3D canvases a page may have |

Blender is a tool for making the art. Players never download it, and the game stays a static site on GitHub Pages. The engine, rules and online play are not touched.

### Budgets

These are targets, to be measured from milestone 1 onward.

| | Target |
|---|---|
| Menu usable | 2 s on 4G, before any 3D has loaded |
| First battle | At most 5 MB, downloaded once, in the background during the draft |
| Later battles | Only characters and lands not seen before. Otherwise nothing: battles are computed on the device |
| Whole game | At most 25 MB, each part fetched only when needed, then cached |
| Desktop | 60 fps with 16 fighters |
| Mid-range phone | 60 fps in a normal battle, never below 30 with 16 fighters |
| Character detail | About 15,000 triangles up close, 5,000 on phones and in small battles |

Resolution, shadows and glow step down automatically if a device struggles.

## Milestones

The game stays playable after every one. The old art remains the default until milestone 7.

### 1. One fight at final quality

Three characters chosen to be hard: a **Human Knight** (metal), a **Troll Avenger** (the largest body, bare skin) and a **Goblin Necromancer** (the smallest body, cloth and magic), plus a Skeleton. One alien land and one gate. Full attacks, hits and deaths in the real battle screen, with rewind working.

**Built 2026-12-22.** `?3d` opens a sample battle, `?3d&paper` the same one in the old art, `?3d&crowd` a full field. Any battle whose whole cast is sculpted uses the new art while `?3d` is in the address.

| Measured | Result | Target |
|---|---|---|
| First battle, desktop | 5.1 MB, code included: slightly over | 5 MB |
| First battle, phone | 3.0 MB, code included | 5 MB |
| Menu | Loads nothing new | No 3D before it is usable |
| One frame at 1814x1157, 6 fighters, on an integrated AMD 780M | 12 ms typical, 16 ms for the slowest 5% | 16.7 ms |
| Same with 9 fighters | 13 ms typical, 20 ms for the slowest 5% | 16.7 ms |
| Same at phone size and quality, on that computer | 6 ms | Must be judged on a phone |
| Triangles per character | 12,500 to 21,000, on phones 9,000 to 16,500 | 15,000 and 5,000 |
| Rewinding | Identical pixels forwards and backwards | Exact |

Open points:

- Not yet seen on a real phone.
- 16 fighters have not been measured, only 9. These times come from drawing frames one by one, not from watching a battle play live.
- Phone versions have about three times the triangles planned. Going lower tore the textures, and speed so far depends on pixels rather than triangles.
- Only Decay's land exists, so battles with other mutators are shown there too.
- Nobody transforms or shoots arrows yet: those come with milestones 3 and 5.

This proves the sculpting, gear fitting, lighting, animation and phone speed before anything is multiplied by 98.

**Done when:** it no longer reads as a flash game next to the reference games, and it meets the budgets. If the characters fall short, the approach changes here, not later.

### 2. The seven peoples

All seven bodies with heads, skin, hair and stance, and damage that shows as health drops. 
**Built 2026-12-22.** One face per race instead of several: a race that always has the same face is easier to recognise.

**Done when:** every race is recognisable as a plain black silhouette.

### 3. The fourteen classes

All gear sets and weapons, fitted to all seven bodies. Wolf, Skeleton, Elemental, Recruit and the Druid's Bear, redesigned to match: the Bear keeps its Druid's antlers, and its people's coloring.

**Built 2026-12-22.** All 98, the Recruits of every race and the creatures were inspected in the gallery. Recruits take the race of the Militia who bring them.

**Done when:** all 98 have been inspected in the gallery from several angles, with no gear cutting through bodies, and classes can be told apart at small-Rift size.

### 4. Crunch

- Weight: long wind-ups, fast strikes, a freeze on impact, follow-through.
- Hits land where the weapon does, and the victim reacts to direction and force. Armor sparks, flesh bleeds, bone splinters.
- Several deaths per body type. Killing blows get a brief slow-down and a camera push.
- Weapon trails, footfall dust, capes and chains that swing.
- Idles with character, and entrances through the gate.

Camera moves drop out at high speed, and a reduced-motion setting turns off shake and freezes.

**Built 2026-12-22.** `?3d&sheet=attack` draws a contact sheet of the attacks in a battle, `&sheet=death` the deaths.

**Done when:** you can tell a 5-damage hit from a 40-damage hit with the numbers hidden.

### 5. Magic and powers

Spells for every caster, Blast as a true area attack, arrows that stick. Summons claw their way up out of the ground. Zeal burns on the character and Hex crawls over it. Taunts, veils, charms and healing all become visible. Powerups get effects by family, with unique ones for the most dramatic.

**Built 2026-12-22.** Powerups are colored by theme, such as blood, holy light or curses, rather than each having its own effect. Numbers and the log still say which one it was.

**Done when:** most of a battle can be followed without the log.

### 6. Six alien lands

One for each mutator, showing what it does: Momentum, Haze, Heavy Air, Corrosion, Quakes, Decay. Each has its own sky, ground, light, weather and something vast and wrong on the horizon. The gate stands in every one, patched differently each time. Rifts with no mutator get a neutral land of their own.

**Built 2026-12-22.** Momentum is rust flats under an eye, Haze a drowned mire, Heavy Air slate under a chained mountain, Corrosion acid shallows, Quakes a broken crust over fire, Decay an ash plain. Neutral Rifts get a moor of rune stones.

**Done when:** the mutator can be named from a screenshot.

### 7. Everything around the battle

- Main screen: Rifts as windows into live 3D lands, with their Guardians waiting inside.
- Draft: Units as dramatically lit portraits, turning when inspected. Powerups with painted-style emblems.
- Interface in iron, worn leather and parchment, with new type, stat icons, bars and damage numbers.
- Title screen: the company standing before its gate.

The new art becomes the default and the old code is removed.

**Done when:** no cutout art is left, and every screen works by touch on a phone.

### 8. Polish and release

Loading order, memory, quality levels and long sessions. Fallback for devices without 3D: still portraits and a simplified battle. A last pass over the weakest characters and animations.

**Done when:** all budgets are met on a real phone and the game is live on GitHub Pages.

## Checks along the way

- Each milestone ends with a gallery page and battle captures, reviewed against the references. The weakest results are redone before moving on.
- The user is needed twice: a look at milestone 1, on a computer and a phone, and another before release.

## Risks

- **Faces and hands up close.** Scripted sculpting is strong on armor, monsters, bone and cloth, and weakest on human faces. The designs lean on helms, masks, hoods and hard light, and the camera rarely goes closer than a full body.
- **Matching the references.** Those games had large teams of artists. The aim is their mood, lighting and impact at battle distance, not equal detail in close-ups.
- **Phone speed can't be judged from a computer.** Hence the phone check at milestone 1.

## Left out

Sound. It would add as much crunch as the animation does, but it is a separate project.
