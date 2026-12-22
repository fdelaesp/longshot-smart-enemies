// Smart Enemies: Nemesis 0.7.0. Four nemeses, their story told in src/logic.ts: the Bone Brothers (two Stalfos)
// after the Forest Medallion, Rhasgar the Scaled (a Lizalfos) and Gorrak the Club (a club Moblin) after three temple
// medallions, all roaming (one 10 s after each map change, 90 s apart: "every new place"); Vessa, Ganon's Blade (a
// Gerudo thief) only at the Spirit Temple, as a child after the Requiem and as an adult after the Iron Knuckle; all
// of them at once after the sixth medallion, and once more inside Ganon's Castle until beaten. Each has its own
// level: up when Link beats it, down when it beats him. Progress is only read (items.held), never set.
// Co-op (Squadala): run this mod in one game only, its spawns are not shared.
//
// ponytail: a copy keeps its base enemy's type, so its damage rules apply to every enemy of that type while it is
// out; a roaming pick skips a kind whose base enemy the map already has (story meetings do not: they are set fights).
import mods from "longshot/mods";
import { update } from "longshot/game";
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import items from "longshot/items";
import world from "longshot/world";
import rules from "longshot/rules";
import storage from "longshot/storage";
import settings from "longshot/settings";
import ui from "longshot/ui";
import log from "longshot/log";
import type { Rule } from "longshot";
import { checkPlaced, placeNear } from "./place.ts";
import {
  COOLDOWN_S, type Kind, KINDS, LINES, type Meeting, type Pack, type Progress, type Story, TEAM_LINE, TEMPLE_MEDALS, actorsFor,
  CHANCE, AMBUSH_LINE, REBEL_LINE, REBEL_TALK, TEMPLE_GANG, fieldCap, linkHitScale, roomLeft, roamBlocked, fullHearts, TEMPLE_TOUGH, MINION_HIT, RESTORE_KEY, restored, rebelDue, keptLife, TEAM_GAP, areaBoss, soloOrDual, DUAL, heardOnce, nextLore, movesAlone, atTemple, awakenDue, awakenHolds, TEMPLE_FLOOR, rebelHitCap, AMBUSH_TEAM, CLAWBACK, companion, ammoReward, LEADERS, TRIAL_BOSS, roomAt, REGIONS, SCRIPT, PHANTOM_WAVES, SHADOW_LINE, regionOf, shadowWon, REFUND, hunt, pursuers, unhunt, afterFall, owesRefund, MAX_ACTORS, MINION_WAVES, allSix, fromStoredPack, onEnter, fromStoredStory, gain, isField, kind, loss, pickKind, reward, roamingTeam, shouldAppear, stake,
  storyMeeting, storyWon, visit, respawnIn, dueStake, type Stake, minionCap, underground, attackers, engaged, holdTurn, stepToward, TURN_REACH, FAR, FAR_F, ringPush, closeIn, yawTo, GERUDO, capFor, gerudoOut, take, toughness, unlocked, win,
  journal, insideTemple,
} from "./logic.ts";
import type { Value } from "longshot";

const KEY = "nemesis.v1";          // 0.5: Rhasgar's record alone (read once, to carry his level over)
const KEY2 = "nemesis.v2";         // 0.6+: every kind's record
const KEY3 = "nemesis.story";      // 0.7: the story's steps
const STAKE_KEY = "nemesis.stake";  // 0.11.6: profile store (not the save's): a beaten Link's stake until play is back
const AWAY = 40;                   // metres: Link this far for LEAVE_AFTER seconds and a roaming one leaves
const LEAVE_AFTER = 180;
const BUFF_SECONDS = 300;

let pack: Pack = fromStoredPack(null, null);
let story: Story = fromStoredStory(null);
// The fight now: its members (kind and actor key), which story meeting it is (null: a roaming one), its rules.
type Member = { id: string; key: string; down: boolean; life?: number };   // life: its last after a hit (0.11.23: kept when the game re-makes it)
let fight: { meeting: Meeting["id"] | null; members: Member[]; back?: number; backAt?: number } | null = null;   // back: respawns used (0.9.3)
let shown: Kind = KINDS0();        // the bar's nemesis
let lastAt = -1e9;                 // frame of the last roaming appearance (the cooldown)
let map = "";
let lastEntered = "";              // a reload of the same map (void-out, warp) is not a new place
let awaySince = -1;
let missing = 0;
let corpses: { key: string; at: number }[] = [];
let want: { meeting: Meeting | null; kinds: Kind[]; allow?: string[] } | null = null;   // what to spawn once a place is found
let place: { x: number; y: number; z: number } | null = null;
let spawnAt = -1;
let calmUntil = -1;                // 0.11.29: Smart Enemies just took Link out of a locked boss's room: no ambush on arrival
try { mods.event<string>("fdelaesp/smartenemies:escaped").on(() => { calmUntil = frame + 7200; }); } catch { /* not installed */ }
/** 0.11.16: Shadow Links up on this map (SE's meeting or the game's); 0 if the list fails (fail open). */
const shadowsUp = (): number => { try { return actors.list({ type: "Enemy_MiddleBoss_DarkLink", limit: 4 }).length; } catch { return 0; } };
let spawnTries = 0;
let live: Rule[] = [];
let buff: Rule | null = null;
let buffUntil = -1;
let frame = 0;
let lastRupees = -1;
/** 0.10: the region here (the test toggle makes Kokiri Forest Zora land). */
const regionHere = () => regionOf(map) ?? (opt("testFights") && map.startsWith("KokiriForest") ? REGIONS[0] : undefined);
// 0.11: story lines, shown one after another, 5 s apart (ui.notify; the game's own NPC texts are never changed)
const lines: string[] = [];
let lineAt = 0;
const talk = (ls: readonly string[] | undefined): void => { if (ls) lines.push(...ls); };
let townSaid = false, loreAt = 0, pursuing = false;
let testGang = 0;
// Shadow Link on. (A "movie" seen in test runs was the game's own Saria scene at the Kokiri bridge, not Dark Link.)
const SHADOW_SAFE = true;
/** 0.11.3: the one-fight test pick (never saved): in Hyrule Field that fight at each entry until beaten; a roamer only
 *  the first time (left standing, his hunt brings him back). Index = the choice setting's option. */
const TEST_MEETS = ["", "Rhasgar", "Gorrak", "Bones", "Zorlak", "Grumm", "Captain", "Vessa", "gang", "Shadow", "ambush", "trial", "town", "rebel"];
const testPick = (): string => { try { return TEST_MEETS[Number(settings.get("testMeet"))] ?? ""; } catch { return ""; } };
let testFired = false, testWon = false;
const testMeeting = (id: string): Meeting | null =>
  id === "Zorlak" || id === "Grumm" || id === "Captain" ? { id: "terror", kinds: [kind(id)] }
  : id === "Vessa" ? { id: "vessa1", kinds: [kind("Vessa")] }
  : id === "gang" ? { id: "gang", kinds: LEADERS.map(kind) }
  : id === "Shadow" ? { id: "shadow", kinds: [kind("Shadow")] }
  : id === "ambush" ? { id: "ambush", kinds: [kind("Rhasgar")] }
  : id === "rebel" ? { id: "rebel", kinds: TEMPLE_GANG.map(kind) }
  : id === "trial" ? { id: "trial", kinds: [kind(TRIAL_BOSS.Forest)] }
  : id === "town" ? { id: "boss", kinds: KINDS.filter((k) => k.roams) } : null;
let rebelTried = false;   // 0.11.8: Varek comes once a map entry (at the Temple of Time), again on the next entry until beaten
let trialRoom: string | null = null;   // 0.11: the trial room of the mini-boss fight on now   // the test toggle: the leaders first, Shadow Link at the next entry
let minions: { keys: string[]; wave: number; at: number; waves: readonly (readonly string[])[]; phantom?: boolean } | null = null;   // 0.9.1: the ambush's minions; `at`: next wave's frame               // the wallet a second ago: a rise pays the debt first

