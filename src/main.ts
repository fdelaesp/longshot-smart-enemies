// Smart Enemies: enemies that learn how you fight.
//
// While you fight, the mod reads the pad and the game's hit and block events and keeps thirteen habits per save slot
// (habits.ts), with a play-style label and a skill tier. At each learning step they go into the `style` setting, and
// the placements of smart kinds and open-field enemies of the maps you enter into `spots*` / `extras`; at the next
// start the content module (src/content.ts) recomposes the smart trees, swaps those placements and, for skilled
// players, places extra field enemies. While playing, only animation speed (a bandit over a Markov guess of your
// next move, live.ts) and damage (rules) change: the game builds its actors once, at start, so a tree cannot change
// mid-play, and nothing is moved, spawned or removed.

import { update } from "longshot/game";
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import input from "longshot/input";
import storage from "longshot/storage";
import settings from "longshot/settings";
import content from "longshot/content";
import log from "longshot/log";
import rules from "longshot/rules";
import { drawEnemyBars, drawLevel, hideHud } from "./hud.ts";
import { navi, say, sayFrame, sayHold, stopSay } from "./say.ts";
import { t } from "longshot/i18n";
import { dungeonsDone, rhasgarKey, shadowKey, rhasgarTick, shadowTick, startRhasgar, startShadow, stopShadow } from "./shadow.ts";
import { CEILING, NORMAL_MAX, setDamage, stopDamage } from "./caps.ts";
import { FROZEN_MS, type Seen, hitch, jEvent, jGlitch, stuck } from "./journal.ts";
import { itemFrame, itemUserKey, pickUse, setItemUser, stopItems } from "./items.ts";
import { gateBounce, gatesFrame, gatesTick, openGates, startGates } from "./gates.ts";
import { enterFx, fxFrame, fxHurt, stopFx } from "./fx.ts";
import { enterMini, miniFrame, onLinkGuard, onLinkHurt, startMini, stopMini } from "./mini.ts";
import type { Rule } from "longshot";
import { dropFor, filledBottles, isPrepared, readNeed } from "./drops.ts";
import { packFrame, packHurt } from "./pack.ts";
import { type Habits, keepRuns, pickHabits, pickRunId, KINDS, DUNGEON_FOES, DUNGEON_SPEED, DUNGEON_DAMAGE, addExtras, addTempleExtras, isDungeon, isOpenField, addSpots, emptyWindow, encodeStyle, extrasText, fresh, fromStored, decodeStyle, learn, parseExtras,
  parseSpots, pickAttackButton, skill, spotsText, stepArchetype, stepTier } from "./habits.ts";
import { ARMS, type Chain, DAMAGE_BY_TIER, type Move, choose, contextOf, newBandit, observe, predict, reward, vectors } from "./live.ts";

const THINK_EVERY = 6;        // frames between looks at the fight (10 a second at 60 fps)
const FIGHT_RANGE = 10;       // metres: an enemy this near means Link is fighting
const WHIFF_FRAMES = 24;      // a swing with no hit dealt within this many frames is a whiff
const LEARN_EVERY = 20;       // seconds of fighting between learning steps
const COUNTER_FRAMES = 45;    // a hit this soon after a block answers it
const SPIN_FRAMES = 40;       // the attack button held this long, then let go, is a charged spin attack
const STICK = 0.5;            // stick deflection that counts as pushed
const CLOSE_RANGE = 3;        // metres: an enemy this near is a close fight
const RANGED = new Set(["arrow", "slingshotBullet", "hookshot", "boomerang"]);
const ITEM = new Set(["bomb", "hammer", "fire"]);
const LIVE_EVERY = 600;       // frames between the live bandit's picks (10 s)
// The smart copies' actor files (the content module's `content.actor` names them from the mod's id).
// ponytail: written out, not passed: the content module cannot hand values to this one. Check the log if the id changes.
// Iron Knuckles keep the game's tree (theirs waits for its room's event: spawned elsewhere, smart or not, they stay
// seated), but get the live speed and the tier damage like the smart kinds.
const HARD = ["Enemy_IronKnuckle_Silver", "Enemy_IronKnuckle_Black", "Enemy_IronKnuckle_White", "Enemy_MiddleBoss_IronKnuckle_Nabooru"];
const SMART_FILES = [...KINDS.map((k) => `Enemy_M0ff06b13_${k.copy}`), ...HARD];
const SAVE_KEY = "habits.v1";
// 0.7.24: the playthrough's id lives in the save (copied into every autosave of it); its habits also live in the
// profile store under that id, written at each learning step, so reloads and autosave slots never drop them.
const RUN_KEY = "run.id", RUNS_KEY = "habits.byRun", SLOT_RUN_KEY = "run.bySlot";
let runId = "";
const runHabits = (): Record<string, Habits> => {
  const v = storage.profile.get(RUNS_KEY);
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, h]) => [k, fromStored(h)]));
};

