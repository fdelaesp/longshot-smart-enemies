# Smart Enemies

A [Longshot](https://longshot.magicbean.dev) mod for Ocarina of Time: enemies that learn how you fight.

**v0.1.0 changes the Lizalfos** (Spirit Temple) and the **Lizalfos miniboss pair** (Dodongo's Cavern). Each gets
its own copy of the game's behaviour tree, re-wired with the game's own nodes:

- **No more cowering.** When a Lizalfos would back off scared, it jump-attacks instead.
- **Harder to read.** Its basic attack becomes a random pick among its normal attack, its jump attack and a
  step-jump feint.
- **Weighted by your habits.** The mod watches how much you hide behind your shield, mash attack and swing at
  nothing (kept per save slot, fading over about three minutes of fighting). Shield-heavy players meet more jump
  attacks, mashers more feints, players who whiff more plain attacks in the opening.

How it works: behaviour trees are only changed while the game starts, so the mod learns while you play and applies
what it learned at the **next start**. The first time you enter a map with Lizalfos, the mod notes their
placements; from the next start those Lizalfos are the smart ones. Nothing is moved, spawned, removed or damaged
while you play: the run-time part only reads.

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
builds a local RomFS mod from **your own** game dump: it re-points the Stalfos' taunt (Provoke) at its own triple
attack, a 2-byte change, and nothing from the game is in this repository.

```
pip install zstandard
python tools/stalfos_layer.py --dump <your dump>/romfs --out <Longshot profile>/mods/SmartStalfos
```

Then add it as a local mod in the profile's `profile.json`: `{"id": "local/SmartStalfos", "path": "mods/SmartStalfos",
"on": true}`. It replaces the whole shared AI pack: it conflicts with any other mod that replaces
`Pack/AI.Global.Product.111.pack.zs`. Tested in the game: the Stalfos stopped taunting and used its triple attack
when it would have (64 triple attacks in a run where the unchanged Stalfos had none), no crash. Delete the folder to
undo.

## Settings

| Setting | Default | What it does |
|---|---|---|
| Smart Lizalfos | on | Off leaves the game's own AI alone (next start). |
| Learn my habits | on | Remember how you fight, per save slot. |
| Learned style (auto) | 0.20/0.30/0.40 | Shield, mashing, missed swings (0 to 1), written while you play. |
| Smart Lizalfos places (auto) | empty | Lizalfos placements seen so far. Empty it to stop swapping them. |
| Smart Dodongo's Cavern Lizalfos places (auto) | empty | The same for the miniboss Lizalfos. |
| Debug log | off | What the mod does, in the mod's log every 10 seconds. |

## Status and limits (honest)

- Tested in the real game (Longshot 4.1.0, unattended test runs, adult Link in Hyrule Field with spawned smart
  Lizalfos): the re-pointed tree runs in combat. With the taunt re-pointed at the jump attack, the Lizalfos
  stopped taunting and attacked (65 jump attacks, 60 normal ones, 0 taunts); with a shield-heavy style, all of its
  attacks were jump attacks. The mod notes the 4 miniboss Lizalfos placements in Dodongo's Cavern, and the next
  start swaps them to the smart copy. No error and no game crash in those runs.
- Not yet watched: a fight with the Dodongo's Cavern miniboss (it only appears with its room's event) or with the
  Spirit Temple Lizalfos. If you meet a problem, turn **Smart Lizalfos** off (next start) and open an issue.
- Adding a new node to a tree (a random pick among attacks) crashed the game in testing, so v0.1.0 only re-points
  commands at nodes the tree already has.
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
