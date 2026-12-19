// What the enemies learn about the player: slow-moving averages, kept per save slot, so they adapt over sessions
// and forget old habits. Pure logic: no game calls here (tested in test/habits.test.ts).

export type Habits = {
  /** 0..1: how much the player hides behind the shield (blocked hits per fight-second, squashed). */
  turtle: number;
  /** 0..1: how much the player spams attacks (presses per fight-second, squashed). */
  spam: number;
  /** 0..1: share of attack presses that hit nothing. */
  whiff: number;
  /** 0..1: share of the player's hits dealt from range (seeds, arrows, bombs, hookshot, boomerang). */
  ranged: number;
  /** 0..1: sidehops and backflips (jump while Z-targeting, stick sideways or back) per fight-second, squashed. */
  dodge: number;
  /** 0..1: share of blocks the player answers with a hit within ~0.75 s (shield, then counter). */
  counter: number;
  /** 0..1: charged spin attacks per fight-second, squashed. */
  spin: number;
  /** 0..1: jump attacks (jump while Z-targeting, stick forward or still) per fight-second, squashed. */
  jumpslash: number;
  /** 0..1: share of fight time spent strafing (Z-targeting while the stick is sideways). */
  strafe: number;
  /** 0..1: share of the player's hits dealt with bombs, the hammer or fire. */
  item: number;
  /** 0..1: share of fight time with an enemy within 3 m. */
  close: number;
  /** 0..1: hits Link takes in fights, per fight-second, squashed. */
  hurt: number;
  /** 0..1: enemies Link finishes, per fight-second, squashed. */
  kill: number;
  /** 0..1: share of fight time spent backing away from the nearest enemy (kiting). Not in the style text. */
  kite: number;
  /** 0..1: share of fight time spent closing in on the nearest enemy (rushing). Not in the style text. */
  rush: number;
  /** The play style's label (ARCHETYPES), changed only with hysteresis (stepArchetype). */
  arch: Arch;
  /** A label beating `arch` by the margin, and for how many learning steps in a row. */
  challenger: Arch | "";
  streak: number;
  /** Skill tier 0..2 from kill·(1−hurt), with hysteresis (stepTier). */
  tier: 0 | 1 | 2;
  /** Seconds of fighting observed, all sessions (how much to trust the numbers). */
  seconds: number;
  /** The button the player attacks with, learned from which press comes right before a hit lands. */
  attackButton: "a" | "b" | "x" | "y";
};

/** The learned rates, in the order the style text keeps them. */
export const TRAITS = ["turtle", "spam", "whiff", "ranged", "dodge", "counter", "spin", "jumpslash", "strafe",
  "item", "close", "hurt", "kill"] as const;

/** Play-style labels: Turtle, Masher, Spinner, Jumper, Duelist, Ranger (sniper), Bomber, Avoider, Neutral. */
export const ARCHETYPES = ["T", "M", "S", "J", "D", "R", "B", "A", "N"] as const;
export type Arch = (typeof ARCHETYPES)[number];
type Trait = (typeof TRAITS)[number];

export const fresh = (): Habits => ({
  turtle: 0.2, spam: 0.3, whiff: 0.4, ranged: 0, dodge: 0, counter: 0, spin: 0, jumpslash: 0, strafe: 0,
  item: 0, close: 0, hurt: 0, kill: 0, kite: 0, rush: 0, arch: "N", challenger: "", streak: 0, tier: 0,
  seconds: 0, attackButton: "b",
});