let habits: Habits = fresh();
let frame = 0;
// Journal (journal.ts): the enemies whose hits must stay under NORMAL_MAX, and the stuck check's memory.
const OURS = new Set<string>([...KINDS.map((k) => k.actor as string), ...DUNGEON_FOES, "Enemy_MiddleBoss_DarkLink", "Enemy_MiddleBoss_GerudoThief"]);
const seenStuck: Seen = new Map();
let lastWall = Date.now();
let lastHurt = -1e9, lastLife = -1, lastHitLife = -1;
let pendingWhiff = -1;        // frame of an attack press not yet judged
let hitSince = false;
const pressedAt: Record<string, number> = { a: -1e9, b: -1e9, x: -1e9, y: -1e9 };
const votes: Record<string, number> = {};
let prevButtons: Record<string, boolean> = {};
let win = emptyWindow();
let lastBlock = -1e9;         // frame of the last block not yet answered
let attackHeldFrom = -1;      // frame the attack button went down, while it is held
let targeting = false;        // Z-target (ZL or L) held
let stickX = 0;
let fighting = false;         // an enemy within FIGHT_RANGE at the last look: only then is anything counted
let errors: number[] = [];
let off = false;
let lastStats = 0;
const seenMaps = new Set<string>();
// live learning
const chain: Chain = new Map();
let prev2: Move | null = null, prev1: Move | null = null;
const bandit = newBandit();
let arm = -1, armCtx = 0, liveFight = 0, hurtSince = false;
let damageRules: Rule[] = [], damageScale = -1;
let dungeonRules: Rule[] = [], inDungeon = false;
let lastDist = -1, lastStepMove = -1e9;   // nearest enemy distance at the last look; frame of the last K/F move

const get = (id: string): unknown => {   // ponytail: any id: the KINDS name their own spots settings
  try { return settings.get(id as Parameters<typeof settings.get>[0]); } catch { return null; }
};
const learning = (): boolean => get("smart") !== false && get("learn") !== false;
let lastShownArm = -1;
/** The "Show what it learns" toggle: a note on screen, and always the same line in the log. */
const show = (key: string, vars: Record<string, string | number>): void => {
  log.info(`smartenemies: show: ${key} ${JSON.stringify(vars)}`);
  const v = get("show");
  if (v === true || v === 1) say(key, { seconds: 4, vars });
};
const gatesOn = (): boolean => get("gates") !== false && get("gates") !== 0;
let gateMap = "";
const miniOn = (): boolean => get("mini") !== false && get("mini") !== 0;
const hudOn = (): boolean => get("hud") !== false && get("hud") !== 0;
const dropsOn = (): boolean => get("drops") !== false && get("drops") !== 0;
// 0.8.0: preparation, judged once per dungeon visit: a filled bottle and owned ammo at half or more.
let prepared = false, prepMap = "";
const prepCheck = (map: string): void => {
  if (map === prepMap) return;
  prepMap = map;
  if (!isDungeon(map)) { prepared = false; return; }
  const filled = filledBottles(), need = readNeed();
  prepared = isPrepared(filled, need);
  log.info(`smartenemies: ${map}: ${prepared ? "came prepared" : "not prepared"} (filled bottles ${filled}, arrows ${need.arrows?.have ?? "-"}/${need.arrows?.max ?? "-"}, bombs ${need.bombs?.have ?? "-"}/${need.bombs?.max ?? "-"})`);
  if (prepared) navi("prep-ready", map, "navi.prep.ready");   // 0.10.1: no bottle/ammo nags (the user: "too long", "nothing to do with what was happening")
};
/** 0.10.1: the style message once per value: at load and the first learning step both showed it (same style). */
let styleShown = "";
const showStyle = (): void => {
  const k = `${habits.arch}/${habits.tier}`;
  if (k === styleShown) return;
  styleShown = k;
  show("msg.style", { style: t(`style.${habits.arch}`), tier: habits.tier });
};
let lateAt = -1;
const debug = (): boolean => get("debug") === true || get("debug") === 1;

