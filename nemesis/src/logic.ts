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
const maps = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^\w{1,64}$/.test(x)).slice(0, 256) : [];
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

// --- 0.7.0: the story (the user's design) ---
// The Bone Brothers (two Stalfos, one nemesis) after the Forest Medallion; Rhasgar and Gorrak after three temple
// medallions (Forest, Fire, Water: the Light Medallion, given before them, does not count). Before its unlock a
// nemesis never comes. Unlocked ones roam: "every new place", 90 s apart. Vessa, a Gerudo loyal to Ganon and the
// hardest, never roams: she waits at the Spirit Temple's entrance (Desert Colossus, child, once Link knows the
// Requiem of Spirit) and again inside as an adult, after the Iron Knuckle (Nabooru) fight. With all six medallions,
// one boss fight: all of them at once, in the first place Link enters after the sixth. Dark Link stays Smart
// Enemies' (its castle meeting, the last fight before Ganon's Castle). Inside Ganon's Castle the whole gang comes
// once more, each time Link enters, until it is beaten (a mod cannot hold the barrier: see README).

/** Each a copy of an enemy seen spawning and fighting in test runs (Lizalfos 18 runs, Gerudo thief 11, club Moblin
 *  4, Stalfos 1). `count`: actors per appearance. `taken`/`dealt` multiply toughness(level). */
export type Kind = { id: string; name: string; base: string; count: number; taken: number; dealt: number; roams: boolean };
export const KINDS: Kind[] = [
  { id: "Rhasgar", name: "Rhasgar the Scaled", base: "Enemy_Lizalfos", count: 1, taken: 1, dealt: 1, roams: true },
  { id: "Gorrak", name: "Gorrak the Club", base: "Enemy_Moblin_Club", count: 1, taken: 0.8, dealt: 1.25, roams: true },
  { id: "Bones", name: "the Bone Brothers", base: "Enemy_Stalfos", count: 2, taken: 1, dealt: 1, roams: true },
  { id: "Vessa", name: "Vessa, Ganon's Blade", base: "Enemy_MiddleBoss_GerudoThief", count: 1, taken: 0.7, dealt: 1.5, roams: false },
];
export const kind = (id: string): Kind => KINDS.find((k) => k.id === id) ?? KINDS[0];
/** Actors spawned at once, at most (a whole gang is 5). */
export const MAX_ACTORS = 5;

/** All nemeses' records, by kind id. An older save's single record is Rhasgar's. */
export type Pack = Record<string, Nemesis>;
export const fromStoredPack = (v: unknown, old: unknown): Pack => {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  return Object.fromEntries(KINDS.map((k) => [k.id, fromStored(o[k.id] ?? (k.id === "Rhasgar" ? old : null))]));
};

/** Where the story stands: Vessa's meetings beaten (0, 1, 2), the Iron Knuckle seen beaten, the boss fight and the
 *  castle gang beaten. */
export type Story = { vessa: number; knuckle: boolean; boss: boolean; gang: boolean; met: string[]; debt: number;
  /** 0.8: maps seen as a child and as an adult (a first visit brings one), and whether tracking has begun (a save
   *  from before starts it at its next map, which counts as seen: no flood of "first" visits). */
  child: string[]; adult: string[]; tracking: boolean; zora: boolean; zora2: boolean; ambush: boolean; refunded: boolean; hunting: string[]; back93: boolean };
export const fromStoredStory = (v: unknown): Story => {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  return { vessa: int(o.vessa, 2), knuckle: o.knuckle === true, boss: o.boss === true, gang: o.gang === true,
    met: strings(o.met).filter((id) => KINDS.some((k) => k.id === id)), debt: int(o.debt, 99999),
    child: maps(o.child), adult: maps(o.adult), tracking: o.tracking === true, zora: o.zora === true, zora2: o.zora2 === true, ambush: o.ambush === true, refunded: o.refunded === true, back93: o.back93 === true,
    hunting: strings(o.hunting).filter((id) => KINDS.some((k) => k.id === id && k.roams)) };
};

/** What Link has: the temple medallions held (Forest, Fire, Water, Shadow, Spirit), the Light one, the Requiem. */
export type Progress = { temples: string[]; light: boolean; requiem: boolean; adult?: boolean; stones?: number };
export const TEMPLE_MEDALS = ["Forest", "Fire", "Water", "Shadow", "Spirit"];
export const allSix = (p: Progress): boolean => p.light && p.temples.length === 5;
/** 0.9: Rhasgar, the main nemesis, from the start (child and adult); the others only meet the adult; Vessa never roams. */
export const unlocked = (k: Kind, p: Progress): boolean =>
  k.id === "Rhasgar" ? true : k.id === "Vessa" ? false : p.adult === true;

/** Maps a nemesis never roams into: boss rooms (their fight is the game's). */
export const quiet = (map: string): boolean => /Boss/i.test(map);
/** Seconds between roaming appearances: a doorway hop back and forth does not chain them. */
export const COOLDOWN_S = 90;