function KINDS0(): Kind { return kind("Rhasgar"); }
const opt = (id: "on" | "force" | "every" | "story" | "testAmbush" | "testFights"): boolean => {   // a toggle may come as true or 1 (LONGSHOT_SET)
  try { const v: unknown = settings.get(id); return v === true || v === 1 || v === "1"; } catch { return false; }
};
const pct = (id: "Bones" | "Rhasgar" | "Gorrak"): number => {   // a chance slider, 0..100 %
  try { const v = Number(settings.get(`chance${id}` as const)); return Number.isFinite(v) ? Math.min(1, Math.max(0, v / 100)) : CHANCE[id]; } catch { return CHANCE[id] ?? 0; }
};
const held = (item: string): boolean => { try { return (items.held(item) ?? 0) > 0; } catch { return false; } };
const progress = (): Progress => opt("force")
  ? { temples: TEMPLE_MEDALS, light: false, requiem: true, adult: true }   // the test toggle: every roaming kind, no boss fight
  : { temples: TEMPLE_MEDALS.filter((m) => held(`Item_Medal_${m}`)), light: held("Item_Medal_Light"), requiem: held("Item_Melody_SpiritRequiem"),
      adult: game.state().age === "adult", stones: opt("testAmbush") ? 3 : ["Forest", "Fire", "Water"].filter((s) => held(`Item_Stone_${s}`)).length,
      door: (() => { try { return game.flags.evaluate("DoorOfTime_IsCompleted_Exp") === true; } catch { return false; } })() };

// The bar (bottom right): the nemesis' level out of 10, and while a fight is on, the life left in it.
const BAR_W = 700;   // 0.11.30: the text needs the room (a 300 wide canvas cut the name off); the bar itself stays 300, at the right
let barCanvas: ReturnType<typeof ui.createCanvas> | null = null, barShown = "";
const drawBar = (life: number | null): void => {
  const n = pack[shown.id];
  const k = `${shown.id}:${n.level}:${life == null ? "-" : life.toFixed(2)}:${fight?.members.length ?? 0}:${story.debt}`;
  if (k === barShown) return;
  if (!barCanvas) {
    barCanvas = ui.createCanvas();
    ui.mount(ui.h(ui.Canvas, { canvas: barCanvas, style: { size: { width: BAR_W, height: 34 } } }),
      { surface: "hud", region: "bottom-right", id: "nemesis", title: "Nemesis level" });
  }
  barShown = k;
  const many = fight && new Set(fight.members.map((m) => m.id)).size > 1;
  barCanvas.redraw((d) => {
    const x = BAR_W - 300;
    d.rect({ x, y: 14, w: 300, h: 14, radius: 6, fill: "#0a0a14d9" });
    d.rect({ x: x + 2, y: 16, w: 296 * Math.min(1, n.level / 10), h: 10, radius: 3, fill: "#8040c0" });
    if (life != null) d.rect({ x: x + 2, y: 24, w: 296 * life, h: 2, fill: "#e03030" });
    const label = (many ? "The nemeses  ·  together" : `${shown.name} Lv ${n.level + 1}${life != null ? "  ·  hunting you" : ""}`) +
      (story.debt > 0 ? `  ·  Debt: ${story.debt}` : "");
    d.text(label, { x: BAR_W - 2, y: 0, align: "end", size: 20, font: "game", color: "#ffffff", shadow: "#000000" });
  });
};

const load = (): void => { pack = fromStoredPack(storage.save.get(KEY2), storage.save.get(KEY)); story = fromStoredStory(storage.save.get(KEY3)); lastRupees = -1; tellJournal(); };
/** 0.11.26: the Side Quest Log lists the nemeses: told on load, on each save and every 30 s (fail open: none listens). */
const tellJournal = (): void => { try { mods.emit("journal", journal(pack, story) as unknown as Value); } catch { /* none listens */ } };
/** The size a fight counts as, for its reward, its ammo and its stake alike: the ambush and Shadow Link (with his phantoms) as a team. */
const sizeOf = (meeting: string | null, members: number): number => (meeting === "ambush" || meeting === "shadow" || meeting === "rebel" ? AMBUSH_TEAM : members);
const save = (): void => { if (storage.save.slot() !== null && !opt("testFights") && !opt("force") && !opt("testAmbush") && !testPick()) { storage.save.set(KEY2, pack); storage.save.set(KEY3, story); } tellJournal(); };   // a test toggle never writes the save
const clearRules = (): void => { for (const r of live) r.remove(); live = []; capped.clear(); turns = {}; farSince = {}; began = {}; hurtAt = {}; hitLogAt = {}; };
const capped = new Set<string>();   // 0.11.6: minion types whose hits from Link are held this fight
let farSince: Record<string, number> = {}, began: Record<string, number> = {}, hurtAt: Record<string, number> = {}, hitLogAt: Record<string, number> = {};   // began: when a member's turn was given   // 0.11.9: key -> frame it went beyond FAR
let turns: Record<string, number> = {};   // 0.11.6: attack turns, key -> frame it began

const dropMinions = (): void => { for (const k of minions?.keys ?? []) try { actors.remove(k); } catch { /* gone */ } minions = null; };
const end = (why: string): void => {
  if (fight && !fight.meeting && (why === "map changed" || why === "Link ran off" || why === "lost")) {   // 0.9.2: left standing, it hunts him
    const left = [...new Set(fight.members.filter((m) => !m.down).map((m) => m.id))];
    const roam = left.filter((id) => kind(id).roams); if (roam.length) { story = hunt(story, roam); save(); log.info(`nemesis: ${roam.join("+")} hunts Link (not beaten)`); }   // only roamers hunt (Vessa, the lieutenants and Shadow keep their places)
  }
  if (fight) for (const m of fight.members) if (!m.down && m.key) try { actors.remove(m.key); } catch { /* already gone (a load) */ }
  dropMinions();
  log.info(`nemesis: ${fight ? fight.meeting ?? fight.members[0]?.id : "none"} ends (${why})`);
  fight = null; awaySince = -1; missing = 0;
  clearRules();
};

const findPlace = async (): Promise<void> => {
  const p = player.state();
  const link = actors.list({ type: "Player", limit: 1 })[0];
  if (!p?.position || !link) { want = null; return; }
  const ahead = want?.meeting?.id === "rebel" ? 4.5 : 7;   // 0.11.8: the Temple of Time gang right in front of Link
  const pl = await placeNear(p.position, ahead, ((link.rotation?.yaw ?? 0) * Math.PI) / 180);   // 0.11.7: place.ts, ahead of Link first (the other angles only if that fails)
  if (pl.how !== "link") {
    place = pl.at;   // spawned from update, not from this ray's callback
    log.info(`nemesis: spot (${pl.how}) ${pl.at.x.toFixed(1)}, ${pl.at.y.toFixed(1)}, ${pl.at.z.toFixed(1)}; ground ${pl.ground?.toFixed(1)}; Link at ${p.position.y.toFixed(1)}`);
    return;
  }
  const again = respawnIn(spawnTries++);   // 0.11.5: Link may walk onto open ground: the same 3 tries a map as an empty spawn
  if (again === null) want = null; else spawnAt = frame + again;
  log.info(`nemesis: no open ground near Link in ${map}: ${again === null ? "not this time" : `trying again in ${again / 60} s`}`);
};