/** Fail open: everything the mod put on the game taken off (its rules, animation speeds, filters, windows). */
const releaseAll = (): void => {
  for (const f of [openGates, stopMini, stopFx, stopShadow, stopSay, stopItems, stopDamage, () => {
    for (const r of [...damageRules, ...dungeonRules]) { try { r.remove(); } catch { /* gone */ } }
    damageRules = []; dungeonRules = []; damageScale = -1;
    actors.setAnimationRules([]);
  }]) { try { f(); } catch { /* best effort: the rest still go */ } }
};

/** The journal's checks, once a second: our enemies stuck near Link, and Link's life at 0 with no hit (our own writes). */
const journalFrame = (): void => {
  const p = player.state();
  if (!p?.position) return;
  const now = Date.now();
  for (const e of actors.list({ typePrefix: "Enemy_", near: { position: p.position, within: 10 }, limit: 12 })) {
    if (!e.position || !(String(e.file ?? "").startsWith("Enemy_M0ff06b13_") || e.type === "Enemy_MiddleBoss_DarkLink")) continue;
    if (e.type === "Enemy_ReDead" && /^(Wait|Crouch)$/.test(String(e.behaviour))) continue;   // 0.10.2: a ReDead waits in place until Link comes near: not stuck
    if (stuck(seenStuck, String(e.key), String(e.behaviour), e.position.x, e.position.z, now))
      jGlitch("stuck", { type: e.type, file: e.file, bhv: String(e.behaviour), map: game.state().map });
  }
  const pad = input.pad.state();   // Link frozen: the stick held, Link in place (same check as the enemies', 20 s)
  const pushed = pad.connected && Math.hypot(pad.left.x, pad.left.y) > 0.6;
  if (stuck(seenStuck, "link", pushed ? "push" : `free${now}`, p.position.x, p.position.z, now, FROZEN_MS))
    jGlitch("link-frozen", { map: game.state().map, x: Math.round(p.position.x), z: Math.round(p.position.z) });
  // only the drop to 0 (checked once a second, so a hit up to 1.5 s before counts): not the game over that follows
  if (p.life === 0 && lastLife > 0 && frame - lastHurt > 90 && lastHitLife !== 0) jGlitch("life-0-no-hit", { map: game.state().map, from: lastLife });
  lastLife = p.life ?? -1;
};

const guard = (what: string, fn: () => void): void => {
  if (off) return;
  try { fn(); } catch (e) {
    const now = Date.now();
    errors = errors.filter((t) => now - t < 60_000);
    errors.push(now);
    log.warn(`smartenemies: ${what} failed: ${e instanceof Error ? e.message : String(e)}`);
    if (e instanceof Error && e.name === "LimitError") jGlitch("rule-limit", { what, msg: e.message });   // 64 rules a mod (rules.d.ts)
    jGlitch("error", { what, msg: e instanceof Error ? e.message : String(e) });
    if (errors.length >= 5) {
      off = true;
      releaseAll();
      jGlitch("auto-off", { errors: errors.length });
      log.error("smartenemies: 5 errors in a minute: switched off until the game restarts");
    }
  }
};

