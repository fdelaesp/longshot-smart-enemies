// Enemy damage in absolute hearts, so more hearts really means more survival and heart pieces are worth the hunt:
// a hit = the game's own hit x BASE (1.5, standalone: no outside 2x mod) x the mod's multiplier for that enemy (its
// rules) x PROGRESS (+15% a dungeon done:
// the 3 stones and 5 medallions, counted done, never by an assumed order) x TIER (the skill tier). Never x Link's
// hearts. Rails: while Link has 4 hearts or less, no single enemy hit above 2 hearts (EARLY_MAX); and absolute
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
export const BASE = 1.5, PROGRESS_STEP = 0.15;
export const TIER = [1, 1.1, 1.2] as const;
export const EARLY_HEARTS = 4, EARLY_MAX = 8;   // quarter hearts: 2 hearts
// ponytail: NORMAL_MAX kept as a name; since 0.7.18 it equals CEILING (the user wanted no 3-heart cap: damage pushes
// toward heart containers and side quests). The early rail (EARLY_MAX) and the burn floor still hold.
export const CEILING = 24, NORMAL_MAX = CEILING;  // 6 hearts for every hit

/** The global scale for `done` dungeons (0..8) and a tier. Pure: tested. */
export const globalScale = (done: number, tier: number): number =>
  Math.round(BASE * (1 + PROGRESS_STEP * Math.max(0, done)) * (TIER[tier as 0 | 1 | 2] ?? 1) * 100) / 100;

/** One enemy hit, as the game combines the rules (scales multiply, rounded to a quarter heart, then the smallest
 *  max): `base` the game's hit and `mult` the mod's own scale for that enemy. Pure: tested. */
export const finalHit = (base: number, mult: number, done: number, tier: number, maxLife: number, normal = true): number => {
  const hit = Math.min(normal ? NORMAL_MAX : CEILING, Math.round(base * mult * globalScale(done, tier)));
  return maxLife <= EARLY_HEARTS * 4 ? Math.min(EARLY_MAX, hit) : hit;
};
/** Hits of `hit` to go from full `hearts` to 0. Pure: tested. */
export const hitsToDie = (hearts: number, hit: number): number => hit > 0 ? Math.ceil(hearts * 4 / hit) : Infinity;

let all: Rule | null = null, early: Rule | null = null, ceiling: Rule | null = null, key = "", now = 1;
/** The global scale in force (for the mod's own life writes, which no rule sees). */
export const scaleNow = (): number => now;
/** Dungeons done, tier and Link's hearts now: the global rules again when one moved (removed first: never stacked). */
export const setDamage = (done: number, tier: number, maxLife: number | null | undefined): void => {
  const small = maxLife != null && maxLife > 0 && maxLife <= EARLY_HEARTS * 4;
  const scale = globalScale(done, tier);
  const k = `${scale}/${small}`;
  if (k === key) return;
  stopDamage();
  key = k; now = scale;
  all = rules.damageTaken.add({ scale, where: { sourceKind: "other" } });
  ceiling = rules.damageTaken.add({ max: CEILING, where: { sourceKind: "other" } });
  if (small) early = rules.damageTaken.add({ max: EARLY_MAX, where: { sourceKind: "other" } });
  log.info(`smartenemies: enemy hits x${scale} (${done} dungeons done, tier ${tier})${small ? ", 2 hearts a hit at most while 4 hearts or less" : ""}`);
};
export const stopDamage = (): void => {
  for (const r of [all, early, ceiling]) { try { r?.remove(); } catch { /* gone */ } }
  all = null; early = null; ceiling = null; key = ""; now = 1;
};