// 0.11.7: every spawn is looked at 1 s on (checkPlaced: in the ground, out of the world, 25 m off or not seen: put back
// by Link); a minion the game took right away is made again (3 tries). `minion`: its type, to make it again.
const watch: { key: string; at: number; tries: number; minion?: string }[] = [];
const watchSpawn = (key: string, tries = 0, minion?: string): void => { watch.push({ key, at: frame + 60, tries, minion }); };
const runWatch = (): void => {
  for (const w of watch.filter((x) => frame >= x.at)) {
    watch.splice(watch.indexOf(w), 1);
    checkPlaced(w.key, true).then(async (r) => {
      if (r.startsWith("moved")) log.info(`nemesis: ${w.minion ?? "nemesis"} ${w.key} put back by Link (1 s after coming): ${r}`);
      if (r !== "gone" || !w.minion || w.tries >= 2 || !minions || !fight) return;
      const c = player.state()?.position;
      if (!c) return;
      const mw = minions;
      const key = await actors.spawn({ type: w.minion, position: (await placeNear(c, 5, Math.random() * 6.28)).at });
      if (key && minions === mw) { mw.keys.push(key); watchSpawn(key, w.tries + 1, w.minion); log.info(`nemesis: minion ${w.minion} gone at once: made again (${w.tries + 2} of 3)`); }
    }).catch(() => { /* fail open */ });
  }
};

// ponytail: "does the map have this enemy already" is read from the live actor list, not the map's placements: 10 s
// in, the map's own enemies are out; one far off and not loaded yet is missed (its hits get the nemesis' scale).
const has = (base: string): boolean => { try { return actors.list({ type: base, limit: 1 }).length > 0; } catch { return true; } };