const loadHabits = (): void => guard("load", () => {
  const stored = storage.save.get(SAVE_KEY);
  if (debug()) sayHold(30);   // test runs: messages stay up long enough for a screenshot
  // ponytail: debug only, so a test run starts at the style setting's tier (no save holds habits there).
  const id = storage.save.get(RUN_KEY), slot = storage.save.slot(), bySlot = storage.profile.get(SLOT_RUN_KEY);
  runId = pickRunId(id, bySlot, slot, `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`);
  if (id !== runId && game.state().mode !== "title") storage.save.set(RUN_KEY, runId);   // committed with the next save, then in every autosave
  if (slot !== null && game.state().mode !== "title") {   // 0.10.2: kept at once, for a death reload before the game saves
    const m = bySlot && typeof bySlot === "object" ? bySlot as Record<string, string> : {};
    if (m[String(slot)] !== runId) storage.profile.set(SLOT_RUN_KEY, { ...m, [String(slot)]: runId });
  }
  const fromRun = runHabits()[runId] ?? null;
  habits = stored == null && fromRun == null && debug() ? decodeStyle(get("style")) : pickHabits(fromStored(stored), fromRun);
  if (debug()) log.info(`smartenemies: habits ${JSON.stringify(habits)}`);
  if (habits.seconds > 0 && storage.save.slot() !== null) {
    log.info(`smartenemies: style learned: ${habits.arch} (tier ${habits.tier}, ${Math.round(habits.seconds)} s of play, run ${runId}${fromRun && fromRun === habits ? ", from the profile" : ""})`);
    showStyle();
  }
});

const saveHabits = (): void => guard("save", () => {
  if (storage.save.slot() !== null) storage.save.set(SAVE_KEY, habits);
  if (runId) storage.profile.set(RUNS_KEY, keepRuns({ ...runHabits(), [runId]: habits }));
  const style = encodeStyle(habits);
  if (get("style") !== style) settings.set("style", style);
});

const move = (m: Move): void => {
  observe(chain, prev2, prev1, m);
  prev2 = prev1;
  prev1 = m;
};

/** Every 10 s: rewards the last speed if it got a hit on Link in a fight, then picks the next from what the chain
 *  thinks the player does next. Only animation speed and damage (rules): the trees are fixed until the next start. */
const liveStep = (): void => {
  if (get("live") === false || get("smart") === false) return;
  if (arm >= 0 && liveFight > 0) reward(bandit, armCtx, arm, hurtSince);
  hurtSince = false;
  const fought = liveFight > 0;
  liveFight = 0;
  if (!fought && arm >= 0) return;
  armCtx = contextOf(predict(chain, prev2, prev1));
  arm = choose(bandit, armCtx);
  if (arm !== lastShownArm) { show("msg.speed", { rate: ARMS[arm] }); lastShownArm = arm; }
  const v = vectors(habits);
  const rate = Math.min(1.6, Math.round(ARMS[arm] * v.enemy.rate * 100) / 100);   // 1.88 seen uncapped: too fast to read
  const ok = setSpeeds(rate);
  const scale = Math.round(DAMAGE_BY_TIER[habits.tier] * v.enemy.damage * 20) / 20;   // 0.05 steps: few re-adds
  if (scale !== damageScale) {
    damageScale = scale;
    addDamageRules();
  }
  if (debug()) {
    const dots = (o: Record<string, number>) => Object.entries(o).map(([k, x]) => `${k}=${x.toFixed(2)}`).join(",");
    log.info(`smartenemies: live ctx=${armCtx} rate=${rate} rules=${ok} tier=${habits.tier} damage=x${scale} attack[${dots(v.attack)}] defense[${dots(v.defense)}]`);
  }
};

