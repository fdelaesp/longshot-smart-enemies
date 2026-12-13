// Rhasgar's rules, as pure functions (tested in test/logic.test.ts): when he comes, how strong he is, what a win pays.

export type Nemesis = {
  /** 0..10: up one each time Link beats him, down one each time he beats Link (no death spiral). */
  level: number;
  /** Maps entered since he last showed up, and normal kills since then. */
  mapsSince: number;
  killsSince: number;
  /** Map folders where a win already paid (later wins there only heal), and where he won (he does not return). */
  paid: string[];
  lost: string[];
};

export const freshNemesis = (): Nemesis => ({ level: 0, mapsSince: 0, killsSince: 0, paid: [], lost: [] });

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^\w{1,64}$/.test(x)).slice(0, 64) : [];
const int = (v: unknown, max: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;

export const fromStored = (v: unknown): Nemesis => {
  if (!v || typeof v !== "object") return freshNemesis();
  const o = v as Record<string, unknown>;
  return { level: int(o.level, 10), mapsSince: int(o.mapsSince, 1000), killsSince: int(o.killsSince, 1000),
    paid: strings(o.paid), lost: strings(o.lost) };
};

/** Open-field maps, by the start of `state().map` (`HyruleField_Child`). */
export const FIELD = ["HyruleField", "LostWood", "SacredForestMeadow", "ZoraRiver", "GerudoValley", "DesertColossus",
  "HountedWasteland", "HauntedWasteland", "DeathMountainTrail", "DeathMountainCrater", "Graveyard"];
export const isField = (map: string): boolean => FIELD.some((m) => map.startsWith(m));

/** Whether he shows up in a map just entered: a field map he has not won in, 3 maps and 5 kills since last time,
 *  then a 35% roll. `force` skips everything but the map checks. */
export const shouldAppear = (n: Nemesis, map: string, roll: number, force = false): boolean => {
  if (!isField(map) || n.lost.includes(map)) return false;
  if (force) return true;
  return n.mapsSince >= 3 && n.killsSince >= 5 && roll < 0.35;
};

/** How hard Link's hits land on him (below 1: he is tougher) and how hard his land on Link, by level. */
export const toughness = (level: number): { taken: number; dealt: number } =>
  ({ taken: 1 / (1 + 0.25 * level), dealt: 1 + 0.15 * level });

/** A win: up a level; rupees only the first time in this map (held to the wallet), always a full heal. */
export const win = (n: Nemesis, map: string, rupees: number, wallet: number):
  { next: Nemesis; rupees: number; paid: boolean } => {
  const first = !n.paid.includes(map);
  const gain = first ? 50 + 25 * n.level : 0;
  return {
    next: { ...n, level: Math.min(10, n.level + 1), mapsSince: 0, killsSince: 0, paid: first ? [...n.paid, map] : n.paid },
    rupees: Math.min(wallet, Math.max(0, rupees) + gain),
    paid: first,
  };
};

/** A loss (Link died, or ran off): down a level, and never again in this map. */
export const loss = (n: Nemesis, map: string): Nemesis =>
  ({ ...n, level: Math.max(0, n.level - 1), mapsSince: 0, killsSince: 0, lost: n.lost.includes(map) ? n.lost : [...n.lost, map] });

// --- 0.6.0: three nemeses, and "every new place" ---

/** The nemeses: each a copy of an enemy seen spawning and fighting in test runs (Lizalfos 18 runs, Gerudo thief 11,
 *  club Moblin 4), with its own name, level and feel. `taken`/`dealt` multiply toughness(level). `maps`: where it
 *  may come (empty: anywhere); the thief stays in the Gerudo lands, where her grab-and-jail belongs. */
export type Kind = { id: string; name: string; base: string; taken: number; dealt: number; maps: string[] };
export const KINDS: Kind[] = [
  { id: "Rhasgar", name: "Rhasgar the Scaled", base: "Enemy_Lizalfos", taken: 1, dealt: 1, maps: [] },
  { id: "Gorrak", name: "Gorrak the Club", base: "Enemy_Moblin_Club", taken: 0.8, dealt: 1.25, maps: [] },   // slow, takes and deals more
  { id: "Vessa", name: "Vessa the Blade", base: "Enemy_MiddleBoss_GerudoThief", taken: 1.2, dealt: 1.1, maps: ["Gerudo", "Desert", "HauntedWasteland", "HountedWasteland"] },
];

/** All nemeses' records, by kind id. An older save's single record is Rhasgar's. */
export type Pack = Record<string, Nemesis>;
export const fromStoredPack = (v: unknown, old: unknown): Pack => {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  return Object.fromEntries(KINDS.map((k) => [k.id, fromStored(o[k.id] ?? (k.id === "Rhasgar" ? old : null))]));
};

/** Maps a nemesis never comes to: boss rooms (their fight is the game's). */
export const quiet = (map: string): boolean => /Boss/i.test(map);
/** Seconds between appearances: a doorway hop back and forth does not chain them. */
export const COOLDOWN_S = 90;

/** "Every new place": a nemesis comes on every map change (a new map name, not a reload of the same one) once the
 *  cooldown has passed, unless it is a boss room. Which one: a kind allowed here, that has not beaten Link here, and
 *  whose base enemy the map does not already have (its damage rules match by type, so they would buff the map's own
 *  too); `has(base)` answers that. `roll` 0..1 picks among the rest. */
export const pickKind = (pack: Pack, map: string, has: (base: string) => boolean, roll: number): Kind | null => {
  if (quiet(map)) return null;
  const ok = KINDS.filter((k) => (!k.maps.length || k.maps.some((m) => map.startsWith(m))) &&
    !pack[k.id].lost.includes(map) && !has(k.base));
  return ok.length ? ok[Math.min(ok.length - 1, Math.floor(roll * ok.length))] : null;
};
