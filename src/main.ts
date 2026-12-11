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
import ui from "longshot/ui";
import rules from "longshot/rules";
import type { Rule } from "longshot";
import { type Habits, KINDS, addExtras, addTempleExtras, isDungeon, isOpenField, addSpots, emptyWindow, encodeStyle, extrasText, fresh, fromStored, decodeStyle, learn, parseExtras,
  parseSpots, pickAttackButton, spotsText, stepArchetype, stepTier } from "./habits.ts";
import { ARMS, type Chain, DAMAGE_BY_TIER, type Move, choose, contextOf, newBandit, observe, predict, reward } from "./live.ts";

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

let habits: Habits = fresh();
let frame = 0;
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
let damageRules: Rule[] = [], damageTier = -1;

const get = (id: string): unknown => {   // ponytail: any id: the KINDS name their own spots settings
  try { return settings.get(id as Parameters<typeof settings.get>[0]); } catch { return null; }
};
const learning = (): boolean => get("smart") !== false && get("learn") !== false;
const STYLE_NAMES: Record<string, string> = { T: "Turtle", M: "Masher", S: "Spinner", J: "Jumper", D: "Duelist",
  R: "Ranger", B: "Bomber", A: "Avoider", N: "Neutral" };
let lastShownArm = -1;
/** The "Show what it learns" toggle: a note on screen, and always the same line in the log. */
const show = (text: string): void => {
  log.info(`smartenemies: show: ${text}`);
  const v = get("show");
  if (v === true || v === 1) try { ui.notify(text, { seconds: 4 }); } catch { /* no HUD now (a menu) */ }
};
const debug = (): boolean => get("debug") === true || get("debug") === 1;

const guard = (what: string, fn: () => void): void => {
  if (off) return;
  try { fn(); } catch (e) {
    const now = Date.now();
    errors = errors.filter((t) => now - t < 60_000);
    errors.push(now);
    log.warn(`smartenemies: ${what} failed: ${e instanceof Error ? e.message : String(e)}`);
    if (errors.length >= 5) {
      off = true;
      log.error("smartenemies: 5 errors in a minute: switched off until the game restarts");
    }
  }
};

const loadHabits = (): void => guard("load", () => {
  const stored = storage.save.get(SAVE_KEY);
  // ponytail: debug only, so a test run starts at the style setting's tier (no save holds habits there).
  habits = stored == null && debug() ? decodeStyle(get("style")) : fromStored(stored);
  if (debug()) log.info(`smartenemies: habits ${JSON.stringify(habits)}`);
});

const saveHabits = (): void => guard("save", () => {
  if (storage.save.slot() !== null) storage.save.set(SAVE_KEY, habits);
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
  if (arm !== lastShownArm) { show(`Smart Enemies: enemy speed x${ARMS[arm]}`); lastShownArm = arm; }
  const ok = actors.setAnimationRules(SMART_FILES.map((file) => ({ file, rate: ARMS[arm] })));
  if (habits.tier !== damageTier) {
    for (const r of damageRules) r.remove();
    damageRules = [...KINDS.filter((k) => !("noDamageRule" in k)).map((k) => k.actor as string), ...HARD].map((owner) =>
      rules.damageTaken.add({ scale: DAMAGE_BY_TIER[habits.tier], where: { source: { owner } } }));
    damageTier = habits.tier;
  }
  if (debug()) log.info(`smartenemies: live ctx=${armCtx} rate=${ARMS[arm]} rules=${ok} tier=${habits.tier} damage=x${DAMAGE_BY_TIER[habits.tier]}`);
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
  const near = actors.list({ typePrefix: "Enemy_", near: { position: p.position, within: FIGHT_RANGE }, limit: 1 });
  fighting = near.length > 0;
  if (!fighting) return;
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
      show(`Smart Enemies: you play like a ${STYLE_NAMES[habits.arch] ?? habits.arch}, skill tier ${habits.tier}`);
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
    if (fighting && e.type === "Player" && !e.nayrusLove) { win.blocks++; lastBlock = frame; move("G"); }
  }));

  actors.damaged.on((e) => guard("damaged", () => {
    if (e.type === "Player") {          // Link hurt by an enemy in a fight
      if (fighting && e.sourceKind === "other" && e.amount > 0) { win.hurts++; hurtSince = true; }
      return;
    }
    if (e.sourceKind !== "player") return;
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

  game.mapLoaded.on((e) => guard("map", () => scanMap(e.map)));

  update.on((f) => {
    frame = f.frame;
    if (off) return;
    guard("frame", () => {
      const st = game.state();
      if (st.mode !== "play") return;
      if (frame % 60 === 0) scanMap(st.map ?? "");   // the map the mod started in is not told by mapLoaded
      watchPad();
      if (frame % THINK_EVERY === 0) think();
      if (frame % LIVE_EVERY === 0) liveStep();
      if (debug() && frame - lastStats >= 600) {
        lastStats = frame;
        log.info(`smartenemies: style ${encodeStyle(habits)} attack=${habits.attackButton} fight=${win.seconds.toFixed(1)}s maps=${seenMaps.size}`);
      }
    });
  });

  game.saveWriting.on(() => saveHabits());
  log.info("smartenemies: on");
});
