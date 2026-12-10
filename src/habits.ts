// What the enemies learn about the player: slow-moving averages, kept per save slot, so they adapt over sessions
// and forget old habits. Pure logic: no game calls here (tested in test/habits.test.ts).

export type Habits = {
  /** 0..1: how much the player hides behind the shield (blocked hits per fight-second, squashed). */
  turtle: number;
  /** 0..1: how much the player spams attacks (presses per fight-second, squashed). */
  spam: number;
  /** 0..1: share of attack presses that hit nothing. */
  whiff: number;
  /** Seconds of fighting observed, all sessions (how much to trust the numbers). */
  seconds: number;
  /** The button the player attacks with, learned from which press comes right before a hit lands. */
  attackButton: "a" | "b" | "x" | "y";
};

export const fresh = (): Habits => ({ turtle: 0.2, spam: 0.3, whiff: 0.4, seconds: 0, attackButton: "b" });

/** Keeps only valid fields from stored data (older or damaged data never crashes the mod). */
export const fromStored = (v: unknown): Habits => {
  const h = fresh();
  if (!v || typeof v !== "object") return h;
  const o = v as Record<string, unknown>;
  for (const k of ["turtle", "spam", "whiff"] as const) {
    const n = o[k];
    if (typeof n === "number" && Number.isFinite(n)) h[k] = Math.min(1, Math.max(0, n));
  }
  if (typeof o.seconds === "number" && Number.isFinite(o.seconds) && o.seconds >= 0) h.seconds = o.seconds;
  if (o.attackButton === "a" || o.attackButton === "b" || o.attackButton === "x" || o.attackButton === "y")
    h.attackButton = o.attackButton;
  return h;
};

/** One fight window's counts, folded into the habits. */
export type Window = { seconds: number; blocks: number; presses: number; whiffs: number };

// ponytail: exponential moving average with a ~3 minute memory of fighting; tune TAU if it adapts too fast/slow.
const TAU = 180;
const squash = (perSecond: number, half: number): number => perSecond / (perSecond + half);

export const learn = (h: Habits, w: Window): Habits => {
  if (w.seconds <= 0) return h;
  const a = 1 - Math.exp(-w.seconds / TAU);
  const turtle = squash(w.blocks / w.seconds, 0.25);
  const spam = squash(w.presses / w.seconds, 1.2);
  const whiff = w.presses > 0 ? w.whiffs / w.presses : h.whiff;
  return {
    ...h,
    turtle: h.turtle + a * (turtle - h.turtle),
    spam: h.spam + a * (spam - h.spam),
    whiff: h.whiff + a * (whiff - h.whiff),
    seconds: h.seconds + w.seconds,
  };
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
 *  action tree and that tree's nodes for its normal attack and its jump attack. ponytail: each new kind needs its
 *  own crash-tested remap before it goes here. */
export const KINDS = [
  { actor: "Enemy_Lizalfos", copy: "LizSmart", spots: "spots", tree: "AI/Enemy_Lizalfos.action.root.ainb", attacks: { normal: 5, jump: 6 } },
  { actor: "Enemy_MiddleBoss_Lizalfos", copy: "MidLizSmart", spots: "spots_mid", tree: "AI/Enemy_MiddleBoss_Lizalfos.action.root.ainb", attacks: { normal: 37, jump: 38 } },
] as const;

/** The learned style as a setting's text: "turtle/spam/whiff", two decimals each (no ",": LONGSHOT_SET can carry it). */
export const encodeStyle = (h: Habits): string => [h.turtle, h.spam, h.whiff].map((n) => n.toFixed(2)).join("/");

export const decodeStyle = (s: unknown): Habits => {
  const [turtle, spam, whiff] = String(s ?? "").split("/").map((x) => (x.trim() ? Number(x) : Number.NaN));
  return fromStored({ turtle, spam, whiff });
};

/**
 * Which existing attack node a smart Lizalfos' commands go to, from the learned style. Only re-pointing commands at
 * the tree's own nodes: a new node (a random selector) crashed the game in a test run, a plain re-point did not.
 * Taunts (Uproar) always become attacks; against a shield-heavy player they are jump attacks (over the guard), and
 * a strongly shield-heavy player meets jump attacks for its basic attack too.
 */
export const remaps = (h: Habits): { uproar: "normal" | "jump"; basic: "normal" | "jump" } => ({
  uproar: h.turtle >= 0.35 ? "jump" : "normal",
  basic: h.turtle >= 0.6 ? "jump" : "normal",
});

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