/** Animation speed: the smart ones at the live rate; in a dungeon (Harder dungeons on) 15% faster, with the
 *  first 5 of the dungeon's regulars (16 rules at most: 10 smart + 5; ponytail: the 5 most common, the rest at
 *  their own speed, more when the rule limit grows). Their damage rule covers all of DUNGEON_FOES. */
let lastRate = 1;
const setSpeeds = (rate: number): boolean => {
  lastRate = rate;
  const k = inDungeon ? DUNGEON_SPEED : 1;
  const extra = inDungeon ? DUNGEON_FOES.slice(0, 5).map((file) => ({ file, rate: k })) : [];
  return actors.setAnimationRules([...SMART_FILES.map((file) => ({ file, rate: Math.round(rate * k * 100) / 100 })), ...extra]);
};

/** The live damage rule at damageScale (the skill tier x how predictable Link fights): 0.10.1, every enemy's hits
 *  (the user: "make sure all the enemies have learned from me"), one rule for all (it was one per smart kind only);
 *  the half-of-Link cap (caps.ts) still holds after it. The old one removed first. */
const addDamageRules = (): void => {
  for (const r of damageRules) r.remove();
  damageRules = [];   // 0.10.2: folded into caps.ts's per-type rules (setDamage's learned), so it skips non-enemy hits
};
const addDungeonRules = (): void => {
  for (const r of dungeonRules) r.remove();
  dungeonRules = inDungeon ? DUNGEON_FOES.map((owner) =>
    rules.damageTaken.add({ scale: DUNGEON_DAMAGE.scale, max: NORMAL_MAX, where: { source: { owner } } })) : [];
};

/** On each map: inside a dungeon, its enemies hit harder (one rule per kind). */
const enterMap = (map: string): void => {
  const want = get("smart") !== false && get("hard_dungeons") !== false && isDungeon(map);
  if (want === inDungeon) return;
  inDungeon = want;
  addDungeonRules();
  setSpeeds(lastRate);
  log.info(`smartenemies: ${map}: ${want ? `harder dungeon (damage x${DUNGEON_DAMAGE.scale}, speed x${DUNGEON_SPEED})` : "dungeon rules off"}`);
};

/** Notes the map's Lizalfos placements, for the content module to swap at the next start. */
const scanMap = (map: string): void => {
  if (!map || seenMaps.has(map) || get("smart") === false) return;
  seenMaps.add(map);
  log.info(`smartenemies: map ${map}`);
  if (get("scaling") !== false && isOpenField(map)) {   // a field's placements only: a whole list costs ~20 ms
    content.read.placements(map).then((list) => guard("extras", () => {
      if (!list?.length) return;
      const extras = parseExtras(get("extras"));
      if (addExtras(extras, list)) {
        settings.set("extras", extrasText(extras));
        log.info(`smartenemies: field enemies of ${map} noted for skilled play${debug() ? `: ${extrasText(extras)}` : ""}`);
      }
    }), (e) => log.warn(`smartenemies: placements of ${map}: ${e instanceof Error ? e.message : String(e)}`));
  }
  if (miniOn() && map === "GerudoTrainingGround") {   // its fighting rooms get a smart miniboss beside a fighter
    content.read.placements(map).then((list) => guard("gtg", () => {
      if (!list?.length) return;
      const extras = parseExtras(get("gtg_extras"));
      if (addTempleExtras(extras, list)) {
        settings.set("gtg_extras", extrasText(extras));
        log.info(`smartenemies: ${map}: miniboss spots noted${debug() ? `: ${extrasText(extras)}` : ""}`);
      }
    }), (e) => log.warn(`smartenemies: placements of ${map}: ${e instanceof Error ? e.message : String(e)}`));
  }
  if ((get("temples") === true || get("temples") === 1) && isDungeon(map)) {
    content.read.placements(map).then((list) => guard("temples", () => {
      if (!list?.length) return;
      const extras = parseExtras(get("temple_extras"));
      if (addTempleExtras(extras, list)) {
        settings.set("temple_extras", extrasText(extras));
        log.info(`smartenemies: ${map}: spots for mixed enemies noted${debug() ? `: ${extrasText(extras)}` : ""}`);
      }
    }), (e) => log.warn(`smartenemies: placements of ${map}: ${e instanceof Error ? e.message : String(e)}`));
  }
  for (const { actor, spots: key } of KINDS) {
    content.read.placements(map, { actor }).then((list) => guard("spots", () => {
      if (!list?.length) return;
      const spots = parseSpots(get(key));
      if (addSpots(spots, list.map((p) => ({ file: p.file, id: p.id })))) {
        settings.set(key, spotsText(spots));
        log.info(`smartenemies: ${list.length} ${actor} in ${map}: smart from the next start`);
      }
    }), (e) => log.warn(`smartenemies: placements of ${map}: ${e instanceof Error ? e.message : String(e)}`));
  }
};