/** A roaming pick on a map change: an unlocked kind that has not beaten Link here and whose base enemy the map
 *  does not already have (its damage rules match by type, so they would buff the map's own too). `roll` 0..1. */
export const pickKind = (pack: Pack, map: string, p: Progress, has: (base: string) => boolean, roll: number, allow?: string[]): Kind | null => {
  if (quiet(map)) return null;
  const ok = KINDS.filter((k) => k.roams && unlocked(k, p) && !pack[k.id].lost.includes(map) && !has(k.base) && (!allow || allow.includes(k.id)));
  return ok.length ? ok[Math.min(ok.length - 1, Math.floor(roll * ok.length))] : null;
};

/** A story meeting due on entering `map`, or null. */
export type Meeting = { id: "vessa1" | "vessa2" | "boss" | "gang" | "intro" | "ambush"; kinds: Kind[] };
/** A team fight needs every roaming member met alone first: until then the first one not met comes alone
 *  ("intro"). Vessa only ever shows herself at the Spirit Temple: never met there, she joins the team with no intro. */
const team = (id: "boss" | "gang", s: Story): Meeting => {
  const unmet = KINDS.find((k) => k.roams && !s.met.includes(k.id));
  return unmet ? { id: "intro", kinds: [unmet] } : { id, kinds: KINDS };
};
export const storyMeeting = (map: string, adult: boolean, p: Progress, s: Story): Meeting | null => {
  if (map.startsWith("InsideGanonCastle")) return !s.gang ? team("gang", s) : null;
  // 0.9.1: the three spiritual stones held, Rhasgar ambushes the child in Hyrule Field with his minions, until beaten
  if (map === "HyruleField_Child" && !adult && (p.stones ?? 0) >= 3 && !s.ambush) return { id: "ambush", kinds: [kind("Rhasgar")] };
  if (map.startsWith("DesertColossus") && !adult && p.requiem && s.vessa === 0) return { id: "vessa1", kinds: [kind("Vessa")] };
  if (map.startsWith("SpiritTemple") && adult && (s.knuckle || p.temples.includes("Spirit")) && s.vessa < 2)
    return { id: "vessa2", kinds: [kind("Vessa")] };
  if (allSix(p) && !s.boss && !quiet(map) && !map.startsWith("GanonCastle")) return team("boss", s);
  return null;
};

/** The actors to spawn for some kinds: each kind's count, at most MAX_ACTORS in all (the first kinds first). */
export const actorsFor = (kinds: Kind[]): string[] => kinds.flatMap((k) => Array<string>(k.count).fill(k.id)).slice(0, MAX_ACTORS);

/** A story meeting beaten: what changes. */
export const storyWon = (s: Story, id: Meeting["id"]): Story =>
  id === "vessa1" ? { ...s, vessa: Math.max(s.vessa, 1) } : id === "vessa2" ? { ...s, vessa: 2 } :
  id === "boss" ? { ...s, boss: true } : id === "gang" ? { ...s, gang: true } : id === "ambush" ? { ...s, ambush: true } : s;

/** 0.9.1: Rhasgar's minions in the ambush, wave by wave (the game's own enemies; not a Lizalfos: his rules match that type).
 *  With him, at most MAX_ACTORS at once. The fight counts as a team of 4 for the stakes. */
export const MINION_WAVES: readonly (readonly string[])[] = [["Enemy_Wolfos", "Enemy_Wolfos"], ["Enemy_Moblin_Club", "Enemy_Wolfos", "Enemy_Wolfos"]];
export const AMBUSH_TEAM = 4;
export const AMBUSH_LINE = "Rhasgar: \"Three stones, little thief? They're mine. Minions, to me!\"";

/** A roaming team, once every unlocked roaming kind has been met: 2 of them, on a 25% roll (`roll` 0..1, `pick`
 *  0..1 chooses the pair). Else null: one alone (pickKind). */
/** 0.9: after three temple medallions they gang up, the ones Link has met alone: 2 at 3 medallions, 3 at 5, all
 *  at 6. `pick` 0..1 picks where the team starts in the list. (`_roll`: kept for the call site.) */
export const teamSize = (p: Progress): number => (p.temples.length >= 3 ? 3 : p.temples.length >= 1 ? 2 : 0);   // 0.9.2: pairs from the Forest Medallion, all three from the third
export const roamingTeam = (s: Story, p: Progress, _roll: number, pick: number): Kind[] | null => {
  const ok = KINDS.filter((k) => k.roams && unlocked(k, p) && s.met.includes(k.id));
  const n = Math.min(teamSize(p), ok.length);
  if (n < 2) return null;
  const i = Math.floor(pick * ok.length) % ok.length;
  return Array.from({ length: n }, (_, j) => ok[(i + j) % ok.length]);
};

// --- rupee stakes ---
/** What a win pays: alone 50 to 100 by level, a team 200 and 25 more per member. */
export const reward = (level: number, members: number): number =>
  members > 1 ? 200 + 25 * members : 50 + 5 * Math.min(10, Math.max(0, level));
