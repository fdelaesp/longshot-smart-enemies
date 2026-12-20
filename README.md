# Smart Enemies

A [Longshot](https://longshot.magicbean.dev) mod for Ocarina of Time: enemies that learn how you fight and fight back smarter.

## What it does for you

The more you play, the more the monsters adapt to you. If you hide behind your shield, mash the attack button, snipe
from range or lean on bombs, they notice and change how they fight. Each save slot keeps its own record of your style.

- **Enemies that learn.** Your fighting habits (shield, mashing, ranged play, items, sidehops and backflips, counters,
  spin and jump attacks, strafing) are tracked per save slot. Enemy speed adapts live; at the next start, Lizalfos and
  the other smart kinds get behaviour against your style.
- **Pack tactics.** Lizalfos, Moblins, Stalfos, Wolfos and other pack enemies take turns attacking while the rest
  circle around you, instead of waiting in line.
- **Harder as you progress.** Enemy hits grow stronger with every dungeon you finish. No single hit takes more than
  half of your hearts. Only enemies hit harder: rolling rocks, lava and falls do the game's normal damage.
- **Boss item gates.** Some bosses can only be hurt once you hold the right item; side quest rewards (bigger wallet,
  Gold Scale, bigger quiver, Big Poe bottle and others) give you extra damage on certain bosses.
- **Navi hints.** Short Navi lines when you are fighting something you are not equipped for yet.
- **Mini-bosses, drops and spots.** Tougher variants and extra enemies placed in the field and dungeons, with drops
  that reward coming prepared.
- Every feature has its own switch in the mod's settings.

## Requirements

- Longshot v4.1.0 (the PC port's mod loader).
- Your own legal dump of the game. This repository holds no game files: anything built from the game is made on your
  PC from your own copy.

## Install

Copy this folder into your Longshot profile as `profile\mods\smartenemies`, then turn it on in Longshot's mod list.
Or add this repository as a source in Longshot (**Add mods → Manage repositories**) and install **Smart Enemies**.

## Works with

- [Nemesis](https://github.com/fdelaesp/longshot-nemesis): named enemies with a story who hunt you, remember you and
  grow stronger. Smart Enemies' learned damage applies to them too.
- [Side Quest Log](https://github.com/fdelaesp/longshot-side-quest-log): a side quest list in the pause menu. When it
  is on, Smart Enemies hands its quest button over to it and the log also shows the Nemeses page.

## Permissions it asks for

Read the game state, actors, items and pad (`state.read`, `actors.read`, `items.read`, `input.read`); keep its own
data (`storage`); read and add map content (`content.read`, `content.add`); spawn and move enemies (`actors.spawn`,
`actors.write`); set enemy animation speed (`actors.animate`); damage rules (`state.write`); show messages and the
quest window (`ui.hud`, `ui.pausemenu`, `ui.window`, `gfx.world`); take over the pad while its own window is open or a mini-boss intro plays
(`input.write`). Optional: `camera.write` (hides the game's own prompts under a message).

---

## Details

**What it learns.** While you fight (an enemy within 10 m), the mod reads your pad and the game's hit and block
events, and keeps thirteen habits per save slot, as moving averages that fade over about three minutes of fighting:

| Habit | Read from |
|---|---|
| Shield | blocks per second |
| Mashing / missed swings | attack presses per second, and the share that hit nothing |
| Ranged play | the share of your hits dealt by seeds, arrows, hookshot or boomerang |
| Items | the share of your hits dealt by bombs, the hammer or fire |
| Close fighting | time with an enemy within 3 m |
| Hits taken | hits enemies land on you, per second |
| Kills | enemies you finish, per second |
| Dodges | sidehops and backflips (jump while Z-targeting, stick sideways or back) |
| Counters | blocks you answer with a hit within ~0.75 s |
| Spin attacks | the attack button held ~0.7 s, then let go |
| Jump attacks | jump while Z-targeting, stick forward or still |
| Strafing | time Z-targeting with the stick sideways |

From those habits it also names your **play style** (Turtle, Masher, Spinner, Jumper, Duelist, Sniper, Bomber,
Avoider, or Balanced when nothing stands out; it changes only when another style leads by 0.10 for two learning
steps, 40 s of fighting, so it does not flicker) and your **skill tier** (0 to 2, from kills and hits taken, after
5 minutes of fighting; it rises at 0.50 and 0.65 and drops only 0.05 below).

**What changes while you play.** Every 10 s of fighting, the smart enemies' attack speed changes (0.9x, 1.1x, 1.3x or
1.5x): an order-2 Markov chain guesses your next move from your last two (attack, whiff, shield, dodge, jump attack,
spin, ranged hit), and a discounted Thompson-sampling bandit, one per guess, learns which speed lands hits on you.
At skill tier 1 and 2, the smart kinds (Lizalfos, Dinolfos, Wolfos, club Moblins; not the ReDead, whose grab has no source a rule can see) hit you 1.25x and 1.5x as hard (all of them: the copies keep the
game's type name, which is what damage rules see).

**What changes at the next start.** The **Lizalfos** (Spirit Temple), the **Dinolfos**, the **Lizalfos miniboss pair**
(Dodongo's Cavern) and, since v0.4.0, the **Wolfos**, the **club Moblin** and the **ReDead** get their
own copy of the game's behaviour tree, recomposed from those habits: each rule re-points one command at a node the
tree already has. The miniboss pair gets only the first three rules (cowering, taunt, basic attack) until a fight
with it has been tested. The Wolfos, Moblin and ReDead trees have no cowering, taunt or hop: they get the rules for
backing off, circling and walking (and the Wolfos its basic attack: against heavy shields it jumps behind you).

| Your habit | Their tree |
|---|---|
| always | Cowering (backing off scared) becomes its jump attack |
| always / shield | The taunt becomes an attack; a jump attack (over the guard) against shield-heavy players |
| heavy shield | Its basic attack becomes the jump attack too |
| counters | The taunt becomes its quick plain attack, not a slow leap to answer (takes priority over shield) |
| dodges | Its evasive hop becomes a leaping attack that follows your sidehops and backflips |
| mashing, spins or jump attacks | Backing off slowly becomes a leaping attack that punishes your recovery |
| ranged play | Circling becomes running at you |
| strafing | Walking becomes running |

**More enemies when you are good.** At skill tier 1 or 2, open-field maps (Hyrule Field, Lost Woods, Sacred Forest
Meadow, Zora's River, Gerudo Valley, Desert Colossus, Haunted Wasteland, Death Mountain, Graveyard) get 1 or 2 copies
of their own field enemies (Tektites, Peahats, Leevers, Guays, Keese, Wolfos, Lizalfos), 2 m beside the originals:
never more than the map's own, 3 a map and 12 in all at most. Never in dungeons, towns or miniboss rooms. They are
placed as the game's own enemies are, so they work in co-op and come back as the game's do.

**When.** The game builds its actors once, while it starts, so a tree cannot change while you play: the mod learns
during play, and the recomposed trees and the extra enemies take effect at the **next start**. The first time you
enter a map with one of the smart kinds, or an open-field map, the mod notes the placements; from the next start
those are the smart ones. While you play it only changes animation speed and damage (rules): nothing is moved,
spawned or removed.

## Install

In Longshot: **Add mods → Manage repositories**, add this repository's URL, then install **Smart Enemies**. Or:

```
Longshot.exe mod source add https://github.com/fdelaesp/longshot-smart-enemies
Longshot.exe mod install fdelaesp/smartenemies
```

Permissions: read the game state, actors and pad (`state.read`, `actors.read`, `input.read`), keep its own data
(`storage`), read the maps' placements (`content.read`), add the smart enemies (`content.add`), set the smart
enemies' animation speed (`actors.animate`) and **damage rules (`state.write`)**: v0.3 asks for these last two, new;
turning **Adapt while I play** off stops both from being used.

## Nemesis: Rhasgar the Scaled (separate mod, host only)

`nemesis-0.4.0.lsmod`, attached to the [v0.4.0 release](https://github.com/fdelaesp/longshot-smart-enemies/releases/tag/v0.4.0)
(source included), is a second mod, **Smart Enemies: Nemesis** (`fdelaesp/nemesis`). In an open-field map, after 3
maps or more and 5 kills or more since he last came, there is a 35% chance that Rhasgar, a Lizalfos whose tree presses
its advantage, shows up 7 m from you, on dry ground you can see. Each win makes him tougher (your hits on him
x1/(1+0.25 per level), his on you x1+0.15 per level), heals you fully and gives 300 s of hits at 0.75x; the first win
in each map also pays rupees (held to your wallet). Each loss makes him weaker and keeps him out of that map. He
leaves if you run more than 40 m off for 3 minutes, or with the map (a knock-back through an exit takes him away
too). No keys, items, flags or story rewards. It is host only because spawning is not available in a co-op room
yet; Smart Enemies itself stays co-op. While he is out, his damage rules apply to every Lizalfos (open fields have
none of their own). **Always (test)** makes him appear in every field map. Permissions: `state.read`,
`state.write`, `actors.read`, `actors.spawn`, `storage`, `content.add`, `ui.hud`.

Tested in the game: he appeared on dry ground, fought (turning, circling, attacking), was beaten, died as the game's
own Lizalfos do, and the first win paid 50 rupees, levelled him up and lowered the next hits (4 to 3). With
**Always (test)** he came back after each win: three wins in a row, levels 0 to 3, each time tougher (the same hits
took 3, then 3, then 4 to bring him down), paid only the first time. When he beat Link, he left and the loss was
recorded. Not tested: his effect on a loss at a level above 0, his return being barred from a map he won in.

Since Smart Enemies v0.7.5, when both mods are on, Rhasgar speaks in the game's text box when he shows up (a first
line, then two others in turn) and once more when he falls; Smart Enemies only reads his type, the Nemesis mod is not
changed. Seen in a test run.

## Optional: Smart Stalfos (built on your PC)

The Stalfos' behaviour tree is in the game's shared AI pack, which the mod API cannot copy. `tools/stalfos_layer.py`
builds a local RomFS mod from **your own** game dump, re-pointing Stalfos commands at their own nodes (2 bytes each;
nothing from the game is in this repository). It reads the style Smart Enemies learned (the newest settings file it
finds under the profile and `%APPDATA%/Longshot`, or `--style`) and applies the same patterns: the taunt becomes its
triple attack (a jump attack against shields, a quick single swing against counters); heavy shield makes its basic attack a jump
attack; dodges make its back step a jump attack; mashing, spins or jump attacks make it step back instead of waiting;
ranged play makes it run in instead of circling.

```
pip install zstandard
python tools/stalfos_layer.py --dump <your dump>/romfs --out <Longshot profile>/mods/SmartStalfos
python tools/stalfos_layer.py --check   # the rules, without a dump
```

The layer is a file: it follows your play only when you **run the script again** (between sessions, now and then).
Add it as a local mod in the profile's `profile.json`: `{"id": "local/SmartStalfos", "path": "mods/SmartStalfos",
"on": true}`. It replaces the whole shared AI pack: it conflicts with any other mod that replaces
`Pack/AI.Global.Product.111.pack.zs`. Delete the folder to undo.

## Optional: the Quest Log in the game's own look (built on your PC)

The Quest Log page (pause menu, System, Quest Log) is laid out like the game's Collection page: the chosen entry on
the left (its item large, its name, the swirl rule, the text), the entries as slots on a carved wooden column on the
right; up/down (d-pad or stick) choose, B goes back to the menu. Its pictures and the serif title lettering are
the game's own, so they are not in this repository: `tools/ui_textures.py` makes them from **your own** dump into the
mod's `tex/` folder (the menu backgrounds, rule, slot and marks from `UI/Layout2Archive/Common...bntx.zs`, the titles
drawn in the game's title font from `Font2/Scalable`). The same pictures give the warnings the game's own talk
window (its swirl-ended glass and the speaker's name plate). Without them the page and the window keep the same
layout in plain colours. The message text is drawn in the game's talk-window face (a message with numbers in it stays in the menu
font). While a message shows, the game's HUD and its prompts are hidden as the game does while someone talks: that
needs the optional permission `camera.write` (switch it on in the Mods tab; without it, a prompt such as "Talk" can
show over the window).

```
pip install zstandard texture2ddecoder pillow numpy
python tools/ui_textures.py <your dump>/romfs     # run it in the installed mod's folder: writes tex/
```


| Setting | Default | What it does |
|---|---|---|
| Smart Lizalfos | on | Off leaves the game's own AI alone (next start). |
| Learn my habits | on | Remember how you fight, per save slot. |
| Learned style (auto) | 0.20/0.30/0.40 | The thirteen habits (0 to 1, "/" between, in the order of the table above), then the style's letter and the tier (`T1`), written while you play. |
| Adapt while I play | on | The live speed and damage changes. |
| More enemies when I'm good | on | The extra open-field enemies (next start). |
| Open-field enemies seen (auto) | empty | Field enemies noted for copying. Empty it to stop. |
| Smart Dinolfos / Wolfos / club Moblin / ReDead places (auto) | empty | Their placements seen so far. |
| Smart Lizalfos places (auto) | empty | Lizalfos placements seen so far. Empty it to stop swapping them. |
| Smart Dodongo's Cavern Lizalfos places (auto) | empty | The same for the miniboss Lizalfos. |
| Smarter drops (0.8.0) | on | Enemies may leave what you need: a heart when you are low (at a third of your hearts or less), ammo you own and are short of, rupees; a rare fairy from tough ones (Iron Knuckles, Stalfos, Lizalfos...). Never from swarms (Keese, Skulltulas) or nemeses. Coming into a dungeon prepared (a potion, fairy or milk in a bottle, every pouch half full) makes these likelier there, and Navi says so; an empty-handed entry gets a potion-shop hint. On top of the game's own drops. |
| Debug log | off | What the mod does, in the mod's log every 10 seconds. |

## Status and limits (honest)

- 0.10.0 (unit-tested, not gametested yet): pack tactics and a difficulty review.
  - Pack: Lizalfos, Dinolfos, Moblins, Stalfos, Wolfos, Stalchildren, Baby Dodongos and Torch Slugs within 10 m of Link close in on him; one attacks at a time (two in a group of four or more), the turn passes every 4 s, and the rest circle him at 4.5 m spread evenly (some behind). A velocity every 2 frames, as Nemesis does (no aggro API); a member just hit keeps its knockback; the "pack" setting turns it off; any error stops it for the session.
  - Difficulty: the skill tier was counted twice for smart enemies (global x1.1/x1.2 and their own x1.25/x1.5); now only their own, x1.15/x1.3. No hit takes more than a third of Link's max life (1 heart at least), which replaces the 2-hearts-while-4-hearts rail. Before: a tier-2 smart enemy killed a 7-heart Link in 2 hits at 3 dungeons, and a 3-heart Link died in 2 ordinary hits. Now hits to die from full (1-heart and 2-heart base hits, up to the smart x1.69): 3 dungeons done at 7 hearts, 4; at 0 dungeons, 3 hearts, 3; at 8 dungeons, 17 hearts, 4 to 6.

- 0.9.1 proven in game (run-083242): with Twinrova's gate open, a hit of 4 on Kotake did 4; once Fire Arrows were held, "boon firearrow on (x1.25)" and the same hit did 5. A boss spawned outside its room that takes no damage at all (Gohma, King Dodongo) cannot show its boon or gate; world.travel offers no boss rooms (only DodongoCavern, GanonCastle, InsideGanonCastle), so King Dodongo's opening and the way out of Ganondorf's tower stay unproven, and the Ganondorf gate stays off.

- 0.9.0: side-quest gates (the user's "all the quests", picked by a research tournament): King Dodongo needs any bottle, Barinade the Silver or Golden Scale, Volvagia a bigger quiver or bomb bag, Morpha Farore's Wind or Double Magic, Twinrova (Kotake, Koume and the fused form) Nayru's Love; Bongo Bongo (Ice Arrows) and the Nabooru Iron Knuckle (Biggoron's Sword) as before. The boss takes no damage until the item is had; any unreadable item name opens the gate; the "gates" setting turns all off; Navi's way out of a shut boss room for each. Ganondorf (Stone of Agony) is written but off until a way out of his tower is proven. Gametested with a test kit that spawns each boss, hits it, grants the item, hits again: Barinade, Volvagia, Morpha and Kotake took 0 then 4 (run-020504, run-021337). King Dodongo: the gate shuts, but a spawned King Dodongo takes no plain damage at all, so its opening could not be shown outside his room. With the Side Quest Log mod on, this mod leaves it the pause-menu button (the menu holds two mods' buttons) and its log names each gate's boss.
- 0.8.1 proven in game: a Dodger style gives "StepJump->jump [dodger]" (run-014157); a drop spawned on a kill, "drop Obj_Heart from Enemy_Lizalfos: made" (run-015654).

- 0.7.24 / 0.8.0 (NOT gametested yet, code only): the learned play style now keeps through reloads, deaths and the game's rotating autosaves (it is kept per playthrough in the profile store too, and the longer-learned copy wins on load); skill (the tier) only moves in windows with a fight in them, so walking about no longer wears a tier down, and it drops only 0.10 below where it rose; "style learned" is said on load. Smarter drops and the preparation bonus as above. Unit tests: 36 passed.

- Tested in the real game (Longshot 4.1.0, unattended test runs, adult Link in Hyrule Field with spawned smart
  enemies, the HarderCombat and NoHandHolding mods on as well):
  - v0.1.0: with the taunt re-pointed at the jump attack, the Lizalfos stopped taunting and attacked (65 jump
    attacks, 60 normal ones, 0 taunts); with a shield-heavy style, all of its attacks were jump attacks.
  - v0.2.0, every rule on at once: no crash; in combat its basic attack played the jump attack (45 times), its taunt
    the plain attack (12), its circling and walking played runs. Dodges, spins, ranged play and strafing were each also run alone: no crash.
  - A rule that re-pointed the taunt at the Lizalfos' step-jump node **crashed the game**; it was dropped, and the
    rules only use attack and run nodes now.
  - Smart Stalfos with every rule on: no crash; its taunt played a plain attack, its back step a jump attack, its
    circling a run.
  - v0.3.0: live speed changes seen on the smart Lizalfos' and Dinolfos' animations (0.9x to 1.5x), damage rules
    taken, no crash; the play-style label and tier tested offline ("hunger games": 8 scripted play styles with +-30%
    noise, each labelled right in at least 9 of 10 seeds, a player switching style relabelled without flicker, an
    expert reaching tier 2 and a novice staying at 0; the bots were written with the classifier, so this shows it
    separates those profiles, not that it reads real players right); an extra Tektite placed 2 m beside Hyrule
    Field's own, fighting and dying like the game's; tier 2 placing two; three smart Dinolfos with every rule on for
    about two minutes, no crash.
  - v0.4.0: smart Wolfos, club Moblins and ReDeads, three of each spawned beside child Link in Hyrule Field with every
    rule on: no crash; the Wolfos circled, taunted and ran, the club Moblins attacked and hit, the ReDeads walked up
    and grabbed (25 grabs; the game's own ReDead, spawned the same way, stayed crouched). One run with every kind at
    once (Lizalfos, Dinolfos, Wolfos, club Moblin, ReDead, Smart Stalfos), the Nemesis and two extra Tektites at
    tier 2: no crash. Tier 2 damage seen: a club Moblin's hit went from 8 to 12 once the rule was on. Extra Tektites
    killed, then Link sent to Kokiri Forest and back: all eight Tektites, both extras among them, were back.
  - v0.5.0 (all runs without a crash): Iron Knuckles (all colours and Nabooru's) get the live speed and tier damage (their
    own tree waits for their room's event; put beside one in the Spirit Temple, it stayed seated, so its fight is not
    watched). Tier 1 damage rule seen on (x1.25). Extra Tektites placed on Death Mountain Trail (a second open map).
    Experimental, off by default: **Mixed enemies in temples**: at tier 1-2, 1-2 Lizalfos, Dinolfos, Wolfos, club
    Moblins or Stalfos placed 2 m beside a temple's own ground enemies (seen placed in the Spirit and Forest Temples,
    no crash; a Lizalfos there hit for 6 instead of 4 at tier 2). Not verified: that a room which opens its doors when
    cleared still does (the test teleports into rooms, which does not start their events). Turn it on at your own risk;
    if a door stays shut, kill the extra enemies too, or turn it off and reload. **Show what it learns**: a short
    note when your style, tier or the enemies' speed changes.
  - v0.7.12: **Shadow Link and Rhasgar use items** (setting "Shadow Link and Rhasgar use items", on): they answer
    your style. Fight with items or from range and they light a bomb just behind you (the game's own bomb, fuse
    and blast; seen hitting Link for half a heart); fight with the sword and they call a fire burst (1 heart, with progress and tier, if you are within 5 m when it goes off, never your last heart). Each is called out first, every
    6 to 10 s for Shadow Link, once a meeting for Rhasgar. No arrows: a mod's arrow only drops to the ground (it
    takes no throw) and the game removes it.
  - v0.7.19: the journal also notes a frozen frame (over 1 s), Link stuck pushing the stick for 20 s, a Navi hint
    held back over 5 minutes, and hitting the 64-rule limit; every hint shown is logged.
  - v0.7.18: **No 3-heart cap**: an enemy hit can now take up to 6 hearts (the cap for any hit), so damage
    keeps pushing you toward heart containers and side quests. The early rail (2 hearts at most while you have 4
    hearts or less) and burns never taking the last heart stay.
  - also in v0.7.18: **Co-op mode** (setting, off by default) for 2-player co-op with Squadala
    (github.com/daurosk/oot-remake-multiplayer, v0.14.2 on Longshot 4.1.0). Tested: the mod and Nemesis load in both
    games of a local co-op session. Squadala shares story flags, not enemies, so co-op mode skips what the mod makes mid-play
    (no Shadow Link meetings; item users fire a burst, not a bomb). Enemies the mod places in maps (extras, Gerudo
    Training Ground minibosses, temple foes) stay: each game places its own, so both players should run the mod with
    the same settings, and the skill-based extras still follow each player's own skill. Each game runs its own copy of the mod for its own Link, so
    the damage caps and the early rail are already per player. Run Nemesis in one game only (turn it off in player 2's
    profile).
  - v0.7.17: journal fixes: every hit on Link is logged (no 3 s limit), and "life at 0 with no hit" fires only on
    the drop to 0, not during the game over after a hit with no source (a false alarm seen in real play).
  - v0.7.16: **A journal for finding glitches**: the mod writes one `[SE-J]` line in the game's log per event (start,
    scene, every hit on Link) and a `[SE-J] GLITCH` line when something looks wrong: one of its enemies stuck in
    one behaviour for over 8 s near Link, a hit above the caps, Link's life at 0 with no hit (the mod's own burn or
    burst), a Shadow Link that could not be made, a caught error, the auto-off. At most one line per kind every 3 s.
  - v0.7.15: **A smart Shadow Link, experimental and off by default** (setting "Smart Shadow Link"): with it on, every Shadow Link meeting spawns a copy of the game's Dark Link whose
    tree answers your habits (only re-points of its own moves): jump attacks get a backflip and a parry, shots and
    items a dash in, spins and mashing a parry. Nothing learned yet: the game's own
    tree. If the copy cannot be made, the game's own Dark Link comes instead. Rhasgar's fire burst now grows with
    his Nemesis level, as his hits do there (x1 at level 1 to x2.5 at level 11), never over 3 hearts (6 since 0.7.18, the cap for any hit); Nemesis 0.5.1
    or later tells Smart Enemies his level (without it, level 1). Seen in the Market: the copy spawns and fights
    with no crash and attacks a little more often. Two re-points that
    froze him in tests were left out (his quick attack and a roll in place of waiting); in the last test he still
    stood still for long stretches, so it ships off. Its counters are not yet seen working: they need real play.
  - v0.7.14: **Stands alone**: made to be played without a damage-doubling mod. Every enemy hit is x1.5 from the
    start and grows +15% for each dungeon done (was +10%), so a late hit is x3.3 at tier 0. The ceilings (3
    hearts, 6 for the strongest), the early rail and the burn's last-heart rule are unchanged. Seen: Gerudo
    thieves 2 1/4 hearts a hit early, 3 (the ceiling) late; 2 while at 4 hearts or less.
  - v0.7.13: **Ceilings that hold with other mods too**: one enemy hit never takes more than 6 hearts (Iron
    Knuckles, bosses), and never more than 3 for the enemies this mod makes harder (its smart kinds, dungeon
    regulars, thieves, white Wolfos, Shadow Link). They apply to the final hit, so a damage mod such as
    HarderCombat2x stacks under them, not over. Seen: Gerudo thieves 3 hearts a hit, 2 while at 3 hearts.
  - v0.7.12: **Enemy damage in hearts, growing with the adventure**: every enemy hit is the game's own, times
    this mod's multiplier for that enemy, times +10% for each dungeon done (stones and medallions, in any order)
    and x1.1 / x1.2 at skill tiers 1 / 2. It never depends on your hearts, so every heart piece you find is a hit
    more you can take. One rail: while you have 4 hearts or less, no single hit takes more than 2 hearts. A burn
    is still half a heart twice and never your last heart. Iron Knuckles keep their own 4-heart axe (no smart
    multiplier). Double Defense halves hits as in the game. The white Wolfos lives 1.5x now (was 1.75x: the
    remake's Wolfos are already tougher). (v0.7.11 tried caps by % of your hearts; dropped: they took away the
    reason to hunt hearts.)
  - v0.6.0 (every run without a crash, adult and child, temples and mini-dungeons):
    - **Learning as vectors**: your attack (sword, ranged, items, spin, jump attack, rushing in) and defense (shield,
      counter, dodge, strafe, kiting away, read from how the distance to the nearest enemy changes) as two vectors.
      A defensive player gets faster enemies, a one-trick player harder hits (live speed capped at x1.6, hits at
      4 hearts). Seen in the log every 10 s.
    - **Harder dungeons** (on by default): enemies hit 1.5x inside dungeons, at most 6 hearts a hit (3 before 0.7.18); seen: Forest
      Temple Stalfos 4 to 6 and 8 to 12. Temple extras are the smart copies.
    - **Bars**: your level (bottom left), Rhasgar's level (bottom right), a health bar over each enemy you fight.
    - **Shadow Link** (the game's Dark Link): at the Temple of Time (Market) once you hold the three stones, when you
      first wake as an adult (0.7.22: off, Nemesis 0.11.17 has that one, in the Temple of Time), and at the foot of Ganon's tower once the five sages are free. Seen spawning and
      fighting (as an adult his hits went 4 to 6). His hits darken your sight for 3 s ("dark arrows": his own
      sword hits, he has no bow).
    - **Mini-dungeons**: Ice Cavern white Wolfos (freezes you, mash A/B; guard stuns it; fire 4x, bombs 2x), Bottom
      of the Well Dead Hand (Deku sticks 2x), Gerudo Training Ground (fighters 1.5x, smart minibosses placed beside
      them, seen placed). Gerudo Fortress thieves hit 1.5x (2 hearts a hit at most, since v0.7.9) and set you on fire (emulated: two
      half-heart ticks, 1 heart in all, never the last heart, never at 2 hearts or less; roll to
      put it out). Not watched in a fight: the white Wolfos and the thieves come with their room's event.
    - **Bosses that need their item** (hard gates, with a warning before the fight and a Quest Log in the pause menu,
      System page): Bongo Bongo is hurt only once you own the ice arrows, Nabooru's Iron Knuckle only with
      Biggoron's Sword equipped. Fails open if the game cannot say. Since v0.7.3 a shut boss can never trap a
      save: after Navi's reminder, if you stay near it for about 25 s she takes you out of the dungeon (Graveyard or
      Desert Colossus; seen working in a test run). You can also turn **Bosses that need their item** off.
    - Messages in the style of the game's text box (strings/en.json; other languages can be added there). Someone
      in town warns you before each gated or special fight (a villager, a Gerudo, a Zora: one of the people on the
      map, the same one for a save) when you walk up to them; Navi hints (never names the item: a vague word on the
      way in, a clearer one after a failed try) in a bubble like her own; the plain answer goes in the Quest Log
      once someone told you or you tried. Once per thing per map, never twice in 40 s.
    - The Quest Log is a button in the pause menu, not the game's own quest log ("Threads of Time", on the minus
      button, with its corner pop-ups): the game's quests are Enum flags,
      which a mod cannot write (only switches and counters), and its "Event Update" pop-up comes only with them.
      Tried for 0.7 (not shipped): `content.patch` added the rows, flags and texts without a fault, but the game's
      flag calls did not find the added step flags, and the pop-up's state lives in a structure a patch cannot
      extend, so the events never advanced. The page is the log.
      Navi speaks silently: the API plays only the mod's own sound files, not the game's.
    - Not possible (the API has no call for it): a fight on horseback; telling an ice arrow from a plain one (tested
      in v0.7.4: plain, fire and ice arrows are all the same `NormalArrow` actor, and a hit only says "arrow"; in
      v0.7.6 the one arrow flag a mod can read, `PlayerStatus.EquipArrow`, stayed empty while each kind was chosen;
      in v0.7.12 every actor made while fire and ice arrows were chosen and shot was logged: only `NormalArrow` and
      the menu's own preview models, no ice or fire effect actor: the effects are files on the arrow, not actors);
      "Shadow Epona": the field horses (Epona, Ingo's, the ranch horses) have life, but a mod's damage and Link's
      arrows do not lower it, a life of 0 is refused ("a defeat is the game's"), and Phantom Ganon's and
      Ganondorf's horses have no life at all. In its place (v0.7.4), **Shadow Link meets you in Hyrule Field** once
      you have Epona, the Water Temple is done and one temple is left (Navi hints at it at Lon Lon Ranch); seen
      spawning, talking and fighting in a test run.
  - **Built, untested in a real playthrough** (these fights start only with their room's event, which a test run
    cannot reach: the room's enemies are not made until you walk the dungeon's own path, and its doors open by
    event, not by a flag a mod can set). Each one fails open: if anything is off (a missing actor, an unknown map,
    an error), no gate and no extra applies, and if the mod ever switches itself off after errors, every gate,
    rule and freeze it set is released. **Please report how they play** (GitHub issues):
    - the Ice Cavern white Wolfos (freeze, guard stun, fire/bombs), the Gerudo Training Ground fighters and smart
      minibosses, the Gerudo Fortress burn;
    - the boss gates in a real fight (Bongo Bongo, Nabooru's Iron Knuckle) and Navi's way out;
    - the Dodongo's Cavern Lizalfos miniboss room and the temple rooms with **Mixed enemies in temples** (off by
      default for that reason).
  - Tried and left out: the spear Moblin (stands waiting), the silver Iron Knuckle (stays seated) and the Stalchild
    (digs back in) never fought when spawned in the test field, smart or the game's own, so their rules could not be
    watched; the Octorok shoots from water and has no melee to re-point.
- Not yet watched: tier 1 damage (tested offline only); the extra enemies in maps other than Hyrule Field (the other
  open fields the test harness reaches, Zora's River as child and adult, have none of the copyable kinds); a fight with the Dodongo's Cavern miniboss (it only appears with its room's event; spawned
  elsewhere, even the unchanged one crashes the game) or with the Spirit Temple Lizalfos; the step-jump rule
  (dodges) and the back-off rule (mashing, spins, jump attacks) ran without a crash but were not seen triggering;
  the learned habits from a real player's pad (the test runs drive the pad by script). If you meet a problem, turn **Smart Lizalfos** off (next start) and open an issue.
- Adding a new node to a tree (a random pick among attacks) crashed the game in testing, so the mod only re-points
  commands at nodes the tree already has.
- The habits are read from the pad with the default layout (Z-target on ZL or L, jump on A, attack learned from
  which button lands hits). A remapped pad can blur dodges, jump attacks and strafing.
- Other enemies: Stalfos' trees live in a shared pack Longshot's API cannot copy; `changeActor` on the Lizalfos is
  refused by Longshot 4.1.0, hence the copy-and-swap. More kinds (Dinolfos, Wolfos, Moblin, ReDead...) need their
  own crash-tested remaps first. Dinolfos are in since v0.3.0; Wolfos, club Moblins and ReDeads since v0.4.0.
- Pushing enemies around at run time was tried and dropped: the game's AI and root motion undo it.

## Develop

```
Longshot.exe mod types .          # the API's types into types/ (not committed)
Longshot.exe mod check . --types  # needs tsgo: npm install --no-save @typescript/native-preview
Longshot.exe mod test .           # the logic tests, headless
Longshot.exe mod run .            # play with it, reloaded on save
```

No game data is in this repository, and none should be: the types `mod types --game` writes and any AI-tree dumps
come from your own game and stay on your PC.

## License

MIT
