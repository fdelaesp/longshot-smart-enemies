// Smart Enemies: enemies that learn how you fight.
//
// While you play, the mod only reads: how much you block, mash attack and swing at nothing, while enemies are
// near. That is kept per save slot and fades over ~3 minutes of fighting. At each learning step the style goes
// into the `style` setting, and every Lizalfos placement of a map you enter into `spots` / `spots_mid`; at the next start the
// content module (src/content.ts) builds the smart Lizalfos with attack remaps picked from that style and swaps those
// placements to it. Nothing is moved, spawned, removed or damaged at run time.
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
import { type Habits, type Window, KINDS, addSpots, encodeStyle, fresh, fromStored, learn, parseSpots, pickAttackButton, spotsText } from "./habits.ts";

const THINK_EVERY = 6;        // frames between looks at the fight (10 a second at 60 fps)
const FIGHT_RANGE = 10;       // metres: an enemy this near means Link is fighting
const WHIFF_FRAMES = 24;      // a swing with no hit dealt within this many frames is a whiff
const LEARN_EVERY = 20;       // seconds of fighting between learning steps
const SAVE_KEY = "habits.v1";

let habits: Habits = fresh();
let frame = 0;
let pendingWhiff = -1;        // frame of an attack press not yet judged
let hitSince = false;
const pressedAt: Record<string, number> = { a: -1e9, b: -1e9, x: -1e9, y: -1e9 };
const votes: Record<string, number> = {};
let prevButtons: Record<string, boolean> = {};
let win: Window = { seconds: 0, blocks: 0, presses: 0, whiffs: 0 };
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
  if (!near.length) return;
  win.seconds += THINK_EVERY / 60;
  if (win.seconds < LEARN_EVERY) return;
  if (learning()) {
    habits = learn(habits, win);
    habits = { ...habits, attackButton: pickAttackButton(votes, habits.attackButton) };
    saveHabits();
    if (debug()) log.info(`smartenemies: learned ${JSON.stringify(habits)}`);
  }
  win = { seconds: 0, blocks: 0, presses: 0, whiffs: 0 };
};

const watchPad = (): void => {
  const pad = input.pad.state();
  if (!pad.connected) return;
  const b = pad.buttons as unknown as Record<string, boolean>;
  for (const k of ["a", "b", "x", "y"]) {
    if (b[k] && !prevButtons[k]) {
      pressedAt[k] = frame;
      if (k === habits.attackButton) {
        win.presses++;
        if (pendingWhiff < 0) { pendingWhiff = frame; hitSince = false; }
      }
    }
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
    if (e.type === "Player" && !e.nayrusLove) win.blocks++;
  }));

  actors.damaged.on((e) => guard("damaged", () => {
    if (e.sourceKind !== "player" || e.type === "Player") return;
    hitSince = true;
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
