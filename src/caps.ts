// Enemy damage in absolute hearts, so more hearts really means more survival and heart pieces are worth the hunt:
// a hit = the game's own hit x BASE (1.5, standalone: no outside 2x mod) x the mod's multiplier for that enemy (its
// rules) x PROGRESS (+15% a dungeon done:
// the 3 stones and 5 medallions, counted done, never by an assumed order) (the skill tier scales only the smart kinds, live.ts). Never x Link's
// hearts. Rails: no single enemy hit above a third of Link's max life, 1 heart at least (perHitMax); and absolute
// ceilings that hold the hit after everything, the player's other mods too (should a doubling mod be turned on):
// CEILING 6 hearts for any enemy hit (Iron Knuckles, bosses); NORMAL_MAX (6 hearts too since 0.7.18) for the enemies this mod has a
// rule for (its smart kinds, dungeon regulars, thieves, white Wolfos, Shadow Link). The rules' smallest max wins.
// The global rule matches every hit dealt by another actor (sourceKind "other"); ponytail: a fall has no source
// and counts as "other" too, so falls grow with progress as well (a rule per damage type would multiply a hit
// with two kinds twice). Double Defense halves hits in the game itself; no flag for it can be read.
import rules from "longshot/rules";
import log from "longshot/log";
import type { Rule } from "longshot";

/** Co-op mode (Squadala): its games share flags, not actors, so a spawned enemy would be in one player's world only. */
export const coopOn = (get: () => unknown): boolean => { try { return get() === true; } catch { return false; } };
export const BASE = 1.875, PROGRESS_STEP = 0.15;   // 0.10.1: 1.5 -> 1.875 (the user: "enemies should be making more damage"): x2.72 at 3 dungeons
// 0.10.0 difficulty review: the tier no longer scales every enemy (it was counted twice for the smart ones: here and
// in live.ts DAMAGE_BY_TIER); and no hit takes more than half of Link's hearts (0.10.1, was a third: a full Link
// always lives through one hit), which replaced the 2-hearts-while-4-hearts rail.
export const THIRD_MIN = 4;   // quarter hearts: never under 1 heart a hit
/** The most one hit may take: half of Link's max life, 1 heart at least, CEILING at most. Pure: tested. */
export const perHitMax = (maxLife: number): number => Math.min(CEILING, Math.max(THIRD_MIN, Math.floor(maxLife / 2)));
// ponytail: NORMAL_MAX kept as a name; since 0.7.18 it equals CEILING (the user wanted no 3-heart cap: damage pushes
// toward heart containers and side quests). The third-of-Link cap (perHitMax) and the burn floor still hold.
export const CEILING = 24, NORMAL_MAX = CEILING;  // 6 hearts for every hit

/** The global scale for `done` dungeons (0..8) and a tier. Pure: tested. */
export const globalScale = (done: number, _tier: number): number =>
  Math.round(BASE * (1 + PROGRESS_STEP * Math.max(0, done)) * 100) / 100;

/** One enemy hit, as the game combines the rules (scales multiply, rounded to a quarter heart, then the smallest
 *  max): `base` the game's hit and `mult` the mod's own scale for that enemy. Pure: tested. */
export const finalHit = (base: number, mult: number, done: number, tier: number, maxLife: number, normal = true): number => {
  return Math.min(normal ? NORMAL_MAX : CEILING, perHitMax(maxLife), Math.round(base * mult * globalScale(done, tier)));
};
/** Hits of `hit` to go from full `hearts` to 0. Pure: tested. */
export const hitsToDie = (hearts: number, hit: number): number => hit > 0 ? Math.ceil(hearts * 4 / hit) : Infinity;

/** 0.10.2: only enemies' hits scale (live: a rolling rock's 2-heart hits and lava's typeless ones were scaled too and
 *  killed Link). A hit with no damage type (lava, fire on the ground, a fall) never matches a rule naming one, so the
 *  scale goes on these types only; rocks hit as "body", like a bite, so they get a rule undoing it, on the maps with
 *  them only (a mod has 64 rules). */
export const ENEMY_TYPES = ["body", "smallWeapon", "largeWeapon", "thrustWeapon", "arrow", "bomb", "shockwave", "fire", "beam"] as const;
export const ROCKS = ["Obj_RollingRock_A_01", "Obj_RollingRock_A_02", "Obj_RollingRock_A_03", "Obj_RollingRock_A_05", "Obj_FallingRock_A_05", "Obj_FallingRock_Fire_A_01"];
export const rocky = (map: string): boolean => /^(DeathMountain|GoronCity|DodongoCavern|FireTemple)/.test(map);
let all: Rule[] = [], ceiling: Rule | null = null, key = "", now = 1;
/** The global scale in force (for the mod's own life writes, which no rule sees). */
export const scaleNow = (): number => now;
/** Dungeons done, tier and Link's hearts now: the global rules again when one moved (removed first: never stacked). */
export const setDamage = (done: number, tier: number, maxLife: number | null | undefined, learned = 1, map = ""): void => {
  const cap = maxLife != null && maxLife > 0 ? perHitMax(maxLife) : CEILING;
  const scale = Math.round(globalScale(done, tier) * learned * 100) / 100, rock = rocky(map);
  const k = `${scale}/${cap}/${rock}`;
  if (k === key) return;
  stopDamage();
  key = k; now = scale;
  all = ENEMY_TYPES.map((damageType) => rules.damageTaken.add({ scale, where: { sourceKind: "other", damageType } }));
  if (rock) try { for (const type of ROCKS) all.push(rules.damageTaken.add({ scale: 1 / scale, where: { source: { type } } })); } catch (e) { log.warn(`smartenemies: rock rules: ${e instanceof Error ? e.message : String(e)}`); }
  ceiling = rules.damageTaken.add({ max: cap, where: { sourceKind: "other" } });
  log.info(`smartenemies: enemy hits x${scale} (${done} dungeons done), ${cap / 4} hearts a hit at most (half of Link's)`);
};
export const stopDamage = (): void => {
  for (const r of [...all, ceiling]) { try { r?.remove(); } catch { /* gone */ } }
  all = []; ceiling = null; key = ""; now = 1;
};
