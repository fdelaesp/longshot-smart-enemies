# Smart Enemies: Nemesis

A [Longshot](https://longshot.magicbean.dev) mod for Ocarina of Time: named enemies with a story, who hunt you across
Hyrule, remember every fight and grow stronger.

## What it does for you

A gang of mercenaries works for Ganondorf, and they come after you by name. Beat one and it comes back tougher next
time; lose to one and it gets cocky. Their fights are part of a story that follows your progress through the game.

- **The gang.** Rhasgar the Scaled (a Lizalfos, there from the start), Gorrak the White Fang (a White Wolfos) and the
  Bone Brothers (two Stalfos) roam Hyrule and ambush you, alone or in pairs later on.
- **Lieutenants who hold regions.** Zorlak the Drowned (a Dinolfos) terrorizes the Zoras, Grumm the Cinder Drake (a
  Dodongo) the Gorons, Vessa, Ganon's Blade (a Gerudo warrior) guards Gerudo Valley. Beat them to free each region.
- **Story fights.** Shadow Link waits for you in the Temple of Time the first time you become an adult, and you cannot
  leave until you beat him. The gang bars your way in Castle Town after the six medallions and again in Ganon's Castle.
- **The leader comes last.** Captain Varek of the Hylian Guard (an Iron Knuckle), who turned to Ganondorf, is the gang's
  boss and your final nemesis, after all six medallions.
- **They remember.** Each nemesis has a level that rises when you beat it and drops when it beats you. Villagers and
  guards pass on rumours and tips about the ones near you.
- **Fair fights.** Full hearts before story fights, a cap on how hard any hit lands, and small rewards (ammo, rupees)
  for a win.

## Requirements

- Longshot v4.1.0 (the PC port's mod loader).
- Your own legal dump of the game. This repository holds no game files: the nemeses' bodies are copies of the game's
  own enemies, made on your PC from your copy. The `skins/` images are the mod's own original patterns.
- Recommended: [Smart Enemies](https://github.com/fdelaesp/longshot-smart-enemies).

## Install

Copy this folder into your Longshot profile as `profile\mods\nemesis`, then turn it on in Longshot's mod list.

## Works with

- [Smart Enemies](https://github.com/fdelaesp/longshot-smart-enemies): the nemeses fight with its learned damage and
  rules.
- [Side Quest Log](https://github.com/fdelaesp/longshot-side-quest-log): shows a Nemeses page (who you have met, who is
  hunting you, who you have beaten, where each one roams).

## Permissions it asks for

Read the game state, actors and items (`state.read`, `actors.read`, `items.read`); spawn, move and damage its nemeses
(`actors.spawn`, `actors.write`); refill hearts and give rewards (`state.write`, `items.grant`); keep its own data
(`storage`); add the nemeses' bodies (`content.add`); show messages (`ui.hud`).

---

## Development notes

A companion mod, versioned here and shipped as a release asset (`nemesis-<version>.lsmod`). Work on it in
`ai-mod/nemesis` (which has its own `types/`) and copy src/, test/ and mod.toml here before a release.

- 0.9.3: when the game itself removes a nemesis mid-fight (a menu or an event stops play: seen at Zora's River), it
  comes back near Link 3 s later, up to 3 times a fight; past that it pursues him at the next place. Rhasgar, taken
  that way in 0.9.1, hunts Link once more after the install.
- 0.9.2: pursuit, pairs from the Forest Medallion, and the 50 rupees back. Rules now:

  | When | Who can come | How many at once |
  |---|---|---|
  | From the start (child or adult) | Rhasgar | alone |
  | Adult | + the Bone Brothers (2 Stalfos) and Gorrak | alone until each was met alone once |
  | After the Forest Medallion | the ones met alone | two kinds together (a pair) |
  | After 3 temple medallions | the ones met alone | all three roaming kinds |
  | After all six medallions | everyone, Vessa too | the team fight in the first place after, and inside Ganon's Castle until beaten |
  | Spirit Temple | Vessa only (child after the Requiem, adult after the Iron Knuckle) | alone |
  | Child with the 3 spiritual stones | Rhasgar's ambush in Hyrule Field, with 2 waves of minions | Rhasgar + up to 4 |

  | On entering a place | What happens |
  |---|---|
  | A nemesis you left standing (not beaten, you did not fall) | it pursues you: 100 % on every entry, no 90 s cooldown, until you beat it |
  | First visit to this place at this age | one always comes |
  | A place seen before | each unlocked one rolls its chance (Rhasgar 50 %, Bone Brothers 35 %, Gorrak 30 %), 90 s apart |
  | A boss room | never |

  Beat it: rupees (50-100 alone, 200+ a team), full health, and it goes back to its chance. Fall (a real game over,
  not a fairy revive): it takes rupees (debt if the wallet is short) and the hunt ends. The 50 rupees the 0.9.0 fairy
  bug took at Zora's River come back once, on load.
- 0.9.1: a fairy revive is not a loss: Nemesis waits up to 15 s after Link "dies"; his life back in play means the
  fight goes on (no rupees taken, the nemesis stays); still down, or the game over's reload, is the loss. Rhasgar's
  ambush: once Link holds the three spiritual stones, Rhasgar waits in Hyrule Field (child) with his minions, two
  waves of the game's own enemies (2 Wolfos, then a club Moblin and 2 Wolfos), 5 actors at most; it comes each time
  Link enters the field until he wins (paid and charged as a team of 4). Zora's River: Rhasgar once more (the
  0.9.0 meeting there was cut short by the fairy bug).
- 0.9.0: Rhasgar is the main nemesis: he hunts from the start, as a child too, with no medallion needed (a 50 %
  chance on places seen before, always on a first visit). The Bone Brothers and Gorrak only meet the adult. After
  three temple medallions the ones Link has met gang up: 2 at 3 medallions, 3 at 5, all at 6. Rhasgar has his own
  colours (crimson scales, blackened armour: a skin over the game's normal maps) and more attacks (his hop away
  becomes a jump attack, circling becomes running in). He comes once at Zora's River on the next visit there.
- 0.8.0: encounters. The first time Link reaches a place (counted apart as a child and as an adult: dungeons and
  their entrances too) an unlocked nemesis always comes, cooldown or not. Other times, on entering a different
  place, each unlocked nemesis rolls its own chance (settings: Bone Brothers 40 %, Rhasgar 25 %, Gorrak 25 %), at
  most once every 90 s, never in a boss room. Story gates stay: before the Forest Medallion nothing comes. A save from
  before 0.8.0 starts counting at its next place, which counts as seen (no flood of first visits). Vessa still only
  at the Spirit Temple, and still joins the team fights unmet if Link never met her there (no intro elsewhere).
  A solo intro marks its nemesis met when it appears, so the next place moves on to the next one or the team fight.
- 0.7.1: Vessa never gets a solo intro away from the Spirit Temple: never met there, she joins the team fight directly.
- 0.7.0: a story, and a team. The Bone Brothers (two Stalfos) unlock with the Forest Medallion; Rhasgar and Gorrak
  with three temple medallions (Forest, Fire, Water; the Light Medallion does not count). Before its unlock a
  nemesis never comes; after, it roams (every new place, 90 s apart). Vessa, Ganon's Blade (a Gerudo thief, the
  hardest) only meets Link at the Spirit Temple: in Desert Colossus as a child once he knows the Requiem of Spirit,
  and inside as an adult after the Iron Knuckle (Nabooru). Each comes alone first; once all have been met they hunt
  as a team: a roaming pair now and then, all of them in the first place after the sixth medallion, and again
  inside Ganon's Castle each time Link enters until he beats them (a mod cannot hold the barrier shut). Dark Link
  stays Smart Enemies' castle meeting, the last fight before Ganon's Castle. Stakes: a win pays 50-100 rupees alone,
  200+ against a team (debt first); a loss costs 40 + 10 a level alone, 150 to a team, and what the wallet cannot
  pay becomes a debt (shown on the bar, taken from rupees as they come in). Needs a new permission, items.read (to
  read medallions and songs): the game asks once. At most 5 actors at once; a refused spawn is skipped.
- 0.6.0: three nemeses with their own levels (Rhasgar the Scaled, a Lizalfos; Gorrak the Club, a club Moblin;
  Vessa the Blade, a Gerudo thief, in the Gerudo lands only). "Every new place" (on by default): one comes on each
  map change, not a reload of the same map, at most once every 90 s, never in a boss room, skipping a kind whose base
  enemy the map already has. A 0.5 save's Rhasgar keeps his level. In Squadala co-op, run it in one game only.
- 0.5.1: tells Smart Enemies Rhasgar's level (his items' fire burst grows with it).

## 0.11.0

| Rule | What happens |
|---|---|
| First adult fight (0.11.17) | "when I just become an adult only shadow link at the light temple that first time and i cannot get out until i beat him": the first fight as an adult is Shadow Link alone in the Temple of Time (Market_Adult, the temple box), full hearts at its start. Link is put back on the temple floor if he leaves the temple during it ("Shadow Link blocks the way!"); after a warp he waits there next time. No other nemesis (roamers, raids, hunters, meetings) comes to the adult until he is beaten. Smart Enemies 0.7.22 turns off its own adult Shadow Link so there is one. |
| New bodies (0.11.24) | "a moblin is not very good as a nemesis to be honest": Gorrak the White Fang is now a White Wolfos (a forest alpha; fire burns him, by Smart Enemies' White Wolfos rule), Grumm a Flare Dancer (the mountain's fire). Plain copies (the Moblin skins did not fit). |
| Grumm the Cinder Knight (0.11.25) | The Flare Dancer never fought outside its room (run-004517: its life 42/42, Link untouched the whole run), so Grumm is a Black Iron Knuckle. Gametested: Grumm engaged and hit Link for 3 (run-010847); Gorrak the White Wolfos hit Link for 3, four times (run-011441). |
| Pursuit and dual raids (0.11.21) | "if i get out then the 100% translate to the respective boss from the area. a dual raid being rarer than that": a nemesis fled (or one Link died to) brings, on every next entry, the area's own nemesis for sure, one alone: Zora lands Zorlak, Goron lands Grumm, Gerudo lands Vessa, the Graveyard the Bone Brothers, the forests Gorrak, Castle Town and Kakariko Rhasgar (Varek once Forest, Fire and Water are held), elsewhere Rhasgar; the child meets only Rhasgar, Gorrak and the Bone Brothers. Beating it ends the hunt. Two nemeses from a roll: only 12 % of the time (else the first alone); a raid's companion 12 % (was 20 %); all under the field cap. |
| Captain Varek, late (0.11.17) | "the iron knuckle nemesis should appear later when i have more items as a final nemesis": then "no he is before the shadow temple better for that": his Kakariko raid once the Forest, Fire and Water medallions are held (before the Shadow Temple, Kakariko's own), every entry until beaten; he also leads the final gang in Ganon's Castle and guards the Light trial. No earlier adult Varek. |
| Evil Triumvirate | In Ganon's Castle, Captain Varek of the Hylian Guard (the true leader, an Iron Knuckle in Hyrule blue and silver), Vessa and Rhasgar bar the way. Their story is told in on-screen lines. |
| Shadow Link | A Dark Link copy with phantoms (two waves of two that vanish at their first hit). Only after the Water Temple (its medallion held): after the Triumvirate in Ganon's Castle, after the six-medallion team fight in Castle Town, and as a mini-boss in the Hylian lands once Varek is beaten there. |
| Regions | Rhasgar terrorizes Zora lands (with Zorlak), Goron lands (with Grumm) and the adult Hylian lands (Castle Town, Kakariko: Varek) with minion waves, every entry until beaten. Townsfolk rumours on screen. |
| Trial rooms | Ganon's Castle is one map: the room is told by Link's position (room centres from the game's own placements). Each trial has one mini-boss, once a save until beaten. |
| Rewards | Smaller (20-50 alone, 100-120 a team); a save paid at the old rates gives 125 back once. |
| Frequency | 300 s between encounters; a first visit only doubles the chance; Rhasgar 10% by default. |

The game's own NPC texts are never changed: the API only replaces texts statically (always), which would break story dialogue, and the live text filter is not available in this build.

## 0.11.1

- Regional raids: the lieutenant alone; 20% of raids one of the three leaders joins (a child meets only Rhasgar).
- Ammo drops on a win, of a kind Link has a container for: arrows/seeds 10 (20 vs a team), bombs/nuts 5 (10), sticks 3 (5). Needs the `items.grant` permission.

## 0.11.6 (from live play)

- Minions: Link's hits on a wave minion are held to its max life / 3 (up to 6 as Rhasgar levels), so none dies to one hit; the map's own enemies of that type are not touched. One more minion a wave.
- Spawns: a nemesis coming back after the game removed him, and every minion, now go on ground found by a ray (before: Link's height + 0.5 m, blind, which on a slope is inside the hill: Rhasgar underground). In a field, one found under the ground is put back by Link (checked every 2 s).
- Attack turns: at most 2 of the gang (nemeses and minions) attack at once, closest first, 8 s a turn; the others are pushed back to a 3.5 m ring, and any farther than 12 m is pulled after Link. Needs `actors.write`.

## 0.11.5

- A story fight comes back after a game over on the same map; regional raids only for the adult; a raid's map counts as visited; an empty spawn or no open ground is tried again (2 s, 3 times a map).

## 0.11.4 (code review of 0.11.3)

- Vessa's hit cap (at most 7 a hit) is only set while the map has no Gerudo thieves of its own: a damage rule matches by type, never by actor (d.ts `DamageWhere.target`), so it would cap theirs too. The cap composes with the scale: scales multiply, then adds, then the hit is held at most to the smallest `max` (d.ts `DamageRule`).
- Her early exit was already limited to the tracked fight member (the hit actor's key must be a member's); now a pure helper (`gerudoOut`) with tests, as is the cap (`capFor`).
- The one-fight test pick runs nothing else: no story meeting, no roll, no chained meeting after a win; only its own fight and the hunt it starts.

## 0.11.3 (in-game test, 2026-12-14)

- Fix: a roaming nemesis left standing now hunts Link after a map change. The game removes him during the load, before the map-change hook ran, so the hunt was never recorded (seen in game for Rhasgar, Gorrak and Bones; fixed, retested).
- Fix: Vessa (a Gerudo thief underneath) never reaches 0 life. Her death ran the game's own Gerudo defeat event: play stopped about 40 s, the map reloaded and the rest of the gang was taken, so the gang raid always ended lost. Now one hit on her is at most 7 quarter hearts and at 8 or less she leaves the fight, beaten.
- Test only: setting "One fight (test)" (`testMeet`, never saved) brings one chosen fight in Hyrule Field.

## Rule table (audit 2026-12-14, Nemesis 0.11.7 and Smart Enemies 0.7.20; latest request wins)

| Rule | User request (date, local) | Code | Test |
|---|---|---|---|
| Rhasgar by chance only: 10% default, 5 min between encounters, a first visit doubles the chance | "rhazgar is appearing too many times now..." (12-13 ~23:30), "razgar has appeared again many times..." (12-14) | `logic.ts` CHANCE, COOLDOWN_S, onEnter; mod.toml chanceRhasgar; the forced Zora's River visit is off | logic.test.ts "first visit doubles the chance", "no first-visit spawn inside the cooldown" |
| Pursuit: left unbeaten, he comes on the next map | pursuit request (12-13) | `logic.ts` hunt/pursuers; main.ts end() | "pursuit" asserts |
| Respawn when the game removes him mid-fight (3 times) | "Rhasgar vanish" fix (12-13) | main.ts removed handler, BACK_MAX | none (runtime only; seen in real play 12-13) |
| A fairy revive is not a death | fairy bug report (12-13) | `logic.ts` afterFall; main.ts update | afterFall asserts |
| Others (Gorrak, Bones) adult only; teams of 2 after a medallion, 3 after three; a team only when 2+ kinds roll in | 12-13 plan; 0.11.2 audit | `logic.ts` unlocked, teamSize; main.ts roaming branch | unlock and team asserts |
| Regional lieutenants: Zorlak (Zora), Grumm (Goron), Captain Varek (adult Kakariko; 0.11.7: not Castle Town, Shadow Link's there); adult only (0.11.5); raid every entry until beaten; 20% one of the three leaders joins | approved regional plan (12-13); "varek deberia aparecer..." (12-13 ~23:45); "the local bad guy is ok..." (12-14) | `logic.ts` REGIONS, storyMeeting, companion | "Zora's River: Zorlak alone", "Varek leads the Hylian lands", companion asserts |
| NPC reactions and dialog: rumours on raids, freed-region lines, Triumvirate dialog | "remember the full on dialog and npcs reacting" (12-13) | `logic.ts` SCRIPT; main.ts talk() | none (on-screen text) |
| Evil Triumvirate in Ganon's Castle (Varek the true leader, Vessa, Rhasgar) | "evil guard of the hylian army who is the true leader. and a gerudo..." (12-13) | `logic.ts` LEADERS, storyMeeting | "the three leaders in the castle" |
| Trial-room guardians by position, once a save until beaten | "edit the code there then to know in which area you are" (12-13) | `logic.ts` TRIAL_ROOMS, roomAt, TRIAL_BOSS; main.ts update | roomAt asserts |
| No Shadow Link while Link is a child (Smart Enemies' "stones" meeting removed; every Nemesis Shadow Link needs the adult) | "shadow link as a kid should not appear..." (12-14 ~19:28) | SE `shadow.ts` MEETINGS; `logic.ts` storyMeeting | SE "no Shadow Link meeting for the child"; "no Nemesis Shadow Link while Link is a child" |
| The first Shadow Link: as Link first walks out of the Temple of Time an adult (Smart Enemies' Market_Adult meeting: the temple has no map of its own), once a save, again each entry until beaten; only one (Nemesis has none there then) | same request (12-14 ~19:28): it replaces the Water Temple rule for the first meeting | SE `shadow.ts` MEETINGS "adult" | SE "the first one in Market_Adult"; "Castle Town at the first adult exit is Shadow Link's" |
| The child's last fight: Rhasgar and his minion waves (0.11.13: 2 Wolfos, then a Moblin alone; at most 3 on the field against the child, 4 against the adult: "too many enemies fix that") at the Temple of Time (its garden, steps or inside, Market_Child; 4.5 m in front of Link), three stones, before the Door of Time opens; every entry until beaten; Rhasgar tougher there (life x1.5, hits x1.25); stake 40. In every Nemesis fight: minions hit x1.5, every member comes after Link (turns of 2, the rest 3.5..8 m facing him, beyond 12 m for 3 s put by Link), no hit on Link over 1/4 of his life (0.11.9..0.11.11) | "too hard just rhazgar and some minions better but minions that target on me ... make them do more damage and a rhazgar that is mor tough this time" (12-14 ~22:00) | `logic.ts` rebelDue, atTemple, TEMPLE_GANG, TEMPLE_TOUGH, MINION_HIT, stake(child) (id stays "rebel": the save's flag) | "Rhasgar and his minions bar the road to the Temple of Time!" |
| Later Shadow Links (with phantoms, after the Water Temple): after the Triumvirate, in Castle Town after six medallions (team first), in Kakariko after Varek is beaten as an adult | "shadow link debe aparecer solo despues de su pelea en el templo del agua" (12-13 ~23:45) | `logic.ts` shadowOk, shadowWon, PHANTOM_WAVES | shadowOk and Castle Town order asserts |
| Every spawn of both mods on safe ground: place.ts (ground ray at six angles, 1.8 m of room, Link's view, fallbacks), checked 1 s on (in the ground, out of the world, 25 m off or not seen: put back); one taken at once is made again (3 tries) | "make sure that glitch will not happen again" (12-14 ~19:22) | `place.ts` (one copy in each mod) | place.ts asserts (SE); in game: runs-Q-*.txt |
| Child ambush in Hyrule Field after the three stones | ambush request (12-13) | `logic.ts` storyMeeting; MINION_WAVES | ambush asserts |
| 0.11.30: rewards 50-100 alone by level, a team 30 + 10 a member on top; once a save: full hearts, debt cleared; the corner label shows the whole name (it was cut off, with a garbled dot) | "make the nemesis fights to give a little bit more rupies like 50-100 rupies and make this equitative to level", "give me full hearts and clear my debts" (12-22) | `logic.ts` reward, `main.ts` gift | reward and gift asserts |
| Rewards 20-50 alone, 100-120 team; 125-rupee clawback once, only for saves from before 0.11 | "less rupies given and remove rupies from my save too" (12-13 ~23:15) | `logic.ts` reward, CLAWBACK, Story.fresh | reward and "a new save is fresh" asserts |
| Ammo drops for ammo Link can carry | "other rewards besides rupies like certain kind of ammo" (12-14) | `logic.ts` AMMO, ammoReward | ammo asserts |
| Test toggles never write the save | 0.11.2 audit | main.ts save() | none |