/** Keeps only valid fields from stored data (older or damaged data never crashes the mod). */
export const fromStored = (v: unknown): Habits => {
  const h = fresh();
  if (!v || typeof v !== "object") return h;
  const o = v as Record<string, unknown>;
  for (const k of TRAITS) {
    const n = o[k];
    if (typeof n === "number" && Number.isFinite(n)) h[k] = Math.min(1, Math.max(0, n));
  }
  for (const k of ["kite", "rush"] as const) {
    const n = o[k];
    if (typeof n === "number" && Number.isFinite(n)) h[k] = Math.min(1, Math.max(0, n));
  }
  if (typeof o.seconds === "number" && Number.isFinite(o.seconds) && o.seconds >= 0) h.seconds = o.seconds;
  if (o.attackButton === "a" || o.attackButton === "b" || o.attackButton === "x" || o.attackButton === "y")
    h.attackButton = o.attackButton;
  if (ARCHETYPES.includes(o.arch as Arch)) h.arch = o.arch as Arch;
  if (ARCHETYPES.includes(o.challenger as Arch)) h.challenger = o.challenger as Arch;
  if (typeof o.streak === "number" && o.streak >= 0 && o.streak < 100) h.streak = Math.floor(o.streak);
  if (o.tier === 0 || o.tier === 1 || o.tier === 2) h.tier = o.tier;
  return h;
};

/** One fight window's counts, folded into the habits. Fields past `whiffs` may be left out (counted as 0). */
export type Window = {
  seconds: number; blocks: number; presses: number; whiffs: number;
  hits?: number; rangedHits?: number; dodges?: number; counters?: number; spins?: number; jumpslashes?: number;
  strafeSeconds?: number; itemHits?: number; closeSeconds?: number; hurts?: number; kills?: number;
  kiteSeconds?: number; rushSeconds?: number;
};

export const emptyWindow = (): Required<Window> => ({
  seconds: 0, blocks: 0, presses: 0, whiffs: 0, hits: 0, rangedHits: 0, dodges: 0, counters: 0, spins: 0,
  jumpslashes: 0, strafeSeconds: 0, itemHits: 0, closeSeconds: 0, hurts: 0, kills: 0, kiteSeconds: 0, rushSeconds: 0,
});

// ponytail: exponential moving average with a ~3 minute memory of fighting; tune TAU if it adapts too fast/slow.
const TAU = 180;
const squash = (perSecond: number, half: number): number => perSecond / (perSecond + half);

export const learn = (h: Habits, w: Window): Habits => {
  if (w.seconds <= 0) return h;
  const n = (x: number | undefined): number => x ?? 0;
  // 0.10.1: a window with no fight (no hit, kill, hurt, block or sword press) only adds play time: walking about read as "no
  // dodges, no shield" and wore a learned Dodger down to Wanderer between fights.
  if (n(w.hits) + n(w.kills) + n(w.hurts) + w.blocks + w.presses === 0) return { ...h, seconds: h.seconds + w.seconds };
  const a = 1 - Math.exp(-w.seconds / TAU);
  const seen: Partial<Record<Trait, number>> = {
    turtle: squash(w.blocks / w.seconds, 0.25),
    spam: squash(w.presses / w.seconds, 1.2),
    dodge: squash(n(w.dodges) / w.seconds, 0.1),
    spin: squash(n(w.spins) / w.seconds, 0.05),
    jumpslash: squash(n(w.jumpslashes) / w.seconds, 0.1),
    strafe: Math.min(1, n(w.strafeSeconds) / w.seconds),
    close: Math.min(1, n(w.closeSeconds) / w.seconds),
  };
  // 0.7.24: skill moves only in windows with a fight in them (a hit, a kill or a hurt): walking about between
  // fights read as "no kills" and wore the tier down (the user's Dodger tier 1 fell back to 0 on its own).
  if (n(w.hits) + n(w.kills) + n(w.hurts) > 0) {
    seen.hurt = squash(n(w.hurts) / w.seconds, 0.1);
    seen.kill = squash(n(w.kills) / w.seconds, 0.03);
  }
  // Shares only move when there was something to share (no hits in a window says nothing about ranged play).
  if (w.presses > 0) seen.whiff = Math.min(1, w.whiffs / w.presses);
  if (n(w.hits) > 0) seen.ranged = Math.min(1, n(w.rangedHits) / n(w.hits));
  if (n(w.hits) > 0) seen.item = Math.min(1, n(w.itemHits) / n(w.hits));
  if (w.blocks > 0) seen.counter = Math.min(1, n(w.counters) / w.blocks);
  const out = { ...h, seconds: h.seconds + w.seconds };
  for (const k of TRAITS) {
    const v = seen[k];
    if (v !== undefined) out[k] = h[k] + a * (v - h[k]);
  }
  out.kite = h.kite + a * (Math.min(1, n(w.kiteSeconds) / w.seconds) - h.kite);
  out.rush = h.rush + a * (Math.min(1, n(w.rushSeconds) / w.seconds) - h.rush);
  return out;
};