const think = (): void => {
  const p = player.state();
  if (!p?.position) return;
  const near = actors.list({ typePrefix: "Enemy_", near: { position: p.position, within: FIGHT_RANGE }, nearest: true, limit: 1 });
  fighting = near.length > 0;
  if (hudOn()) drawEnemyBars(fighting ? actors.list({ typePrefix: "Enemy_", near: { position: p.position, within: 15 }, nearest: true, limit: 8 }) : [], frame);
  if (!fighting) { lastDist = -1; return; }
  const e = near[0].position;
  const dist = e ? Math.hypot(e.x - p.position.x, e.z - p.position.z) : -1;
  if (dist >= 0 && lastDist >= 0) {   // 0.1 s apart: more than 0.25 m is moving with purpose (walk ~ 0.3 m per look)
    const moved = dist - lastDist;
    if (Math.abs(moved) > 0.25) {
      if (moved > 0) win.kiteSeconds += THINK_EVERY / 60; else win.rushSeconds += THINK_EVERY / 60;
      if (frame - lastStepMove >= 60) { move(moved > 0 ? "K" : "F"); lastStepMove = frame; }   // one per second at most
    }
  }
  lastDist = dist;
  win.seconds += THINK_EVERY / 60;
  liveFight += THINK_EVERY / 60;
  if (actors.list({ typePrefix: "Enemy_", near: { position: p.position, within: CLOSE_RANGE }, limit: 1 }).length)
    win.closeSeconds += THINK_EVERY / 60;
  if (targeting && Math.abs(stickX) > STICK) win.strafeSeconds += THINK_EVERY / 60;
  if (win.seconds < LEARN_EVERY) return;
  if (learning()) {
    const was = habits.arch, tierWas = habits.tier;
    habits = stepArchetype(stepTier(learn(habits, win)), win.hits + win.kills > 0);
    habits = { ...habits, attackButton: pickAttackButton(votes, habits.attackButton) };
    if (habits.arch !== was || habits.tier !== tierWas) {
      log.info(`smartenemies: play style now ${habits.arch} (tier ${habits.tier})`);
      showStyle();
    }
    saveHabits();
    if (debug()) log.info(`smartenemies: learned ${JSON.stringify(habits)}`);
  }
  win = emptyWindow();
};

