// Mini-dungeons made harder, each with an answer the player surely has there (DESIGN-v0.5.md):
// - Ice Cavern: the white Wolfos lives 1.75x, hits ~2x (3 hearts at most) and its bite FREEZES Link: 1.2 s with no
//   controls (mashing A or B thaws faster, 0.35 s at least), then 5 s immune; never at 2 hearts or less. A guard
//   (shield) against it stuns it instead (1 s). Fire hurts it 4x, bombs 2x.
// - Bottom of the Well: Dead Hand lives 2x; a Deku stick (largeWeapon) hurts it 2x.
// - Gerudo Training Ground: Stalfos, Lizalfos, Dinolfos and Wolfos live and hit 1.5x (2 hearts a hit at most);
//   bombs hurt Stalfos 2x.
// Damage rules are put on when the map loads and taken off when it changes; life rules are per map (the game's
// `where.map`: Preview in the API, so each run logs the white Wolfos' life to check it took).
import input from "longshot/input";
import actors from "longshot/actors";
import player from "longshot/player";
import rules from "longshot/rules";
import { navi } from "./say.ts";
import log from "longshot/log";
import type { Rule, Subscription } from "longshot";
import { cap } from "./caps.ts";

const WOLF = "Enemy_Wolfos_White";
const GTG = ["Enemy_Stalfos", "Enemy_Lizalfos", "Enemy_Dinolfos", "Enemy_Wolfos"];

let mapRules: Rule[] = [];
let lifeRules: Rule[] = [];
let freezeUntil = -1, immuneUntil = -1, pressed = { a: false, b: false };
let filter: Subscription | null = null;
let current = "";

export const FREEZE = { frames: 72, perPress: 7, least: 21, immune: 300, wolfStop: 36, stun: 60, minLife: 8 } as const;

/** Life rules, once at start (they apply to actors made after them). */
export const startMini = (): void => {
  const life = (target: string, map: string, scale: number) => rules.actorLife.add({ scale, where: { target, map } });
  try {
    lifeRules = [life(WOLF, "IceCavern", 1.75), life("Enemy_DeadHand", "BottomOfTheWell", 2),
      ...GTG.map((t) => life(t, "GerudoTrainingGround", 1.5)),
      // the minibosses placed there are the smart copies: twice the life
      ...["LizSmart", "DinoSmart", "WolfSmart", "ClubSmart"].map((c) => life(`Enemy_M0ff06b13_${c}`, "GerudoTrainingGround", 2))];
  } catch (e) {   // a build without actorLife: the damage rules and the freeze still work
    log.warn(`smartenemies: mini-dungeon life rules not made: ${e instanceof Error ? e.message : String(e)}`);
  }
};

const thaw = (): void => {   // the state cleared even if the filter's release throws (it is then the host's to drop)
  const f = filter;
  filter = null; freezeUntil = -1;
  try { f?.off(); } catch (e) { log.warn(`smartenemies: freeze filter release: ${e instanceof Error ? e.message : String(e)}`); }
};

/** Rules this module holds now (tests: none after stopMini). */
export const miniRuleCount = (): number => mapRules.length + lifeRules.length;

/** Fail open: this map's rules and the life rules off, Link thawed, wolves let go (an error, or the mod switched off). */
export const stopMini = (): void => {
  for (const r of [...mapRules, ...lifeRules]) { try { r.remove(); } catch { /* gone */ } }
  mapRules = []; lifeRules = [];
  thaw();
  for (const w of wolvesFrozen.splice(0)) { try { actors.freeze(w.actor, false); } catch { /* gone */ } }
};
const safe = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A): void => { try { fn(...a); } catch (e) { stopMini(); throw e; } };

/** On each map change: this map's damage rules (and no freeze carried over). */
export const enterMini = safe((map: string): void => {
  if (map === current) return;
  current = map;
  for (const r of mapRules) r.remove();
  mapRules = [];
  thaw();
  mapRules = buildMapRules(map);
  if (mapRules.length) log.info(`smartenemies: ${map}: mini-dungeon rules on (${mapRules.length})`);
});

