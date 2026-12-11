// Smart Enemies: enemies that learn how you fight.
//
// While you play, the mod only reads: how much you block, mash attack and swing at nothing; how often you shoot from
// range, sidehop or backflip, answer a block with a hit, charge spin attacks, jump-attack and strafe while
// Z-targeting. That is kept per save slot and fades over ~3 minutes of fighting. At each learning step the style goes
// into the `style` setting, and every Lizalfos placement of a map you enter into `spots` / `spots_mid`; at the next
// start the content module (src/content.ts) recomposes the smart Lizalfos' tree from that style and swaps those
// placements to it. Nothing is moved, spawned, removed or damaged at run time: the game builds its actors once, at
// start, so a tree cannot change mid-play.
//
// (Pushing enemies around at run time was tried and dropped: the game's own AI and root motion undo position and
// velocity writes, so only ~9% of a push held.)

import { update } from "longshot/game";
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import input from "longshot/input";
import storage from "longshot/storage";
import settings from "longshot/settings";
import content from "longshot/content";
import log from "longshot/log";
import { type Habits, KINDS, addSpots, emptyWindow, encodeStyle, fresh, fromStored, learn, parseSpots, pickAttackButton, spotsText } from "./habits.ts";

const THINK_EVERY = 6;        // frames between looks at the fight (10 a second at 60 fps)
const FIGHT_RANGE = 10;       // metres: an enemy this near means Link is fighting
const WHIFF_FRAMES = 24;      // a swing with no hit dealt within this many frames is a whiff
const LEARN_EVERY = 20;       // seconds of fighting between learning steps
const COUNTER_FRAMES = 45;    // a hit this soon after a block answers it
const SPIN_FRAMES = 40;       // the attack button held this long, then let go, is a charged spin attack
const STICK = 0.5;            // stick deflection that counts as pushed
const RANGED = new Set(["arrow", "slingshotBullet", "bomb", "hookshot", "boomerang"]);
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

const get = (id: "smart" | "learn" | "debug" | "style" | "spots" | "spots_mid"): unknown => {
  try { return settings.get(id); } catch { return null; }
};
const learning = (): boolean => get("smart") !== false && get("learn") !== false;
const debug = (): boolean => get("debug") === true;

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
  habits = fromStored(storage.save.get(SAVE_KEY));
  if (debug()) log.info(`smartenemies: habits ${JSON.stringify(habits)}`);
});

const saveHabits = (): void => guard("save", () => {
  if (storage.save.slot() !== null) storage.save.set(SAVE_KEY, habits);
  const style = encodeStyle(habits);
  if (get("style") !== style) settings.set("style", style);
});

/** Notes the map's Lizalfos placements, for the content module to swap at the next start. */
const scanMap = (map: string): void => {
  if (!map || seenMaps.has(map) || get("smart") === false) return;
  seenMaps.add(map);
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
  if (targeting && Math.abs(stickX) > STICK) win.strafeSeconds += THINK_EVERY / 60;
  if (win.seconds < LEARN_EVERY) return;
  if (learning()) {
    habits = learn(habits, win);
    habits = { ...habits, attackButton: pickAttackButton(votes, habits.attackButton) };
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
        if (Math.abs(pad.left.x) > STICK || pad.left.y < -STICK) win.dodges++;
        else win.jumpslashes++;
      }
    }
  }
  if (!b[atk] && prevButtons[atk] && attackHeldFrom >= 0) {
    if (frame - attackHeldFrom >= SPIN_FRAMES) win.spins++;
    attackHeldFrom = -1;
  }
  prevButtons = { a: b.a, b: b.b, x: b.x, y: b.y };
  if (pendingWhiff >= 0 && frame - pendingWhiff >= WHIFF_FRAMES) {
    if (!hitSince) win.whiffs++;
    pendingWhiff = -1;
  }
};

// ---- wiring ----
guard("start", () => {
  storage.save.loaded.on(() => loadHabits());
  loadHabits();

  actors.guarded.on((e) => guard("guarded", () => {
    if (fighting && e.type === "Player" && !e.nayrusLove) { win.blocks++; lastBlock = frame; }
  }));

  actors.damaged.on((e) => guard("damaged", () => {
    if (e.sourceKind !== "player" || e.type === "Player") return;
    hitSince = true;
    if (!fighting) return;
    win.hits++;
    if (e.damageType && RANGED.has(e.damageType)) win.rangedHits++;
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
      if (debug() && frame - lastStats >= 600) {
        lastStats = frame;
        log.info(`smartenemies: style ${encodeStyle(habits)} attack=${habits.attackButton} fight=${win.seconds.toFixed(1)}s maps=${seenMaps.size}`);
      }
    });
  });

  game.saveWriting.on(() => saveHabits());
  log.info("smartenemies: on");
});