/** Votes for the attack button: a press followed by a hit the player dealt within a short time. */
export const pickAttackButton = (votes: Record<string, number>, current: Habits["attackButton"]): Habits["attackButton"] => {
  let best = current;
  let n = votes[current] ?? 0;
  for (const k of ["a", "b", "x", "y"] as const) {
    if ((votes[k] ?? 0) > n + 3) { best = k; n = votes[k]; }
  }
  return best;
};

// ---- what the content module reads at the next start (through settings: it cannot read storage) ----

/** The kinds made smart: the game's actor, the mod's copy of it, the setting its seen placements are kept in, its
 *  action tree and that tree's own nodes the remaps may point commands at (node indexes read from the game's trees:
 *  normal attack = BasicAttack's, jump attack = BasicAttack:Fast's, run = Run's). ponytail: each new kind or target
 *  needs its own crash test first: re-pointing the taunt at the StepJump node crashed the game (2026-12-10). */
export const KINDS = [
  { actor: "Enemy_Lizalfos", copy: "LizSmart", spots: "spots", tree: "AI/Enemy_Lizalfos.action.root.ainb",
    nodes: { normal: 5, jump: 6, run: 18 }, only: null },
  { actor: "Enemy_MiddleBoss_Lizalfos", copy: "MidLizSmart", spots: "spots_mid", tree: "AI/Enemy_MiddleBoss_Lizalfos.action.root.ainb",
    nodes: { normal: 37, jump: 38, run: 2 },
    // ponytail: the miniboss cannot be spawned outside its room (the unchanged one crashes there too), so its new
    // rules are unwatched in combat: only the v0.1.0 ones until a fight in Dodongo's Cavern is tested.
    only: ["Cower", "Uproar", "BasicAttack"] },
  // Its own tree, with the Lizalfos' modules: normal attack = BasicAttack, jump attack = BasicAttack:Fast, Run.
  { actor: "Enemy_Dinolfos", copy: "DinoSmart", spots: "spots_dino", tree: "AI/Enemy_Dinolfos.action.root.ainb",
    nodes: { normal: 10, jump: 11, run: 46 }, only: null },
  // v0.4: other enemies with their own action trees. Only the shared movement commands (and BasicAttack where the
  // tree has a second attack) are re-pointed, at nodes read from each tree: jump = the tree's other attack or leap.
  { actor: "Enemy_Wolfos", copy: "WolfSmart", spots: "spots_wolf", tree: "AI/Enemy_Wolfos.action.root.ainb",
    nodes: { normal: 3, jump: 18, run: 14 }, only: ["BasicAttack", "StepJump", "WalkBackwards", "Strafe", "Walk"] }, // jump = Jump:ToBehind
  { actor: "Enemy_Moblin_Club", copy: "ClubSmart", spots: "spots_club", tree: "AI/Enemy_Moblin_Club.action.root.ainb",
    nodes: { normal: 0, jump: 0, run: 7 }, only: ["WalkBackwards", "Strafe", "Walk"] },
  { actor: "Enemy_ReDead", copy: "ReDeadSmart", spots: "spots_redead", tree: "AI/Enemy_ReDead.action.root.ainb",
    // noDamageRule: its grab hurts Link with no source (seen in game: null/null), so a rule by owner never matches.
    nodes: { normal: 0, jump: 0, run: 39 }, only: ["WalkBackwards", "Strafe", "Walk"], noDamageRule: true },
  // Tried and left out (2026-12-11, smart copy and the game's own spawned in Hyrule Field, poked): the spear Moblin
  // (stands waiting), the silver Iron Knuckle (stays seated) and the Stalchild (digs back in) never fight there,
  // smart or not, so their remaps could not be watched; the Octorok (shoots from water) has no melee to re-point.
] as const;