/** New heart caps: this map's rules again (removed first: never stacked), nothing else touched. */
export const recapMini = safe((): void => {
  for (const r of mapRules) r.remove();
  mapRules = buildMapRules(current);
});

const buildMapRules = (map: string): Rule[] => {
  if (map === "IceCavern") return [
    // x1.35 here on top of Harder dungeons' x1.5: about 2x, the miniboss cap at most
    rules.damageTaken.add({ scale: 1.35, max: cap("mini"), where: { source: { owner: WOLF } } }),
    rules.damageDealt.add({ scale: 4, where: { target: WOLF, damageType: "fire" } }),
    rules.damageDealt.add({ scale: 2, where: { target: WOLF, damageType: "bomb" } }),
  ];
  if (map === "BottomOfTheWell") return [
    rules.damageDealt.add({ scale: 2, where: { target: "Enemy_DeadHand", damageType: "largeWeapon" } }),
  ];
  if (map === "GerudoTrainingGround") return [
    ...GTG.map((owner) => rules.damageTaken.add({ scale: 1.5, max: cap("mini"), where: { source: { owner } } })),
    rules.damageDealt.add({ scale: 2, where: { target: "Enemy_Stalfos", damageType: "bomb" } }),
  ];
  return [];
};

const stopWolf = (key: string | null, frames: number, frame: number): void => {
  const w = key ? actors.list({ key, limit: 1 })[0] : undefined;
  if (!w || !actors.freeze(w.actor, true)) return;
  wolvesFrozen.push({ actor: w.actor, until: frame + frames });
};
const wolvesFrozen: { actor: Parameters<typeof actors.freeze>[0]; until: number }[] = [];

/** Link bitten by the white Wolfos: freeze him (no controls) unless immune or low. */
export const onLinkHurt = safe((sourceType: string | null, sourceKey: string | null, frame: number): void => {
  if (current !== "IceCavern" || sourceType !== WOLF || frame < immuneUntil || filter) return;
  const life = player.state()?.life;
  if (life == null || life <= FREEZE.minLife) return;
  freezeUntil = frame + FREEZE.frames;
  immuneUntil = freezeUntil + FREEZE.immune;
  pressed = { a: false, b: false };
  const mine = input.pad.intercept((d) => { if (filter === mine) d.cancel(); });   // inert once thawed, even if off() failed
  filter = mine;
  stopWolf(sourceKey, FREEZE.wolfStop, frame);   // it cannot chain bites on a frozen Link
  input.rumble({ strength: 0.8, seconds: 0.5 });
  navi("freeze", current, "msg.freeze");
  log.info(`smartenemies: Link frozen by the white Wolfos (life ${life})`);
});

/** A guard against the white Wolfos: it is stunned (frozen) for a second. */
export const onLinkGuard = (sourceType: string | null, sourceKey: string | null, frame: number): void => {
  if (current !== "IceCavern" || sourceType !== WOLF) return;
  stopWolf(sourceKey, FREEZE.stun, frame);
  log.info("smartenemies: guard stuns the white Wolfos");
};

/** Every frame: mashing thaws Link faster; frozen wolves let go when their time is up. */
export const miniFrame = safe((frame: number): void => {
  for (let i = wolvesFrozen.length - 1; i >= 0; i--) {
    if (frame >= wolvesFrozen[i].until) { actors.freeze(wolvesFrozen[i].actor, false); wolvesFrozen.splice(i, 1); }
  }
  if (!filter) return;
  if ((player.state()?.life ?? 1) <= 0) { thaw(); return; }   // never frozen through a death
  const pad = input.pad.state();   // the player's own pad, before filters
  const b = pad.buttons as unknown as Record<string, boolean>;
  for (const k of ["a", "b"] as const) {
    if (b[k] && !pressed[k]) freezeUntil = Math.max(freezeUntil - FREEZE.perPress, immuneUntil - FREEZE.immune - FREEZE.frames + FREEZE.least);
    pressed[k] = !!b[k];
  }
  if (frame >= freezeUntil) { thaw(); log.info("smartenemies: Link thawed"); }
});
