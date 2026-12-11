# Smart Enemies

A [Longshot](https://longshot.magicbean.dev) mod for Ocarina of Time: enemies that learn how you fight.

**What it learns.** While you fight (an enemy within 10 m), the mod reads your pad and the game's hit and block
events, and keeps nine habits per save slot, as moving averages that fade over about three minutes of fighting:

| Habit | Read from |
|---|---|
| Shield | blocks per second |
| Mashing / missed swings | attack presses per second, and the share that hit nothing |
| Ranged play | the share of your hits dealt by seeds, arrows, bombs, hookshot or boomerang |
| Dodges | sidehops and backflips (jump while Z-targeting, stick sideways or back) |
| Counters | blocks you answer with a hit within ~0.75 s |
| Spin attacks | the attack button held ~0.7 s, then let go |
| Jump attacks | jump while Z-targeting, stick forward or still |
| Strafing | time Z-targeting with the stick sideways |

**What changes.** The **Lizalfos** (Spirit Temple) and the **Lizalfos miniboss pair** (Dodongo's Cavern) get their
own copy of the game's behaviour tree, recomposed from those habits: each rule re-points one command at a node the
tree already has. The miniboss pair gets only the first three rules (cowering, taunt, basic attack) until a fight
with it has been tested.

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

**When.** The game builds its actors once, while it starts, so a tree cannot change while you play: the mod learns
during play and the recomposed tree takes effect at the **next start**. The first time you enter a map with
Lizalfos, the mod notes their placements; from the next start those Lizalfos are the smart ones. Nothing is moved,
spawned, removed or damaged while you play: the run-time part only reads.

## Install

In Longshot: **Add mods → Manage repositories**, add this repository's URL, then install **Smart Enemies**. Or:

```
Longshot.exe mod source add https://github.com/fdelaesp/longshot-smart-enemies
Longshot.exe mod install fdelaesp/smartenemies
```

Permissions: read the game state, actors and pad (`state.read`, `actors.read`, `input.read`), keep its own data
(`storage`), read the maps' placements (`content.read`) and add the smart Lizalfos (`content.add`).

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

## Settings

| Setting | Default | What it does |
|---|---|---|
| Smart Lizalfos | on | Off leaves the game's own AI alone (next start). |
| Learn my habits | on | Remember how you fight, per save slot. |
| Learned style (auto) | 0.20/0.30/0.40 | The nine habits (0 to 1, "/" between, in the order of the table above), written while you play. |
| Smart Lizalfos places (auto) | empty | Lizalfos placements seen so far. Empty it to stop swapping them. |
| Smart Dodongo's Cavern Lizalfos places (auto) | empty | The same for the miniboss Lizalfos. |
| Debug log | off | What the mod does, in the mod's log every 10 seconds. |

## Status and limits (honest)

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
- Not yet watched: a fight with the Dodongo's Cavern miniboss (it only appears with its room's event; spawned
  elsewhere, even the unchanged one crashes the game) or with the Spirit Temple Lizalfos; the step-jump rule
  (dodges) and the back-off rule (mashing, spins, jump attacks) ran without a crash but were not seen triggering;
  the learned habits from a real player's pad (the test runs drive the pad by script). If you meet a problem, turn **Smart Lizalfos** off (next start) and open an issue.
- Adding a new node to a tree (a random pick among attacks) crashed the game in testing, so the mod only re-points
  commands at nodes the tree already has.
- The habits are read from the pad with the default layout (Z-target on ZL or L, jump on A, attack learned from
  which button lands hits). A remapped pad can blur dodges, jump attacks and strafing.
- Other enemies: Stalfos' trees live in a shared pack Longshot's API cannot copy; `changeActor` on the Lizalfos is
  refused by Longshot 4.1.0, hence the copy-and-swap. More kinds (Dinolfos, Wolfos, Moblin, ReDead...) need their
  own crash-tested remaps first.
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
