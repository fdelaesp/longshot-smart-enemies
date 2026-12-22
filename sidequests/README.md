# Side Quest Log

A [Longshot](https://longshot.magicbean.dev) mod for Ocarina of Time: a side quest log one button away, so you always
know which side quests you have found, what you have done and where to go next.

## What it does for you

Ocarina of Time never tells you which side quests you have started. This mod keeps the list for you.

- **A log one button away.** While playing, hold **ZL** and press **minus** (keyboard, with the default keys: Z and M).
  B goes back, and so does a hit on Link. To have the game stop while you read, see Permissions. Minus alone still opens the game's own Threads of Time. The log is also in
  the pause menu, on the System page: **Side Quests & Nemeses**. The title screen and the pause menu show the buttons
  at the bottom; the HUD layout in the Mods tab moves or hides that line.
- **Quests show up as you find them.** Each side quest appears once you stumble on it (its first item, token or
  piece), with the steps you have done and a hint for the next one. No spoilers for quests you have not found.
- **Notices.** A short message at the top of the screen when you find a new side quest or finish a step (can be turned
  off).
- **Quests covered:** The Happy Mask Shop, Biggoron's Sword, The Cursed Family (Gold Skulltulas), Pieces of Heart, The
  Great Fairies, Games and Prizes, Bottles, The Big Poes, Epona, Magic Beans.
- **Nemeses page.** With [Nemesis](https://github.com/fdelaesp/longshot-nemesis) on, left or right turns to
  every nemesis: its level (met or not), who is hunting you, who you have beaten, where each one roams and what it pays.
- **Read only.** It never changes your game or your save; it only reads what you hold.

## Requirements

- Longshot v4.1.0 (the PC port's mod loader).
- Your own legal dump of the game. This repository holds no game files.

## Install

Copy this folder into your Longshot profile as `profile\mods\sidequests`, then turn it on in Longshot's mod list.

## Works with

- [Smart Enemies](https://github.com/fdelaesp/longshot-smart-enemies): when both are on, Smart Enemies hands its own
  quest button over to this log (the pause menu has room for only two mod buttons).
- [Nemesis](https://github.com/fdelaesp/longshot-nemesis): adds the Nemeses page.

## Permissions it asks for

Read the game state and your items (`state.read`, `items.read`); keep its own data (`storage`); show notices and its
window (`ui.hud`, `ui.pausemenu`, `ui.window`); see ZL + minus and take over the pad while its window is open, to scroll
and close it with B (`input.write`). One more is optional and off at first: holding the game still while you read a
log opened from play (`camera.write`). Turn it on in Longshot's menu, Mods tab, Side Quest Log, Permissions.

## Develop

`Longshot.exe mod test .` runs the tests; `Longshot.exe mod check .` checks the manifest. `Longshot.exe mod types`
writes the API's types into `types/` (never committed).

## License

MIT