/** The learned style as a setting's text: the TRAITS, two decimals each, then the label and tier (`T1`), "/"
 *  between (no ",": LONGSHOT_SET can carry it). Older, shorter texts still read: missing parts keep their defaults. */
export const encodeStyle = (h: Habits): string => [...TRAITS.map((k) => h[k].toFixed(2)), `${h.arch}${h.tier}`].join("/");

export const decodeStyle = (s: unknown): Habits => {
  const raw = String(s ?? "").split("/");
  const tag = /^([A-Z])([012])$/.exec(raw[raw.length - 1]?.trim() ?? "");
  const parts = (tag ? raw.slice(0, -1) : raw).map((x) => (x.trim() ? Number(x) : Number.NaN));
  return fromStored({
    ...Object.fromEntries(TRAITS.map((k, i) => [k, parts[i]])),
    ...(tag ? { arch: tag[1], tier: Number(tag[2]) } : {}),
  });
};

// ---- the play style's label and the skill tier (read by the extra enemies and the nemesis, never by the trees:
//      combining remaps per label already crashed the game) ----

/** Each label's score, 0..1. N (neutral) is a fixed 0.30: it wins when no style stands out. A (avoider: keeps away,
 *  neither mashing, shooting, using items nor shielding) only counts when the player hit or finished something in the window. */
export const scores = (h: Habits, engaged = true): Record<Arch, number> => ({
  T: h.turtle * (1 - h.counter),
  M: h.spam * h.whiff,
  S: h.spin,
  J: h.jumpslash * h.close,
  D: (h.strafe + h.dodge + h.counter) / 3,
  R: h.ranged * (1 - h.close),
  B: h.item,
  A: engaged ? (1 - h.close) * (1 - h.spam) * (1 - Math.max(h.ranged, h.item)) * (1 - h.turtle) : 0,
  N: 0.3,
});

export const classify = (h: Habits, engaged = true): Arch => {
  const sc = scores(h, engaged);
  return ARCHETYPES.reduce((best, k) => (sc[k] > sc[best] ? k : best), "N" as Arch);
};

/** One learning step of the label: it changes only when another beats it by 0.10 or more two steps in a row, and
 *  only in a window with a fight (0.10.1: a walk with no fight zeroed the Dodger score, so a learned Dodger fell to
 *  Wanderer between Forest Temple and Kokiri Forest). */
export const stepArchetype = (h: Habits, engaged = true): Habits => {
  if (!engaged) return h;
  const sc = scores(h, engaged);
  const best = classify(h, engaged);
  if (best === h.arch || sc[best] < sc[h.arch] + 0.1) return { ...h, challenger: "", streak: 0 };
  const streak = h.challenger === best ? h.streak + 1 : 1;
  return streak >= 2 ? { ...h, arch: best, challenger: "", streak: 0 } : { ...h, challenger: best, streak };
};

/** 0.7.24: the habits to go on with after a load: the save's (it goes back with the game's on a reload or an
 *  older autosave) or the playthrough's copy in the profile store (written at every learning step), whichever has
 *  learned longer, so a death, a reload or an autosave rotation never loses what was learned. Pure: tested. */
/** 0.10.2: the playthrough's id: the save's; else the one last used in this slot (the profile store, written at once:
 *  the save's copy only lands when the game saves, so a death reload before that made a new id each load and lost
 *  the profile copy); else a fresh one. Pure: tested. (ponytail: a new game in a used slot inherits that slot's
 *  learning until its first save holds its own id; a per-file fingerprint if that matters.) */