const watchPad = (): void => {
  const pad = input.pad.state();
  if (!pad.connected) return;
  const b = pad.buttons as unknown as Record<string, boolean>;
  targeting = !!(b.zl || b.l);
  stickX = pad.left.x;
  if (!fighting) {             // out of a fight: keep the pad's state, count nothing
    prevButtons = { a: b.a, b: b.b, x: b.x, y: b.y };
    attackHeldFrom = -1;
    pendingWhiff = -1;
    return;
  }
  const atk = habits.attackButton;
  for (const k of ["a", "b", "x", "y"]) {
    if (b[k] && !prevButtons[k]) {
      pressedAt[k] = frame;
      if (k === atk) {
        win.presses++;
        attackHeldFrom = frame;
        if (pendingWhiff < 0) { pendingWhiff = frame; hitSince = false; }
      } else if (k === "a" && targeting) {
        // Jump while Z-targeting: stick sideways or back is a sidehop or backflip, forward or still a jump attack.
        if (Math.abs(pad.left.x) > STICK || pad.left.y < -STICK) { win.dodges++; move("D"); }
        else { win.jumpslashes++; move("J"); }
      }
    }
  }
  if (!b[atk] && prevButtons[atk] && attackHeldFrom >= 0) {
    if (frame - attackHeldFrom >= SPIN_FRAMES) { win.spins++; move("S"); }
    attackHeldFrom = -1;
  }
  prevButtons = { a: b.a, b: b.b, x: b.x, y: b.y };
  if (pendingWhiff >= 0 && frame - pendingWhiff >= WHIFF_FRAMES) {
    if (!hitSince) { win.whiffs++; move("W"); }
    pendingWhiff = -1;
  }
};