/** What a loss takes: alone 40 and 10 a level, a team 150. */
export const stake = (level: number, members: number): number =>
  members > 1 ? 150 : 40 + 10 * Math.min(10, Math.max(0, level));
/** Rupees in, debt first: a gain pays the debt before it reaches the wallet (held to its size). */
export const gain = (rupees: number, debt: number, amount: number, wallet: number): { rupees: number; debt: number } => {
  const toDebt = Math.min(debt, amount);
  return { rupees: Math.min(wallet, rupees + amount - toDebt), debt: debt - toDebt };
};
/** Rupees out: what the wallet cannot pay becomes debt (the game shows no wallet below 0). */
export const take = (rupees: number, debt: number, amount: number): { rupees: number; debt: number } =>
  ({ rupees: Math.max(0, rupees - amount), debt: debt + Math.max(0, amount - rupees) });

/** Team talk: what one says when it comes (`first`: its first time), or when they come together. */
export const LINES: Record<string, { first: string; again: string }> = {
  Rhasgar: { first: "Rhasgar: \"So you are the one the others whisper about.\"", again: "Rhasgar: \"Gorrak said you were slow. He lied.\"" },
  Gorrak: { first: "Gorrak: \"Gorrak smash small green one!\"", again: "Gorrak: \"Rhasgar owes me rupees. You pay!\"" },
  Bones: { first: "The Bone Brothers: \"Two of us. One of you. Clack clack.\"", again: "The Bone Brothers: \"We told the others where you sleep.\"" },
  Vessa: { first: "Vessa: \"Lord Ganondorf sends his regards.\"", again: "Vessa: \"The fools could not finish you. I will.\"" },
};
export const TEAM_LINE = "\"Together, then!\" The nemeses have joined forces.";

// --- 0.8.0: random encounters and first visits ---
/** Each roaming kind's chance (0..1) to come when Link enters a place: the settings' defaults. */
export const CHANCE: Record<string, number> = { Bones: 0.35, Rhasgar: 0.5, Gorrak: 0.3 };   // 0.9: Rhasgar the main one

/** On entering `map`: which kinds may come. A first visit at this age (once tracking has begun) brings one for sure
 *  (any unlocked roaming kind, no cooldown); else each unlocked roaming kind rolls its own chance, and only after
 *  the 90 s cooldown. `rolls[id]` 0..1. Also returns the story with the map marked seen (tracking begun). */
export const onEnter = (s: Story, map: string, adult: boolean, p: Progress, chance: Record<string, number>,
  rolls: Record<string, number>, cooled: boolean): { story: Story; first: boolean; kinds: string[] } => {
  const seen = adult ? s.adult : s.child;
  const first = s.tracking && !seen.includes(map);
  const story = { ...s, tracking: true, ...(seen.includes(map) ? {} : adult ? { adult: [...s.adult, map] } : { child: [...s.child, map] }) };
  if (quiet(map)) return { story, first, kinds: [] };
  const open = KINDS.filter((k) => k.roams && unlocked(k, p));
  if (first) return { story, first, kinds: open.map((k) => k.id) };
  if (!cooled) return { story, first, kinds: [] };
  return { story, first, kinds: open.filter((k) => (rolls[k.id] ?? 1) < (chance[k.id] ?? 0)).map((k) => k.id) };
};

/** 0.9.1: after the game says Link died, what it was: his life back in play = a fairy revived him; still down after
 *  `waitS` seconds = beaten (a game over); else wait. */
export const afterFall = (life: number, playing: boolean, seconds: number, waitS = 15): "revived" | "beaten" | "wait" =>
  life > 0 && playing ? "revived" : seconds > waitS ? "beaten" : "wait";

/** 0.9.2: the 50 rupees a fairy revive wrongly took at Zora's River (0.9.0) given back once. Rupees and this story
 *  are saved together, so a save that kept that visit (`zora`) kept the loss too; one that did not, lost nothing. */
export const REFUND = 50;
export const owesRefund = (s: Story): boolean => s.zora && !s.refunded;

// --- 0.9.2: pursuit ---
/** A roaming nemesis Link walked away from (not beaten, Link not fallen) hunts him: it comes at every entry, no chance
 *  roll, no cooldown, until he beats it. */
export const hunt = (s: Story, ids: string[]): Story =>
  ({ ...s, hunting: [...new Set([...s.hunting, ...ids.filter((id) => kind(id).roams)])] });
export const unhunt = (s: Story, ids: string[]): Story => ({ ...s, hunting: s.hunting.filter((id) => !ids.includes(id)) });
/** Which hunters come into `map` (never a boss room; a locked one waits). */
export const pursuers = (s: Story, p: Progress, map: string): Kind[] =>
  quiet(map) ? [] : KINDS.filter((k) => s.hunting.includes(k.id) && unlocked(k, p));