export const pickRunId = (fromSave: unknown, bySlot: unknown, slot: number | null, fresh: string): string => {
  if (typeof fromSave === "string" && fromSave) return fromSave;
  const m = bySlot && typeof bySlot === "object" ? bySlot as Record<string, unknown> : {};
  const last = slot === null ? null : m[String(slot)];
  return typeof last === "string" && last ? last : fresh;
};
export const pickHabits = (fromSave: Habits, fromRun: Habits | null): Habits =>
  fromRun && fromRun.seconds > fromSave.seconds ? fromRun : fromSave;
/** The profile store's habits by playthrough, the newest `keep` only (by learned seconds). Pure: tested. */
export const keepRuns = (all: Record<string, Habits>, keep = 16): Record<string, Habits> =>
  Object.fromEntries(Object.entries(all).sort((a, b) => b[1].seconds - a[1].seconds).slice(0, keep));

export const skill = (h: Habits): number => h.kill * (1 - h.hurt);
const SKILL_FROM = 300;   // seconds of fighting before the tier moves at all

/** Tier 1 from skill 0.50, tier 2 from 0.65; down only 0.10 below those (0.7.24: sticky, was 0.05). */
export const stepTier = (h: Habits): Habits => {
  if (h.seconds < SKILL_FROM) return { ...h, tier: 0 };
  const s = skill(h);
  let t = h.tier;
  if (s >= 0.65) t = 2;
  else if (s >= 0.5) t = Math.max(t, 1) as 0 | 1 | 2;
  if (t === 2 && s < 0.55) t = 1;
  if (t >= 1 && s < 0.4) t = 0;
  return { ...h, tier: t };
};

export type Node = "normal" | "jump" | "run";
export type Remap = { command: string; to: Node; why: string };

/**
 * How a smart Lizalfos' tree is recomposed from the learned style: each command re-pointed at one of the tree's own
 * nodes, one rule per learned pattern. Only re-points: a new node (a random selector) crashed the game in a test
 * run, a plain re-point did not. Cower always becomes the jump attack (it presses its advantage instead).
 */
export const remaps = (h: Habits): Remap[] => {
  const out: Remap[] = [{ command: "Cower", to: "jump", why: "always" }];
  // Taunt (Uproar, which leaves it open): its quick plain attack against counter-attackers (no slow leap to answer),
  // over the guard against turtles.
  if (h.counter >= 0.4) out.push({ command: "Uproar", to: "normal", why: "counter" });
  else out.push({ command: "Uproar", to: h.turtle >= 0.35 ? "jump" : "normal", why: h.turtle >= 0.35 ? "shield" : "always" });
  if (h.turtle >= 0.6) out.push({ command: "BasicAttack", to: "jump", why: "shield" });
  // Its evasive hop becomes a leaping attack that follows sidehops and backflips.
  if (h.dodge >= 0.35) out.push({ command: "StepJump", to: "jump", why: "dodge" });
  // Backing off slowly becomes a leaping attack: it punishes the recovery of mashing, spins and jump attacks.
  if ((h.spam >= 0.55 && h.whiff >= 0.45) || h.spin >= 0.4 || h.jumpslash >= 0.4)
    out.push({ command: "WalkBackwards", to: "jump", why: "mash/spin/jumpslash" });
  // Circling becomes closing in on players who shoot from range; walking becomes running on players who strafe.
  if (h.ranged >= 0.35) out.push({ command: "Strafe", to: "run", why: "ranged" });
  if (h.strafe >= 0.4) out.push({ command: "Walk", to: "run", why: "strafe" });
  // 0.8.1: the learned label always brings its own counter, even when no single trait crossed its line (a "Dodger"
  // whose dodge stayed under 0.35 got no answer at all: the live log showed only the [always] rules).
  const byArch: Partial<Record<Arch, Remap>> = {
    A: { command: "StepJump", to: "jump", why: "dodger" },
    T: { command: "BasicAttack", to: "jump", why: "turtle" },
    M: { command: "WalkBackwards", to: "jump", why: "masher" }, S: { command: "WalkBackwards", to: "jump", why: "spinner" },
    J: { command: "WalkBackwards", to: "jump", why: "jumper" },
    R: { command: "Strafe", to: "run", why: "archer" }, B: { command: "Strafe", to: "run", why: "bomber" },
    D: { command: "Walk", to: "run", why: "duelist" },
  };
  const a = byArch[h.arch];
  if (a && !out.some((r) => r.command === a.command)) out.push(a);
  return out;
};

