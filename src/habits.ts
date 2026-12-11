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
  /** Seconds of fighting observed, all sessions (how much to trust the numbers). */
  seconds: number;
  /** The button the player attacks with, learned from which press comes right before a hit lands. */
  attackButton: "a" | "b" | "x" | "y";
};

/** The learned rates, in the order the style text keeps them. */
export const TRAITS = ["turtle", "spam", "whiff", "ranged", "dodge", "counter", "spin", "jumpslash", "strafe"] as const;
type Trait = (typeof TRAITS)[number];

export const fresh = (): Habits => ({
  turtle: 0.2, spam: 0.3, whiff: 0.4, ranged: 0, dodge: 0, counter: 0, spin: 0, jumpslash: 0, strafe: 0,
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
  if (typeof o.seconds === "number" && Number.isFinite(o.seconds) && o.seconds >= 0) h.seconds = o.seconds;
  if (o.attackButton === "a" || o.attackButton === "b" || o.attackButton === "x" || o.attackButton === "y")
    h.attackButton = o.attackButton;
  return h;
};

/** One fight window's counts, folded into the habits. Fields past `whiffs` may be left out (counted as 0). */
export type Window = {
  seconds: number; blocks: number; presses: number; whiffs: number;
  hits?: number; rangedHits?: number; dodges?: number; counters?: number; spins?: number; jumpslashes?: number;
  strafeSeconds?: number;
};

export const emptyWindow = (): Required<Window> => ({
  seconds: 0, blocks: 0, presses: 0, whiffs: 0, hits: 0, rangedHits: 0, dodges: 0, counters: 0, spins: 0,
  jumpslashes: 0, strafeSeconds: 0,
});

// ponytail: exponential moving average with a ~3 minute memory of fighting; tune TAU if it adapts too fast/slow.
const TAU = 180;
const squash = (perSecond: number, half: number): number => perSecond / (perSecond + half);

export const learn = (h: Habits, w: Window): Habits => {
  if (w.seconds <= 0) return h;
  const a = 1 - Math.exp(-w.seconds / TAU);
  const n = (x: number | undefined): number => x ?? 0;
  const seen: Partial<Record<Trait, number>> = {
    turtle: squash(w.blocks / w.seconds, 0.25),
    spam: squash(w.presses / w.seconds, 1.2),
    dodge: squash(n(w.dodges) / w.seconds, 0.1),
    spin: squash(n(w.spins) / w.seconds, 0.05),
    jumpslash: squash(n(w.jumpslashes) / w.seconds, 0.1),
    strafe: Math.min(1, n(w.strafeSeconds) / w.seconds),
  };
  // Shares only move when there was something to share (no hits in a window says nothing about ranged play).
  if (w.presses > 0) seen.whiff = Math.min(1, w.whiffs / w.presses);
  if (n(w.hits) > 0) seen.ranged = Math.min(1, n(w.rangedHits) / n(w.hits));
  if (w.blocks > 0) seen.counter = Math.min(1, n(w.counters) / w.blocks);
  const out = { ...h, seconds: h.seconds + w.seconds };
  for (const k of TRAITS) {
    const v = seen[k];
    if (v !== undefined) out[k] = h[k] + a * (v - h[k]);
  }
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
] as const;

/** The learned style as a setting's text: the TRAITS, two decimals each, "/" between (no ",": LONGSHOT_SET can
 *  carry it). Older, shorter texts still read: missing traits keep their defaults. */
export const encodeStyle = (h: Habits): string => TRAITS.map((k) => h[k].toFixed(2)).join("/");

export const decodeStyle = (s: unknown): Habits => {
  const parts = String(s ?? "").split("/").map((x) => (x.trim() ? Number(x) : Number.NaN));
  return fromStored(Object.fromEntries(TRAITS.map((k, i) => [k, parts[i]])));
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