const spawnAll = async (pos: { x: number; y: number; z: number }, w: { meeting: Meeting | null; kinds: Kind[] }): Promise<void> => {
  const mapThieves = has(GERUDO);   // read before our own spawn: the cap must not reach the map's own thieves
  const ids = actorsFor(w.kinds, fieldCap(game.state().age === "adult"));   // 0.11.13: 3 against the child, 4 the adult
  const rebel = w.meeting?.id === "rebel", awaken = w.meeting?.id === "awaken";
  const ruled = new Set<string>();
  // 0.11.9: a kind's rules, keyed on a type: its base first, then the type the game reports for the spawned copy (the
  // Captain's base Enemy_IronKnuckle_Silver is reported as Enemy_IronKnuckle: his rules never matched, so the child
  // took his full hits, one-shot every time). Child Varek's hits are also held to a quarter of Link's life, as a last
  // rule (after every mod's scale, Smart Enemies' x2.17 too): 4 hits at least.
  const addRules = (k: Kind, type: string): void => {
    if (ruled.has(type)) return;
    ruled.add(type);
    const t = toughness(pack[k.id].level);
    const tough = rebel && k.id === "Rhasgar" ? TEMPLE_TOUGH : { life: 1, damage: 1 };   // 0.11.11: a tougher Rhasgar at the Temple of Time
    // 0.11.15: min 1: Link's hits always hurt (at level 2 with the Temple's x1/1.5 the scale was 0.44 and a 1-point
    // sword hit rounded to 0: "i cannot harm rhazgar"); the toughness shows on bigger hits
    live.push(rules.damageDealt.add({ scale: linkHitScale(k.id), min: 1, ...(capFor(k.base, mapThieves) !== undefined ? { max: capFor(k.base, mapThieves) } : {}), where: { target: type, sourceKind: "player" } }),
      rules.damageTaken.add({ scale: t.dealt * k.dealt * tough.damage, where: { source: { owner: type } } }));
  };
  for (const k of w.kinds) addRules(k, k.base);
  // the cap that needs no type read: in every Nemesis fight (0.11.11: was the child's Temple of Time one only) no hit
  // on Link (from anyone) takes over a quarter of his life, after every mod's scale (Smart Enemies' too)
  live.push(rules.damageTaken.add({ max: rebelHitCap(player.state()?.maxLife ?? 0), last: true, where: { sourceKind: "other" } }));
  const members: Member[] = [];
  for (let i = 0; i < ids.length; i++) {   // round the place, TEAM_GAP apart (0.11.22: was 1.6 m: the Bone Brothers overlapped)
    const a = (i * 2 * Math.PI) / ids.length;
    try {
      const at = i === 0 ? pos : (await placeNear(pos, TEAM_GAP, a, false)).at;   // 0.11.7: the team's others through place.ts too
      const key = await actors.spawn({ type: `fdelaesp/nemesis:${ids[i]}`, position: at });
      if (key) {
        members.push({ id: ids[i], key, down: false }); watchSpawn(key);
        const type = actors.list({ key, limit: 1 })[0]?.type, k = w.kinds.find((x) => x.id === ids[i]);
        if (type && k && type !== k.base) { addRules(k, type); log.info(`nemesis: ${ids[i]} is a ${type} to the game: its rules on that too`); }
      }
      else log.info(`nemesis: ${ids[i]} could not be made in ${map}`);
    } catch (e) { log.warn(`nemesis: ${ids[i]} spawn refused: ${e instanceof Error ? e.message : String(e)}`); }   // fail open
  }
  if (!members.length) {
    clearRules();
    const again = respawnIn(spawnTries++);   // 0.11.5: a spawn at a menu's close came back empty (no error): a new spot near Link, 2 s on
    if (again !== null && !fight && !want) { want = w; spawnAt = frame + again; log.info(`nemesis: ${map}: trying again in ${again / 60} s`); }
    return;
  }
  spawnTries = 0;
  fight = { meeting: w.meeting?.id ?? null, members };
  if (rebel || awaken) try {   // 0.11.17: and the first adult fight (Shadow Link at the temple)   // 0.11.15: the user: "before the fight give me full hearts", then "just for this": the child's Temple of Time fight only (each try; once beaten it never comes again)
    const st = player.state(), to = fullHearts(st?.life, st?.maxLife);
    if (to !== null && player.set({ life: to })) { ui.notify("Full hearts!", { seconds: 3 }); log.info(`nemesis: full hearts before the fight: ${st?.life} -> ${to}`); }
  } catch { /* fail open */ }
  shown = kind(members[0].id);
  if (!w.meeting) { lastAt = frame; const id = members[0].id; pack = { ...pack, [id]: { ...pack[id], mapsSince: 0, killsSince: 0 } }; save(); }
  const kindsOut = [...new Set(members.map((m) => m.id))];
  let say: string;
  if (w.meeting?.id === "gang") talk(SCRIPT.castle);
  if (kindsOut.length > 1) say = w.meeting?.id === "gang" ? "The Evil Triumvirate bars the way: beat all three." : TEAM_LINE;
  else {
    const first = !story.met.includes(shown.id);
    say = `${first ? LINES[shown.id].first : LINES[shown.id].again} (level ${pack[shown.id].level + 1})`;
    if (first) { story = { ...story, met: [...story.met, shown.id] }; save(); }   // met alone: it can join a team now
  }
  if (w.meeting?.id === "rebel") { say = REBEL_LINE; talk(REBEL_TALK); minions = { keys: [], wave: 0, at: frame + 120, waves: MINION_WAVES }; }   // 0.11.11: Rhasgar and his minions
  if (w.meeting?.id === "ambush") { say = AMBUSH_LINE; minions = { keys: [], wave: 0, at: frame + 120, waves: MINION_WAVES }; }   // the first wave 2 s in
  const reg = w.meeting?.id === "terror" ? regionHere() : undefined;
  if (w.meeting?.id === "awaken") { say = "Shadow Link bars the Temple of Time! There is no way out until he falls."; }   // 0.11.17
  if (w.meeting?.id === "shadow") { talk(SCRIPT.shadow); say = SHADOW_LINE; minions = { keys: [], wave: 0, at: frame + 240, waves: PHANTOM_WAVES, phantom: true }; }   // 0.11: his phantoms, 4 s in
  if (reg) { const h = heardOnce(story, `${reg.id}Fear`); if (h) { story = h; save(); talk(SCRIPT[`${reg.id}Fear`]); } say = reg.line; minions = { keys: [], wave: 0, at: frame + 120, waves: reg.waves }; }   // 0.10: the gang terrorizes the region
  ui.notify(say, { seconds: 6 });
  if (members.some((m) => m.id === "Rhasgar")) try { mods.emit("level", pack.Rhasgar.level); } catch { /* none listens */ }   // Smart Enemies scales his items by it
  log.info(`nemesis: ${w.meeting?.id ?? "roaming"} in ${map}: ${members.map((m) => `${m.id}#${m.key}`).join(", ")} (of ${ids.length})`);
};

storage.save.loaded.on(() => load());
load();

// ponytail: the map is read once a second, not from mapLoaded: that event missed a teleported arrival in testing.
const entered = (next: string): void => {
  if (fellAt >= 0) linkFell();
  if (fight) end("map changed");
  want = null; place = null; spawnAt = -1; spawnTries = 0;   // 0.11.2: nothing pending carries into the next map
  map = next; rebelTried = false; pursuing = false;
  const newPlace = next !== lastEntered;
  lastEntered = next;
  if (!opt("on")) return;
  const p = progress();
  const adult = game.state().age === "adult";
  if (/^Market/.test(next) && !townSaid && story.met.includes("Rhasgar") && !story.gang) { townSaid = true; const h = heardOnce(story, "townFear"); if (h) { story = h; save(); talk(SCRIPT.townFear); } }   // 0.11.19: once a save   // rumours in town
  if (opt("story") && !testPick() && awakenHolds(adult, story)) { log.info(`nemesis: ${next}: Shadow Link waits at the Temple of Time: no other nemesis until he is beaten`); return; }   // 0.11.17
  const tp = testPick();
  if (tp && tp !== "rebel" && next.startsWith("HyruleField") && !testWon) {   // 0.11.8: the rebel test pick comes at the Temple of Time, as in the story
    const tm = testMeeting(tp);
    if (tm) { if (tp === "trial") trialRoom = "Forest"; want = { meeting: tm, kinds: tm.kinds }; spawnAt = frame + 600; log.info(`nemesis: ${next}: test ${tp}: story meeting ${tm.id}`); return; }
    if (!testFired) { testFired = true; want = { meeting: null, kinds: [kind(tp)] }; spawnAt = frame + 600; log.info(`nemesis: ${next}: test ${tp} comes`); return; }
  }
  const tf = opt("testFights") ? (next.startsWith("KokiriForest") ? "terror" : next.startsWith("HyruleField") ? (testGang++ ? "shadow" : "gang") : null) : null;   // the test toggle
  const m0 = tf === "terror" ? { id: "terror" as const, kinds: [kind("Zorlak")] }
    : tf === "shadow" ? { id: "shadow" as const, kinds: [kind("Shadow")] } : tf === "gang" ? { id: "gang" as const, kinds: LEADERS.map(kind) }
    : opt("story") && !tp ? storyMeeting(next, adult, p, story) : null;   // a test pick: no story meeting besides it
  const buddy = m0?.id === "terror" ? companion(m0.kinds[0].id, adult, Math.random(), Math.random()) : null;
  const m = m0 && buddy ? { ...m0, kinds: [kind(buddy), ...m0.kinds] } : m0;
  if (m?.id === "shadow" && !SHADOW_SAFE) { /* 0.11: off, see SHADOW_SAFE */ }
  else if (m && (m.id === "gang" || m.id === "ambush" || m.id === "rebel" || m.id === "terror" || m.id === "shadow" || newPlace)) { story = visit(story, next, adult); save(); want = { meeting: m, kinds: m.kinds }; spawnAt = frame + 600; log.info(`nemesis: ${next}: story meeting ${m.id}`); return; }
  if (false && next === "ZoraRiver_Child" && !story.zora2 && !opt("force")) {   // 0.11.2: off, Rhasgar only by chance now   // asked for: Rhasgar at Zora's River (0.9.1: again, the 0.9.0 one cut short)
    story = { ...story, zora: true, zora2: true, refunded: story.refunded || !story.zora, met: story.met.filter((id) => id !== "Rhasgar") }; save();
    want = { meeting: null, kinds: [kind("Rhasgar")] }; spawnAt = frame + 600; log.info(`nemesis: ${next}: Rhasgar comes (asked for here)`); return;
  }
  const hunters = opt("force") ? [] : pursuers(story, p, next);
  if (hunters.length) {   // 0.9.2: every entry, no roll, no cooldown (the 10 s delay stays)
    const boss = areaBoss(next, adult, p);   // 0.11.21: the area's own nemesis returns, whoever was fled (one, never a pair)
    want = { meeting: null, kinds: [kind(boss)] }; spawnAt = frame + 720; pursuing = true;
    log.info(`nemesis: pursuit: ${boss} returns in ${next} (100%; fled: ${hunters.map((k) => k.id).join("+")})`);
    story = onEnter(story, next, adult, p, {}, {}, false).story; save();   // the visit still counts as seen
    log.info(`nemesis: ${next}: ${hunters.map((k) => k.id).join("+")} pursues Link`); return;
  }
  if (tp) return;   // a test pick: no roll either, only its own fight and the hunt it starts
  let go: boolean, allow: string[] | undefined, why = "";
  if (opt("every") && opt("force")) go = true;
  else if (opt("every")) {   // 0.8: a first visit at this age brings one; else each kind rolls its own chance
    const rolls = Object.fromEntries(KINDS.map((k) => [k.id, Math.random()]));
    const e = onEnter(story, next, adult, p, { Bones: pct("Bones"), Rhasgar: pct("Rhasgar"), Gorrak: pct("Gorrak") }, rolls,
      newPlace && frame - lastAt >= COOLDOWN_S * 60);
    story = e.story; save();
    const dual = Math.random(); allow = soloOrDual(e.kinds, dual); go = allow.length > 0;   // 0.11.21: a pair only 12 % of the time
    if (e.kinds.length > 1) log.info(`nemesis: ${next}: ${e.kinds.join("/")} rolled: ${allow.length > 1 ? "a dual raid" : `${allow[0]} alone`} (dual ${Math.round(DUAL * 100)} %, roll ${dual.toFixed(2)})`); why = e.first ? ", first visit" : "";
  } else {
    if (!isField(next) || !unlocked(kind("Rhasgar"), p)) return;
    const r0 = pack.Rhasgar;
    pack = { ...pack, Rhasgar: { ...r0, mapsSince: r0.mapsSince + 1 } };
    go = shouldAppear(pack.Rhasgar, next, Math.random(), opt("force"));
  }
  log.info(`nemesis: ${next}: ${go ? "one may come" : "not now"} (temple medallions ${p.temples.length}, ${lastAt < 0 ? "none yet this session" : `${Math.round((frame - lastAt) / 60)} s since the last`}${why}${allow ? `, rolled ${allow.join("/") || "none"}` : ""})`);
  if (go) { want = { meeting: null, kinds: opt("force") ? KINDS : [], allow }; spawnAt = frame + 720; }   // 0.11.16: 12 s (was 10): SE's Shadow Link, if due here, is up by then   // the test toggle: the whole gang   // 10 s in: an arrival event can hold play
};

const won = (): void => {   // every member down
  const f = fight;
  if (!f) return;
  for (const k of minions?.keys ?? []) corpses.push({ key: k, at: frame + 300 });   // his minions scatter with him
  minions = null;
  const st = player.state();
  const ids = [...new Set(f.members.map((m) => m.id))];
  const pay = reward(Math.max(...ids.map((id) => pack[id].level)), sizeOf(f.meeting, ids.length));
  for (const id of ids) pack = { ...pack, [id]: win(pack[id], map, 0, 0).next };   // (its rupees: the stakes below)
  try {   // 0.11.1: ammo too, of a kind Link carries (fails open: no grant permission, nothing given)
    const am = ammoReward((it) => { try { return items.held(it) ?? 0; } catch { return 0; } }, sizeOf(f.meeting, ids.length), Math.random());
    if (am) { items.grant(am.item, { count: am.count }).catch(() => { /* not given */ }); talk([`They dropped ${am.count} ${am.name}.`]); log.info(`nemesis: ammo ${am.item} x${am.count}`); }
  } catch (e) { log.warn(`nemesis: ammo not given: ${e instanceof Error ? e.message : String(e)}`); }
  if (f.meeting === "trial" && trialRoom && !story.trials.includes(trialRoom)) { story = { ...story, trials: [...story.trials, trialRoom] }; talk([`The ${trialRoom} Trial's guardian falls.`]); }
  if (f.meeting) story = f.meeting === "shadow" ? shadowWon(story, map) : storyWon(story, f.meeting);
  const won0 = f.meeting === "terror" ? regionHere() : undefined;
  if (won0 && !story.regions.includes(won0.id)) { story = { ...story, regions: [...story.regions, won0.id] }; talk(SCRIPT.terrorFled); talk(SCRIPT[`${won0.id}Freed`]); }   // 0.10: the region is free
  if (f.meeting === "shadow" && map.startsWith("InsideGanonCastle")) talk(SCRIPT.ganonBeaten);
  story = pursuing ? { ...story, hunting: [] } : unhunt(story, ids);   // beaten: back to its chance (0.11.21: a pursuit's area nemesis beaten ends the whole hunt)
  const g = gain(st?.rupees ?? 0, story.debt, pay, st?.maxRupees ?? 99);
  story = { ...story, debt: g.debt };
  save();
  player.set({ rupees: g.rupees, ...(st?.maxLife ? { life: st.maxLife } : {}) });
  lastRupees = g.rupees;
  buff?.remove();
  buff = rules.damageTaken.add({ scale: 0.75 });
  buffUntil = frame + BUFF_SECONDS * 60;
  const who = f.meeting === "shadow" ? "Shadow Link fades" : f.meeting === "ambush" ? "Rhasgar and his minions fall" : f.meeting === "terror" ? "Rhasgar's gang flees the region" : f.meeting === "boss" || f.meeting === "gang" ? "The nemeses fall" : `${kind(f.members[0].id).name} falls`;
  ui.notify(`${who}: ${pay} rupees${story.debt ? ` (debt left: ${story.debt})` : ""}, full health, and hits hurt less for a while`, { seconds: 6 });
  log.info(`nemesis: ${f.meeting ?? f.members[0].id} beaten in ${map}: levels ${f.members.map((m) => `${m.id} ${pack[m.id].level}`).join(", ")}`);
  for (const m of f.members) corpses.push({ key: m.key, at: frame + 300 });   // their deaths play, then they go
  fight = null;
  clearRules();
  if (opt("force") && !f.meeting) { want = { meeting: null, kinds: KINDS }; spawnAt = frame + 1200; }
  const nextM = testPick() ? null : f.meeting === "gang" || f.meeting === "boss" || f.meeting === "terror" ? storyMeeting(map, game.state().age === "adult", progress(), story) : null;
  if (nextM?.id === "shadow" && SHADOW_SAFE) { want = { meeting: nextM, kinds: nextM.kinds }; spawnAt = frame + 300; log.info(`nemesis: ${map}: the mercenaries summon Shadow Link`); }
  if (testPick() && !testWon) { testWon = true; if (testPick() === "town" && f.meeting === "boss") { want = { meeting: { id: "shadow", kinds: [kind("Shadow")] }, kinds: [kind("Shadow")] }; spawnAt = frame + 300; log.info(`nemesis: ${map}: test town: Shadow Link after the team`); } }   // 0.11   // the test toggle: again 20 s later
};

// 0.11.3, from the in-game test: a Gerudo thief's death runs the game's own defeat event (play stops ~40 s, the map
// reloads, the other nemeses are taken). Vessa never reaches 0: one hit on her is at most GERUDO_OUT - 1, and at
// GERUDO_OUT or less she leaves the fight, beaten.
actors.damaged.on((e) => {
  if (fight && e.sourceKind === "player" && (fight.members.some((m) => m.key === e.key) || minions?.keys.includes(e.key))) {
    hurtAt[e.key] = frame;
    const hm = fight.members.find((m) => m.key === e.key); if (hm && e.life > 0) hm.life = e.life;   // 0.11.15: left to his hurt and knockback a moment (no step, no pull)
    if (frame - (hitLogAt[e.key] ?? -9999) > 300) { hitLogAt[e.key] = frame; log.info(`nemesis: Link hits ${e.key}: ${e.amount ?? "?"}, life ${e.life ?? "?"}`); }
  }
  const g = fight ? gerudoOut(fight.members, e.key, e.life, e.sourceKind) : undefined;
  if (g) {
    g.down = true;
    try { actors.remove(e.key); } catch { /* gone */ }
    log.info(`nemesis: ${g.id} beaten (taken out before the game's Gerudo defeat event)`);
    if (fight!.members.every((x) => x.down)) won();
    return;
  }
  if (minions?.phantom && e.sourceKind === "player" && minions.keys.includes(e.key)) {   // 0.11: a phantom: gone at the first hit
    try { actors.remove(e.key); } catch { /* gone */ }
    minionGone(e.key); return;
  }
  if (e.sourceKind !== "player" || e.life !== 0 || e.type === "Player") return;
  const m = fight?.members.find((x) => x.key === e.key && !x.down);   // decided here, not in died: damaged comes after died
  if (m) { m.down = true; if (fight!.members.every((x) => x.down)) won(); return; }
  if (minions?.keys.includes(e.key)) { minionGone(e.key); return; }
  if (!fight) { const r0 = pack.Rhasgar; pack = { ...pack, Rhasgar: { ...r0, killsSince: r0.killsSince + 1 } }; }
});

actors.died.on((e) => {   // the Iron Knuckle (Nabooru) beaten: Vessa's second meeting can come
  if (e.type === "Enemy_MiddleBoss_IronKnuckle_Nabooru" && !story.knuckle) { story = { ...story, knuckle: true }; save(); log.info("nemesis: the Iron Knuckle is beaten"); }
});

// Link's death is only a loss once it sticks: a bottled fairy revives him (the game still sends died, then gives his
// life back). Decided in update: life back in play = revived, the fight goes on; still 0 after 15 s, or a load (the
// game over's continue) = beaten. 0.9.1, from play: a fairy revive had taken 50 rupees and sent Rhasgar away.
let fellAt = -1;
const REVIVE_WAIT_S = 15;
const BACK_MAX = 3;   // 0.9.3: respawns a fight after the game removes a nemesis
actors.died.on(() => { if (fight && fellAt < 0) fellAt = frame; }, { type: "Player" });
const linkFell = (): void => {   // a roaming one wins (down a level, never again here); a story one waits for him
  fellAt = -1;
  if (!fight) return;
  const ids = [...new Set(fight.members.map((m) => m.id))];
  const amount = stake(Math.max(...ids.map((id) => pack[id].level)), sizeOf(fight.meeting, ids.length), game.state().age !== "adult");
  const slot = storage.save.slot();   // 0.11.6: taken when play is back (dueStake), kept in the profile store: a continue keeps it
  if (slot !== null && !testPick()) try {
    const was = storage.profile.get(STAKE_KEY) as Stake | null;   // one not taken yet (a second fall first): both
    storage.profile.set(STAKE_KEY, { slot, amount: amount + (was?.slot === slot ? was.amount : 0), by: ids.join("+") });
  } catch { /* fail open */ }
  log.info(`nemesis: Link beaten by ${ids.join("+")}: ${amount} rupees owed, taken when play is back`);
  story = unhunt(story, ids);   // it won: the hunt is over
  if (!fight.meeting) for (const id of new Set(fight.members.map((m) => m.id))) pack = { ...pack, [id]: loss(pack[id], map) };
  else for (const id of new Set(fight.members.map((m) => m.id))) pack = { ...pack, [id]: { ...pack[id], level: Math.max(0, pack[id].level - 1) } };
  save();
  end("Link fell");
  map = "";   // 0.11.5: the game over's continue reloads the same map, often between two polls: decide again there (a story fight comes back)
};

// 0.9.1: a wave of minions round Link (fail open: a refused spawn is skipped); the next once this one is down.
const minionGone = (key: string): void => {
  if (!minions) return;
  minions.keys = minions.keys.filter((k) => k !== key);
  if (!minions.keys.length && minions.wave < minions.waves.length) minions.at = frame + 180;
};
const callWave = async (): Promise<void> => {
  const mw = minions, f = fight;
  if (!mw || !f || mw.wave >= mw.waves.length) return;
  const c = player.state()?.position;
  if (!c) { mw.at = frame + 60; return; }   // 0.11.13: Link's place not read: the wave waits a second (it was skipped)
  const wave = mw.waves[mw.wave++];
  const room = roomLeft(game.state().age === "adult", f.members.filter((m) => !m.down).length, mw.keys.length, f.meeting === "shadow" ? 0 : shadowsUp());   // 0.11.16: SE's Shadow Link counts too   // 0.11.13: 3 / 4 on the field, all counted
  log.info(`nemesis: wave ${mw.wave} of ${mw.waves.length}: ${wave.join(", ")} (room ${room}, Link ${c ? "here" : "unknown"})`);
  if (!c) return;
  const already = new Set(wave.filter((t) => has(t)));   // the map's own: no cap on them (the rule is by type)
  const level = pack.Rhasgar?.level ?? 0;
  for (let i = 0; i < Math.min(room, wave.length); i++) {
    const a = (i * 2 * Math.PI) / wave.length + mw.wave;
    try {
      const key = await actors.spawn({ type: wave[i], position: (await placeNear(c, 5, a)).at });   // 0.11.7: place.ts, round Link
      if (key && minions === mw) {
        mw.keys.push(key); watchSpawn(key, 0, wave[i]);
        const t = wave[i], me = actors.list({ key, limit: 1 })[0];
        if (!already.has(t) && !capped.has(t) && me?.maxLife) {   // 0.11.6: never a one-shot
          capped.add(t);
          live.push(rules.damageDealt.add({ max: minionCap(me.maxLife, level), where: { target: t, sourceKind: "player" } }),
            rules.damageTaken.add({ scale: MINION_HIT, where: { source: { owner: t } } }));   // 0.11.11: the user: "make them do more damage"
        }
      }
    } catch (e) { log.warn(`nemesis: minion ${wave[i]} refused: ${e instanceof Error ? e.message : String(e)}`); }
  }
  if (mw.keys.length) ui.notify(mw.wave === 1 ? "Rhasgar's minions burst out!" : "More minions answer Rhasgar's call!", { seconds: 4 });
  log.info(`nemesis: ambush wave ${mw.wave}: ${mw.keys.length} of ${wave.length}`);
};

update.on((f) => {
  frame = f.frame;
  if (frame % 1800 === 900) tellJournal();
  if (watch.length && game.state().mode === "play") runWatch();   // 0.11.7: each spawn looked at 1 s on
  if (frame % 60 === 20 && !fight && !want && map.startsWith("InsideGanonCastle") && opt("on") && opt("story") && game.state().mode === "play") {   // 0.11: trial rooms
    const c = player.state()?.position, room = c ? roomAt(c.x, c.y, c.z) : null;
    if (room && !story.trials.includes(room) && !has(kind(TRIAL_BOSS[room]).base)) {
      if (trialRoom !== room) talk([`The ${room} Trial: ${kind(TRIAL_BOSS[room]).name} guards it.`]);   // once a room, not every retry
      trialRoom = room; want = { meeting: { id: "trial", kinds: [kind(TRIAL_BOSS[room])] }, kinds: [kind(TRIAL_BOSS[room])] }; spawnAt = frame + 60;
      log.info(`nemesis: trial room ${room}: ${TRIAL_BOSS[room]}`);
    }
  }
  if (frame % 30 === 10 && !fight && !want && !rebelTried && map === "Market_Child" && opt("on") && game.state().mode === "play") {   // 0.11.8: Varek at the Temple of Time
    const c = player.state()?.position;
    const test = testPick() === "rebel" && !testWon && !!c && atTemple(c.x, c.z);   // the test pick: a save with the Door of Time open forces him
    if (c && (test || (opt("story") && !testPick() && rebelDue(map, game.state().age === "adult", progress(), story, c.x, c.z)))) {
      rebelTried = true; story = visit(story, map, false); save();
      want = { meeting: { id: "rebel", kinds: TEMPLE_GANG.map(kind) }, kinds: TEMPLE_GANG.map(kind) }; spawnAt = frame + 30;
      log.info(`nemesis: Temple of Time (${c.x.toFixed(1)}, ${c.z.toFixed(1)}): story meeting rebel${test ? " (test)" : ""}`);
    }
  }
  if (frame % 30 === 20 && !fight && !want && !rebelTried && map === "Market_Adult" && opt("on") && opt("story") && game.state().mode === "play") {   // 0.11.17: the first adult fight
    const c = player.state()?.position;
    if (c && awakenDue(map, game.state().age === "adult", story, c.x, c.z)) {
      rebelTried = true;
      want = { meeting: { id: "awaken", kinds: [kind("Shadow")] }, kinds: [kind("Shadow")] }; spawnAt = frame + 30;
      log.info(`nemesis: Temple of Time (${c.x.toFixed(1)}, ${c.z.toFixed(1)}): story meeting awaken (Shadow Link)`);
    }
  }
  if (frame % 15 === 5 && fight?.meeting === "awaken" && map === "Market_Adult" && game.state().mode === "play") {   // 0.11.17: "i cannot get out until i beat him"
    const me = actors.list({ type: "Player", limit: 1 })[0];
    if (me?.position && frame % 60 === 5) log.info(`nemesis: awaken pos ${me.position.x.toFixed(1)} ${me.position.y.toFixed(1)} ${me.position.z.toFixed(1)}`);   // 0.11.27: the door and chamber, read from play
    if (me?.position && !insideTemple(me.position.x, me.position.z) && actors.setPosition(me.actor, TEMPLE_FLOOR)) {
      ui.notify("Shadow Link blocks the way!", { seconds: 3 }); log.info(`nemesis: Link left the temple in the Shadow Link fight (${me.position.x.toFixed(1)} ${me.position.y.toFixed(1)} ${me.position.z.toFixed(1)}): put back`);
    }
  }
  if (frame % 30 === 25 && !fight && opt("on") && frame >= loreAt && game.state().mode === "play" && storage.save.slot() !== null) {   // 0.11.19: the townspeople's lore, Link by one of them
    const l = nextLore(map, story), c = l ? player.state()?.position : undefined;
    if (l && c) try {
      const npc = actors.list({ typePrefix: "Npc_", near: { position: c, within: 3 }, limit: 4 }).find((a) => !a.type.startsWith("Npc_Navi"));
      if (npc) { story = { ...story, heard: [...story.heard, l.key] }; save(); ui.notify(l.text, { seconds: 8 }); loreAt = frame + 1200; log.info(`nemesis: ${npc.type} tells ${l.key} in ${map}`); }
    } catch { /* fail open */ }
  }
  if (lines.length && frame >= lineAt && game.state().mode === "play") { ui.notify(lines.shift()!, { seconds: 5 }); lineAt = frame + 330; }
  if (frame % 60 === 45 && !story.back93 && game.state().mode === "play" && storage.save.slot() !== null && story.zora) {
    story = { ...hunt(story, ["Rhasgar"]), back93: true }; save();   // 0.9.3: the Rhasgar the game took at Zora's River follows Link
    log.info("nemesis: Rhasgar hunts Link again (taken by the game in 0.9.1)");
  }
  if (frame % 60 === 50 && !story.clawed && !story.fresh && story.met.includes("Rhasgar") && game.state().mode === "play" && storage.save.slot() !== null) {
    const r = player.state()?.rupees;   // once: a save paid at the old (bigger) rates gives some back, as the player asked
    if (r != null) try {
      const to = Math.max(0, r - CLAWBACK);
      player.set({ rupees: to }); lastRupees = to; story = { ...story, clawed: true }; save();
      ui.notify(`Nemesis rewards are smaller now: ${r - to} rupees of the old, bigger rewards are taken back.`, { seconds: 6 });
      log.info(`nemesis: clawback ${r} -> ${to}`);
    } catch { /* next second */ }
  }
  if (frame % 60 === 40 && !story.gift && fellAt < 0 && !fight && game.state().mode === "play" && !game.state().loading && storage.save.slot() !== null) try {
    const st = player.state(), owed = story.debt;   // 0.11.30: "give me full hearts and clear my debts", once a save (after a pending stake, or it would owe again)
    if (st?.maxLife && !storage.profile.get(STAKE_KEY)) {
      player.set({ life: st.maxLife }); story = { ...story, debt: 0, gift: true }; save();
      ui.notify(`Full hearts${owed ? `, and your debt of ${owed} rupees is cleared` : ""}.`, { seconds: 6 });
      log.info(`nemesis: gift: life ${st.life} -> ${st.maxLife}, debt ${owed} -> 0`);
    }
  } catch { /* next second */ }
  if (frame % 60 === 15 && owesRefund(story) && game.state().mode === "play" && storage.save.slot() !== null) {
    const st = player.state();
    if (st?.rupees != null) {   // once: the 0.9.0/0.9.1 fairy-revive bug's 50 rupees back
      const g = gain(st.rupees, story.debt, REFUND, st.maxRupees ?? 99);
      try {
        player.set({ rupees: g.rupees }); lastRupees = g.rupees;
        story = { ...story, debt: g.debt, refunded: true }; save();
        ui.notify(`Rhasgar's 50 rupees, wrongly taken when a fairy revived you, are back.`, { seconds: 6 });
        log.info(`nemesis: refund ${REFUND} rupees (${st.rupees} -> ${g.rupees})`);
      } catch { /* next second */ }
    }
  }
  if (fight?.backAt != null && frame >= fight.backAt && game.state().mode === "play" && !game.state().loading) {
    const f = fight; f.backAt = undefined; f.back = (f.back ?? 0) + 1;
    const c = player.state()?.position;
    for (const m of f.members.filter((x) => !x.down && !x.key)) {
      if (!c) { m.down = true; continue; }
      placeNear(c, 4, Math.random() * 6.28).then((pl) => actors.spawn({ type: `fdelaesp/nemesis:${m.id}`, position: pl.at }))   // 0.11.7: place.ts, not in the hill
        .then((key) => {
          if (!key || fight !== f) { m.down = true; return; }
          m.key = key; watchSpawn(key);
          const a = m.life ? actors.list({ key, limit: 1 })[0] : undefined, to = a ? keptLife(m.life, a.maxLife) : null;   // 0.11.23: Link's hits stay
          if (a && to !== null) try { actors.setLife(a.actor, to); } catch { /* fail open */ }
          log.info(`nemesis: ${m.id} back (${key})${to !== null ? `, life ${to} as it was` : ""}`);
        })
        .catch((e) => { m.down = true; log.warn(`nemesis: ${m.id} could not come back: ${e instanceof Error ? e.message : String(e)}`); });
    }
  }
  if (fellAt >= 0 && frame % 30 === 0) {
    const st = game.state(), life = player.state()?.life ?? 0;
    const was = afterFall(life, st.mode === "play" && !st.loading, (frame - fellAt) / 60, REVIVE_WAIT_S);
    if (!fight) fellAt = -1;
    else if (was === "revived") { fellAt = -1; log.info("nemesis: Link revived (a fairy): the fight goes on"); }
    else if (was === "beaten") linkFell();
  }
  if (minions && minions.at >= 0 && frame === minions.at + 600) log.info(`nemesis: wave waiting: fight ${!!fight}, mode ${game.state().mode}`);
  if (minions && fight && minions.at >= 0 && frame >= minions.at && game.state().mode === "play") {
    minions.at = -1;
    callWave().catch((e) => log.warn(`nemesis: wave failed: ${e instanceof Error ? e.message : String(e)}`));
  }
  if (buff && frame >= buffUntil) { buff.remove(); buff = null; }
  corpses = corpses.filter((c) => { if (frame < c.at) return true; try { actors.remove(c.key); } catch { /* gone */ } return false; });
  if (frame % 60 === 0) {
    const st = game.state();
    if (st.loading) { map = ""; spawnAt = -1; place = null; }      // a reload of the same map takes spawned actors with it
    else if (st.mode === "play" && st.map && st.map !== map) entered(st.map);
  }
  if (place && want && !fight && game.state().mode === "play") {
    const pos = place, w = want;
    place = null; want = null;
    let kinds = w.kinds;
    if (!w.meeting && !kinds.length) {   // a roaming one: which kind, now that the map's own enemies are out
      const p = progress();
      const t = (w.allow?.length ?? 0) >= 2 ? roamingTeam(story, p, Math.random(), Math.random()) : null;   // 0.11.2: a team only when 2+ kinds rolled in
      const k = pickKind(pack, map, p, has, Math.random(), w.allow);
      kinds = t && !t.some((x) => has(x.base) || pack[x.id].lost.includes(map)) ? t : k ? [k] : [];
      const reg = regionOf(map);   // 0.10: the mercenaries team up with the local lieutenant, half the time, once his region was freed
      if (kinds.length && reg && story.regions.includes(reg.id) && !has(kind(reg.lt).base) && Math.random() < 0.5) kinds = [...kinds, kind(reg.lt)];
      if (!kinds.length) { log.info(`nemesis: ${map}: none fits (locked, a boss room, all won here, or their enemies live here)`); return; }
    }
    spawnAll(pos, { meeting: w.meeting, kinds }).catch((e) => { clearRules(); log.warn(`nemesis: spawn failed: ${e instanceof Error ? e.message : String(e)}`); });
  }
  if (spawnAt >= 0 && frame >= spawnAt) {
    if (game.state().mode !== "play") { spawnAt = frame + 60; return; }   // a menu or an event: try again in 1 s
    spawnAt = -1;
    if (!fight && want && roamBlocked(want.meeting?.id, shadowsUp())) { log.info("nemesis: Shadow Link is here (Smart Enemies): no roaming nemesis on this map"); want = null; return; }   // 0.11.16: one boss at a time
    if (!fight && want && !want.meeting && frame < calmUntil) { log.info("nemesis: Link was just taken out of a locked boss's room: no ambush for now"); want = null; return; }   // the hunters stay on his trail
    if (!fight && want) findPlace().catch((e) => { want = null; log.warn(`nemesis: no place: ${e instanceof Error ? e.message : String(e)}`); });
  }
  if (frame % 60 === 0 && story.debt > 0 && game.state().mode === "play") {   // the debt: taken from rupees as they come in
    const now = player.state()?.rupees;
    if (now != null && lastRupees >= 0 && now > lastRupees) {
      const g = gain(lastRupees, story.debt, now - lastRupees, 1e9);
      try { player.set({ rupees: g.rupees }); story = { ...story, debt: g.debt }; save(); log.info(`nemesis: ${now - g.rupees} rupees to the debt, ${g.debt} left`); } catch { /* next second */ }
      lastRupees = g.rupees;
    } else if (now != null) lastRupees = now;
  } else if (frame % 60 === 0 && game.state().mode === "play" && !game.state().loading) lastRupees = player.state()?.rupees ?? lastRupees;   // 0.11.6: the game over's wallet reads 0
  if (frame % 60 === 50 && fellAt < 0 && game.state().mode === "play" && !game.state().loading && storage.save.slot() !== null) {   // 0.11.11: "give me back my rupies", once
    try {
      if (!storage.profile.get(RESTORE_KEY) && !storage.profile.get(STAKE_KEY)) {
        const st = player.state(), had = st?.rupees;
        if (had != null) {
          const to = restored(had, st?.maxRupees ?? 99);
          if (to === had || player.set({ rupees: to })) { storage.profile.set(RESTORE_KEY, { slot: storage.save.slot(), from: had, to }); log.info(`nemesis: refund: ${had} -> ${to} rupees (once)`); if (to > had) ui.notify(`Your ${to - had} rupees are back.`, { seconds: 5 }); }
        }
      }
    } catch { /* next second */ }
  }
  if (frame % 30 === 10 && fellAt < 0) {   // 0.11.6: a beaten Link's stake, once play is back: the wallet first, the rest owed
    const gs = game.state();
    let s: Stake | null = null;
    try { s = storage.profile.get(STAKE_KEY) as Stake | null; } catch { /* none */ }
    const t = s ? dueStake(s, storage.save.slot(), gs.mode === "play" && !gs.loading, player.state()?.rupees, story.debt) : null;
    if (s && t) try {
      const had = player.state()?.rupees ?? 0;
      player.set({ rupees: t.rupees }); lastRupees = t.rupees;
      story = { ...story, debt: t.debt }; save(); storage.profile.remove(STAKE_KEY);
      const names = s.by.split("+");
      ui.notify(`${names.length > 1 ? "The nemeses take" : `${kind(names[0]).name} takes`} ${had - t.rupees} rupees${t.debt ? `. You owe them ${t.debt}` : ""}`, { seconds: 6 });
      log.info(`nemesis: stake paid to ${s.by}: ${had} -> ${t.rupees} rupees, debt ${t.debt}`);
    } catch { /* not now: next half second */ }
  }
  if (frame % 60 === 0 && opt("on")) {
    const first = fight?.members.find((m) => !m.down);
    const him = first ? actors.list({ key: first.key, limit: 1 })[0] : undefined;
    try { drawBar(him?.life != null && him.maxLife ? him.life / him.maxLife : null); } catch (e) { log.warn(`nemesis: bar: ${e instanceof Error ? e.message : String(e)}`); }
  }
  // 0.11.6: they all come after Link, two at a time attack. 0.11.9 ("the other enemies are not focusing on me"): the API
  // has no aggro or target to set (actors.answer knows only isDead/isThrown/isPutAway), so every 2 frames: the two
  // with a turn are pulled in to 2.5 m, the waiting ones held 3.5..8 m and turned to face Link; turns rotate each 8 s.
  if (fight && frame % 2 === 0 && game.state().mode === "play") {
    const c = player.state()?.position;
    const keys = [...fight.members.filter((m) => !m.down && m.key).map((m) => m.key), ...(minions?.keys ?? [])];
    if (c) try {
      const gang = keys.flatMap((key) => { const a = actors.list({ key, limit: 1 })[0]; return a?.position ? [{ a, key, p: a.position, dist: Math.hypot(a.position.x - c.x, a.position.z - c.z) }] : []; });
      const before = turns;
      turns = attackers(gang, turns, frame);
      for (const k in turns) if (turns[k] !== before[k]) began[k] = turns[k];   // a turn given now
      for (const g of gang) {
        if (frame - (hurtAt[g.key] ?? -9999) < 45) continue;   // 0.11.15: just hit by Link: his hurt and knockback are his own
        const own = movesAlone(g.a.type), turn = engaged(turns, g.key, frame), v = own ? null : turn ? closeIn(g.p, c) : ringPush(g.p, c);   // 0.11.17: Shadow Link moves alone
        if (v) actors.setVelocity(g.a.actor, v);
        // its own AI overrides the velocity (the Bone Brothers held 8..20 m on their turn): a step by position too
        const step = 0;   // 0.11.22: no position steps for anyone ("the brothers look glitch"); far ones: the 12 m / 3 s put-by-Link
        if (step > 0) actors.setPosition(g.a.actor, { x: g.p.x + ((c.x - g.p.x) / g.dist) * step, y: g.p.y, z: g.p.z + ((c.z - g.p.z) / g.dist) * step });
        // the turn's clock waits until he is there, one turn's length at most (0.11.12: by when it was given)
        if (turn) turns[g.key] = holdTurn(turns[g.key], began[g.key] ?? turns[g.key], frame, g.dist > TURN_REACH);
        if (g.dist <= FAR) delete farSince[g.key];
        else if (!(g.key in farSince)) farSince[g.key] = frame;
        else if (frame - farSince[g.key] >= FAR_F) {   // 3 s beyond 12 m: put by Link through the safe placement
          delete farSince[g.key];
          const key = g.key, actor = g.a.actor, d = g.dist;
          placeNear(c, 3, Math.random() * 6.28, false).then((pl) => { if (actors.setPosition(actor, pl.at)) log.info(`nemesis: ${key} ${d.toFixed(1)} m off for 3 s: put by Link (${pl.how})`); }).catch(() => { /* fail open */ });
        }
        if (!turn && !own && frame % 30 === 0) actors.setRotation(g.a.actor, { yaw: yawTo(g.p, c), pitch: 0, roll: 0 });
      }
      if (frame % 300 === 0) log.info(`nemesis: turns: ${gang.filter((g) => engaged(turns, g.key, frame)).length} engaged of ${gang.length} (${gang.map((g) => `${g.key} ${g.dist.toFixed(1)} m${engaged(turns, g.key, frame) ? " swinging" : ""}`).join(", ")})`);
      if (frame % 120 === 0) for (const g of gang) checkPlaced(g.key, false).then((r) => { if (r.startsWith("moved")) log.info(`nemesis: ${g.key} put back by Link: ${r}`); }).catch(() => { /* fail open */ });
    } catch (e) { if (frame % 600 === 0) log.warn(`nemesis: turns: ${e instanceof Error ? e.message : String(e)}`); }
  }
  if (!fight || frame % 60 !== 0 || fight.backAt != null || fight.members.some((m) => !m.down && !m.key)) return;   // one coming back
  const up = fight.members.filter((m) => !m.down);
  const listed = up.map((m) => actors.list({ key: m.key, limit: 1 })[0]).filter(Boolean);
  if (!listed.length) {                                // a fresh spawn may not be listed yet: 3 misses in a row
    if (++missing < 3) return;
    end("lost"); log.info("nemesis: gone, not by Link's hand"); return;
  }
  missing = 0;
  if (fight.meeting) return;                           // a story fight does not give up
  const me = listed[0]!, p = player.state();
  if (me.position && p?.position && Math.hypot(me.position.x - p.position.x, me.position.z - p.position.z) > AWAY) {
    if (awaySince < 0) awaySince = frame;
    else if (frame - awaySince > LEAVE_AFTER * 60) end("Link ran off");
  } else awaySince = -1;
});

// A load (even of the same map: a warp, a void-out) takes spawned actors with it.
actors.removed.on((e) => {
  if (fellAt >= 0 && fight?.members.some((x) => x.key === e.key)) linkFell();   // the game over's reload: beaten
  if (minions?.keys.includes(e.key)) minionGone(e.key);
  const m = fight?.members.find((x) => x.key === e.key);
  if (!m || m.down) return;
  const st = game.state();
  if (st.loading && fellAt < 0) { end("map changed"); map = ""; return; }   // 0.11.3: a load takes him before entered() runs: he hunts Link from here (in game, 12-14: no hunt at all before)
  if (!st.loading && fellAt < 0 && (fight!.back ?? 0) < BACK_MAX) {   // 0.9.3: the game took him (a menu or an event stops play): back near Link
    m.key = ""; fight!.backAt = frame + 180;
    log.info(`nemesis: ${m.id} removed by the game (mode ${st.mode}): back in 3 s (${(fight!.back ?? 0) + 1} of ${BACK_MAX})`);
    return;
  }
  m.down = true;
  log.info(`nemesis: ${m.id} removed (mode ${st.mode}, loading ${st.loading})`);
  if (fight!.members.every((x) => x.down)) { if (!st.loading && fellAt < 0) end("lost"); else { fight = null; clearRules(); } }
  if (st.loading || st.mode !== "play") map = "";
});

log.info(`nemesis: on (story ${opt("story")}, every ${opt("every")}, all six medallions ${allSix(progress())})`);