/** Shadow Link's smart copy: the game's Dark Link tree (pack-local, so it can be copied), its commands re-pointed at
 *  its own nodes (indices read from the tree with tools/treesum.py): 31 BackFlip, 32 Parry, 39 SideStep, 109 Dash. Spawned in place of the game's own at every Shadow Link meeting. */
export const DARK = { actor: "Enemy_MiddleBoss_DarkLink", copy: "DarkSmart", tree: "AI/Enemy_MiddleBoss_DarkLink.action.root.ainb" } as const;
export type DarkRemap = { command: string; to: number; why: string };

/** How Shadow Link answers the player's habits: re-points only (as for the Lizalfos). Pure: tested. */
export const darkRemaps = (h: Habits): DarkRemap[] => {
  const out: DarkRemap[] = [];
  // Jump attacks (the stun-lock that beats him): he backflips out of the sidestep, and a guarded hit is parried.
  if (h.jumpslash >= 0.3) out.push({ command: "SideStep", to: 31, why: "jumpslash" }, { command: "InterruptGuard", to: 32, why: "jumpslash" });
  // Shots and items from afar: he closes in at a dash. Not Wait -> 113 (Rolling): a test run (run-030508) had him
  // roll in place for good, 12 m from Link (each wait became another roll).
  if (h.ranged + h.item >= 0.3) out.push({ command: "Walk:Slow", to: 109, why: "ranged/item" });
  // Spins and mashing: a hit that lands on him is answered with a parry. Not BasicAttack -> 45 (the quick-cancel
  // attack): a test run (run-030132) froze him in it, swinging in place 25 m from Link.
  if (h.spin >= 0.35 || (h.spam >= 0.55 && h.whiff >= 0.45)) out.push({ command: "InterruptSmallHit", to: 32, why: "spin/mash" });
  return out;
};

/** Placements to swap, as a setting's text: "file:id+id;file:id" (no "," or "=": LONGSHOT_SET can carry it). Bad
 *  pieces are dropped. */
export type Spots = Map<string, Set<string>>;

export const parseSpots = (s: unknown): Spots => {
  const out: Spots = new Map();
  for (const part of String(s ?? "").split(";")) {
    const [file, ids] = part.split(":");
    if (!file || !/^[\w/.\-]+$/.test(file) || !ids) continue;
    const set = new Set(ids.split("+").filter((id) => /^[0-9a-f]{16}$/.test(id)));
    if (set.size) out.set(file, set);
  }
  return out;
};

export const spotsText = (spots: Spots): string =>
  [...spots].map(([file, ids]) => `${file}:${[...ids].join("+")}`).join(";");

/** Adds placements; false when nothing was new or the text would pass `max` bytes (then nothing is added). */
export const addSpots = (spots: Spots, found: { file: string; id: string }[], max = 4096): boolean => {
  const next: Spots = new Map([...spots].map(([f, s]) => [f, new Set(s)]));
  let added = false;
  for (const { file, id } of found) {
    const set = next.get(file) ?? new Set<string>();
    if (!set.has(id)) { set.add(id); added = true; }
    next.set(file, set);
  }
  if (!added || spotsText(parseSpots(spotsText(next))).length > max) return false;
  spots.clear();
  for (const [f, s] of parseSpots(spotsText(next))) spots.set(f, s);
  return true;
};

// ---- extra enemies for skilled players (placed by the content module at the next start) ----

