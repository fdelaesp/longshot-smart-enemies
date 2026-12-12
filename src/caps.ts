// Heart-relative hit caps, in quarter hearts (4 = 1 heart). The game lets Link go from 3 hearts to 20, so a fixed
// "3 hearts a hit at most" is a one-shot early and nothing late. One enemy hit may take at most:
// - a normal enemy: 20% of Link's hearts at the start, up to 25% with the adventure's progress and skill tier;
// - a miniboss (thieves, White Wolfos, Shadow Link, Rhasgar): 25% up to 33% (2 hearts of 8 early: a thief's hit with
//   the 2x combat mods, seen in game, so the cap never cuts what the player chose).
// Never under 1 heart (FLOOR: the cap must not cut a vanilla hit below vanilla) and never over half his hearts, so
// no single hit kills from above 50%. Progress is the stones and medallions done (0..1), tier the skill tier (0..2).
// Double Defense is not counted: no readable flag for it (game.flags has no way to list names, and none found).
// The rules' smallest max wins, so these caps hold whatever else scales a hit. Pure but for the state below.
export type CapKind = "normal" | "mini";
const FRAC: Record<CapKind, readonly [number, number]> = { normal: [0.2, 0.25], mini: [0.25, 0.33] };
export const FLOOR = 4;

export const capFor = (maxLife: number | null | undefined, kind: CapKind, progress = 0, tier = 0): number => {
  const m = maxLife != null && maxLife > 0 ? maxLife : 12;
  const p = Math.min(1, Math.max(0, 0.7 * progress + 0.15 * tier));
  const [lo, hi] = FRAC[kind];
  return Math.max(1, Math.min(Math.floor(m / 2), Math.max(FLOOR, Math.round(m * (lo + (hi - lo) * p)))));
};

/** A burn's whole hurt is 1/12 of Link's hearts at most (1 quarter a tick at least). */
export const burnTick = (maxLife: number | null | undefined, ticks: number): number =>
  Math.max(1, Math.floor((maxLife != null && maxLife > 0 ? maxLife : 12) / 12 / ticks));

let now = { maxLife: 12, progress: 0, tier: 0 };
let key = "";
/** New heart count, progress or tier: true when a cap moved (the caller then rebuilds its rules, never stacks). */
export const setCaps = (maxLife: number | null | undefined, progress: number, tier: number): boolean => {
  now = { maxLife: maxLife != null && maxLife > 0 ? maxLife : 12, progress, tier };
  const k = `${cap("normal")}/${cap("mini")}/${burnTick(now.maxLife, 2)}`;
  if (k === key) return false;
  key = k;
  return true;
};
export const cap = (kind: CapKind): number => capFor(now.maxLife, kind, now.progress, now.tier);
export const maxLifeNow = (): number => now.maxLife;
/** Which cap a damage rule's owner gets: minibosses (and the Nemesis mod's Rhasgar) the bigger one. */
export const kindOf = (owner: string): CapKind => /MiddleBoss|Wolfos_White|Rhasgar/.test(owner) ? "mini" : "normal";