// ---- wiring ----
guard("start", () => {
  storage.save.loaded.on(() => loadHabits());
  loadHabits();

  actors.guarded.on((e) => guard("guarded", () => {
    if (e.type === "Player" && miniOn()) onLinkGuard(e.sourceType, e.sourceKey, frame);
    if (fighting && e.type === "Player" && !e.nayrusLove) { win.blocks++; lastBlock = frame; move("G"); }
  }));

  actors.damaged.on((e) => guard("damaged", () => {
    if (e.type !== "Player" && e.sourceKind === "player" && e.key) packHurt(String(e.key), frame);
    if (e.type === "Player" && miniOn() && e.amount > 0) { onLinkHurt(e.sourceType, e.sourceKey, frame); fxHurt(e.sourceType, frame); }
    if (e.type === "Player" && e.amount > 0) {   // journal: every hit on Link, and one over our caps is a glitch
      lastHurt = frame; lastHitLife = e.life ?? -1;   // e.life is the life after the hit, 0 when lethal (longshot.d.ts:4429; real play: "hit Obj_FallingRock_A_05 {amount:4, life:0}" while the state still showed 4 for 1.5 s)
      const hit = { by: e.sourceType, kind: e.sourceKind, amount: e.amount, life: e.life, type: e.damageType };
      jEvent(`hit ${e.sourceType}`, hit);
      if (e.sourceKind === "other" && (e.amount > CEILING || (OURS.has(String(e.sourceType)) && e.amount > NORMAL_MAX))) jGlitch("over-cap", hit);
    }
    if (e.type === "Player") {          // Link hurt by an enemy in a fight
      if (fighting && e.sourceKind === "other" && e.amount > 0) { win.hurts++; hurtSince = true; }
      return;
    }
    if (e.sourceKind !== "player") return;
    if (gatesOn()) gateBounce(e.type);
    hitSince = true;
    if (!fighting) return;
    win.hits++;
    if (e.life === 0) win.kills++;    // here, not in died: damaged comes after died
    const ranged = !!e.damageType && RANGED.has(e.damageType);
    if (ranged) win.rangedHits++;
    if (e.damageType && ITEM.has(e.damageType)) win.itemHits++;
    move(ranged ? "R" : "A");
    if (frame - lastBlock <= COUNTER_FRAMES) { win.counters++; lastBlock = -1e9; }   // one counter per block
    for (const k of ["a", "b", "x", "y"]) if (frame - pressedAt[k] <= 20) votes[k] = (votes[k] ?? 0) + 1;
  }));

  actors.died.on((e) => guard("drops", () => { if (dropsOn() && e.type.startsWith("Enemy_")) dropFor(e.actor, e.key, e.type, prepared); }));

  game.mapLoaded.on((e) => guard("map", () => { jEvent("scene", { map: e.map, life: player.state()?.life, maxLife: player.state()?.maxLife }); enterMap(e.map); if (miniOn()) { enterMini(e.map); enterFx(e.map); } scanMap(e.map); }));
  if (miniOn()) startMini();

  update.on((f) => {
    const wall = Date.now();
    if (hitch(f.frame - frame, wall - lastWall) && game.state().mode === "play" && !game.state().loading)
      jGlitch("freeze", { ms: wall - lastWall, map: game.state().map });
    lastWall = wall;
    frame = f.frame;
    if (off) return;
    guard("frame", () => {
      const st = game.state();
      sayFrame();
      if (gatesOn()) gatesFrame(st.mode === "paused");
      if (st.mode !== "play") return;
      if (frame % 60 === 30) journalFrame();
      if (frame % 60 === 50 && dropsOn() && st.map) prepCheck(st.map);
      if (frame % 60 === 0) { enterMap(st.map ?? ""); if (miniOn()) { enterMini(st.map ?? ""); enterFx(st.map ?? ""); } scanMap(st.map ?? ""); }
      if (frame % 300 === 5 && get("smart") !== false) {
        // ponytail: debug test runs see late game (8 dungeons) 60 s after debug is first seen on; the clock restarts if
        // frames go back (quest steps are enums: a mod cannot set them, so a test cannot reach late game otherwise)
        if (debug() && (lateAt < 0 || frame < lateAt - 3600)) lateAt = frame + 3600;
        setDamage(debug() && lateAt >= 0 && frame > lateAt ? 8 : dungeonsDone(), habits.tier, player.state()?.maxLife, damageScale > 0 ? damageScale : 1, st.map ?? "");
      }
      if (miniOn()) { miniFrame(frame); fxFrame(frame); }   // the map the mod started in is not told by mapLoaded
      watchPad();
      if (get("pack") !== false) packFrame(frame, player.state()?.position ?? undefined);
      if (frame % THINK_EVERY === 0) think();
      if (frame % LIVE_EVERY === 0) liveStep();
      if (frame % 60 === 45 && st.map) { if (gatesOn()) { gatesTick(st.map, st.map !== gateMap, debug()); gateMap = st.map; } else openGates(); }   // 0.11.0: switched off in play lifts the gates at once
      if (frame % 60 === 30 && get("shadow") !== false && get("shadow") !== 0) shadowTick(frame, debug());
      if (frame % 60 === 15) rhasgarTick();
      if (get("items") !== false && get("items") !== 0) {   // Shadow Link / Rhasgar items, mirroring the player's (items.ts)
        if (frame % 30 === 20) {
          const s = shadowKey(), r = rhasgarKey(), k = s ?? r;
          if (k !== itemUserKey()) setItemUser(k, s ? "shadow" : "rhasgar", pickUse(vectors(habits).attack), frame, habits.tier);
        }
        itemFrame(frame, habits.tier, debug());
      } else if (itemUserKey()) stopItems();   // switched off: nothing telegraphed is left to fire later
      if (frame % 60 === 0) { if (hudOn()) drawLevel(skill(habits), habits.tier, t(`style.${habits.arch}`)); else hideHud(); }
      if (debug() && frame - lastStats >= 600) {
        lastStats = frame;
        log.info(`smartenemies: style ${encodeStyle(habits)} attack=${habits.attackButton} fight=${win.seconds.toFixed(1)}s maps=${seenMaps.size}`);
      }
    });
  });

  startShadow();
  startRhasgar();
  if (gatesOn()) startGates();
  game.saveWriting.on(() => saveHabits());
  jEvent("start", { smart: get("smart"), items: get("items"), smart_shadow: get("smart_shadow"), debug: debug(), maxLife: player.state()?.maxLife, dungeons: dungeonsDone(), tier: habits.tier });
  log.info("smartenemies: on");
});