/** Open-field maps only (no dungeons, towns or minibosses), by the map folder's start (`HyruleField`). */
export const OPEN_FIELD = ["HyruleField", "LostWood", "SacredForestMeadow", "ZoraRiver", "GerudoValley", "DesertColossus",
  "HountedWasteland", "HauntedWasteland", "DeathMountainTrail", "DeathMountainCrater", "Graveyard"];
/** Enemies that may be cloned (simple field enemies, no spawners or bosses). ponytail: grow only with a crash test. */
// (No Octorok: it lives in water, 2 m beside it may be land. No Skulltula or Moblin: they hang or stand guard.)
export const CLONABLE = /^Enemy_(Tektite|Peahat|Leever|Guay|Keese|Wolfos|Lizalfos)/;
export const isOpenField = (map: string): boolean => OPEN_FIELD.some((m) => map.startsWith(m));
// Temples (v0.5): beside a room's own ground enemy, a different kind from the pool, so rooms mix enemy types. The
// placements the game's room-clear checks name stay the game's own; an extra only adds a fight (tested: doors open).
export const DUNGEONS = ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly", "ForestTemple", "FireTemple",
  "WaterTemple", "ShadowTemple", "SpiritTemple", "BottomOfTheWell", "IceCavern", "GerudoTrainingGround", "InsideGanonCastle"];
export const isDungeon = (map: string): boolean => DUNGEONS.includes(map);
/** Ground enemies whose spot a temple extra may share (no flyers, swimmers, wall or ceiling ones, no minibosses). */
export const TEMPLE_ANCHOR = /^Enemy_(Stalfos|Stalfos_Weak|Wolfos|ReDead|Gibdo|Lizalfos|Dinolfos|LikeLike|Dodongo|Freezard)$/;
export const TEMPLE_POOL = ["Enemy_Lizalfos", "Enemy_Dinolfos", "Enemy_Wolfos", "Enemy_Moblin_Club", "Enemy_Stalfos"];
/** Enemies made harder inside dungeons (damage rule owners; the animation rules take the non-smart ones too). */
export const DUNGEON_FOES = ["Enemy_Stalfos", "Enemy_Stalfos_Weak", "Enemy_Gibdo", "Enemy_Dodongo", "Enemy_Wolfos_White",
  "Enemy_Lizalfos", "Enemy_Dinolfos", "Enemy_Wolfos", "Enemy_Moblin_Club", "Enemy_LikeLike", "Enemy_Freezard", "Enemy_ReDead",
  "Enemy_MiddleBoss_Lizalfos", "Enemy_MiddleBoss_DarkLink"];
export const DUNGEON_SPEED = 1.15;
export const DUNGEON_DAMAGE = { scale: 1.5 } as const;   // then x progress and tier (caps.ts)
export const PER_MAP = 3;
export const TOTAL = 12;

export type Extra = { map: string; age: "child" | "adult" | "both"; actor: string; pos: [number, number, number] };

/** A placement's map folder and age from its file: `Banc/HyruleField/HyruleField_Child_Dynamic.bcett.byml.zs` (or
 *  `_Static`: some maps keep their enemies there). */
export const mapOfFile = (file: string): { map: string; age: Extra["age"] } | null => {
  const m = /^Banc\/(\w+)\/(\w+?)_(?:(Child|Adult)_)?(?:Dynamic|Static)\./.exec(file);
  if (!m || /AlwaysRespawn/.test(file)) return null;
  return { map: m[1], age: m[3] === "Child" ? "child" : m[3] === "Adult" ? "adult" : "both" };
};

/** As a setting's text: `map:age:actor:x:y:z;...` (no "," or "="). Bad pieces are dropped. */
export const parseExtras = (s: unknown): Extra[] => {
  const out: Extra[] = [];
  for (const part of String(s ?? "").split(";")) {
    const [map, age, actor, ...xyz] = part.split(":");
    const pos = xyz.map(Number);
    if (!map || !/^\w+$/.test(map) || !(age === "child" || age === "adult" || age === "both")) continue;
    if (!(CLONABLE.test(actor ?? "") || TEMPLE_POOL.includes(actor)) || !/^\w+$/.test(actor) || pos.length !== 3 || !pos.every(Number.isFinite)) continue;
    out.push({ map, age, actor, pos: pos as [number, number, number] });
  }
  return out;
};

export const extrasText = (list: Extra[]): string =>
  list.map((e) => [e.map, e.age, e.actor, ...e.pos.map((v) => v.toFixed(1))].join(":")).join(";");

/** Notes up to PER_MAP clonable enemies of an open-field map not noted before. False when nothing new or the text
 *  would pass `max` (then nothing is added). */
export const addExtras = (list: Extra[], placements: { file: string; actor: string; position: [number, number, number] }[],
  max = 4096): boolean => {
  const fresh: Extra[] = [];
  for (const p of placements) {
    if (!CLONABLE.test(p.actor)) continue;
    const where = mapOfFile(p.file);
    if (!where || !isOpenField(where.map)) continue;
    if (list.some((e) => e.map === where.map && e.age === where.age)) continue;
    if (fresh.filter((e) => e.map === where.map && e.age === where.age).length >= PER_MAP) continue;
    fresh.push({ ...where, actor: p.actor, pos: [...p.position] as [number, number, number] });
  }
  if (!fresh.length || extrasText([...list, ...fresh]).length > max) return false;
  list.push(...fresh);
  return true;
};

/** Notes up to PER_MAP spots of a temple, 10 m apart at least (other rooms, mostly), each with a pool kind that is not
 *  the room's own (picked from its position, so the same each time). False when nothing new. */
export const addTempleExtras = (list: Extra[], placements: { file: string; actor: string; position: [number, number, number] }[],
  max = 4096): boolean => {
  const fresh: Extra[] = [];
  for (const p of placements) {
    if (!TEMPLE_ANCHOR.test(p.actor)) continue;
    const where = mapOfFile(p.file);
    if (!where || !isDungeon(where.map) || list.some((e) => e.map === where.map)) continue;
    const mine = fresh.filter((e) => e.map === where.map);
    if (mine.length >= PER_MAP || mine.some((e) => Math.hypot(e.pos[0] - p.position[0], e.pos[2] - p.position[2]) < 10)) continue;
    const pool = TEMPLE_POOL.filter((k) => !p.actor.startsWith(k));
    const actor = pool[Math.abs(Math.round(p.position[0]) + Math.round(p.position[2])) % pool.length];
    // 2 m from it, on the side farthest from the map's other placements (no crate, door or enemy under it).
    const [x, y, z] = p.position;
    const room = placements.filter((q) => q !== p && Math.hypot(q.position[0] - x, q.position[2] - z) < 6);
    const clear = (c: number[]) => Math.min(99, ...room.map((q) => Math.hypot(q.position[0] - c[0], q.position[2] - c[2])));
    const pos = [[x + 2, y, z], [x - 2, y, z], [x, y, z + 2], [x, y, z - 2]].sort((a, b) => clear(b) - clear(a))[0];
    fresh.push({ ...where, actor, pos: pos as [number, number, number] });
  }
  if (!fresh.length || extrasText([...list, ...fresh]).length > max) return false;
  list.push(...fresh);
  return true;
};

/** What the content module places: `tier` clones per map (never more than the map's own noted enemies, nor
 *  PER_MAP), TOTAL at most, each 2 m beside the enemy it copies. */
export const planExtras = (list: Extra[], tier: number, beside = 2): Extra[] => {
  const out: Extra[] = [];
  const per = new Map<string, number>();
  for (const e of list) {
    const k = `${e.map}:${e.age}`;
    const n = per.get(k) ?? 0;
    if (n >= Math.min(tier, PER_MAP) || out.length >= TOTAL) continue;
    per.set(k, n + 1);
    out.push({ ...e, pos: [e.pos[0] + beside, e.pos[1], e.pos[2]] });
  }
  return out;
};
