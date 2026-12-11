// Live learning, while playing (trees cannot change mid-play: only the smart enemies' animation speed is tuned).
// An order-2 Markov chain guesses the player's next move from their last two; a discounted Thompson-sampling bandit,
// one per guessed move (4 contexts), picks one of 4 animation speeds every 10 s and is rewarded when that speed
// got a hit on Link. Pure logic: no game calls here (tested in test/logic.test.ts).

/** The player's moves: Attack that hit, Whiff, Guard, Dodge, Jump attack, Spin, Ranged hit. */
export type Move = "A" | "W" | "G" | "D" | "J" | "S" | "R";

/** The 4 contexts: what the chain thinks comes next. */
export const contextOf = (m: Move | null): number =>
  m === "G" ? 1 : m === "D" ? 2 : m === "A" || m === "W" || m === "J" || m === "S" ? 0 : 3;

export type Chain = Map<string, Map<Move, number>>;

/** Counts the move after the last two; a pair's counts halve past 64, so old habits fade. */
export const observe = (c: Chain, prev2: Move | null, prev1: Move | null, next: Move): void => {
  if (!prev1) return;
  const key = `${prev2 ?? "_"}${prev1}`;
  const row = c.get(key) ?? new Map<Move, number>();
  row.set(next, (row.get(next) ?? 0) + 1);
  let total = 0;
  for (const v of row.values()) total += v;
  if (total > 64) for (const [k, v] of row) row.set(k, v / 2);
  c.set(key, row);
};

export const predict = (c: Chain, prev2: Move | null, prev1: Move | null): Move | null => {
  if (!prev1) return null;
  const row = c.get(`${prev2 ?? "_"}${prev1}`);
  if (!row) return null;
  let best: Move | null = null;
  let n = 0;
  for (const [k, v] of row) if (v > n) { best = k; n = v; }
  return best;
};

/** Animation speeds the bandit picks from (1 is the game's own). */
export const ARMS = [0.9, 1.1, 1.3, 1.5] as const;
const GAMMA = 0.97;  // ponytail: each update of a context fades its old evidence by 3% (~33 steps of memory); tune if it chases noise

export type Bandit = { s: number[][]; f: number[][] };   // discounted successes / failures, [context][arm]

export const newBandit = (): Bandit => ({
  s: [0, 1, 2, 3].map(() => ARMS.map(() => 0)),
  f: [0, 1, 2, 3].map(() => ARMS.map(() => 0)),
});

// Gamma(k, 1) for k >= 1 (Marsaglia-Tsang); Beta(a, b) = X / (X + Y).
const normal = (rnd: () => number): number =>
  Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const gamma = (k: number, rnd: () => number): number => {
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (let i = 0; i < 32; i++) {   // accepts ~98% of tries: 32 always end in practice
    const x = normal(rnd);
    let v = 1 + c * x;
    if (v <= 0) continue;
    v = v * v * v;
    if (Math.log(1 - rnd()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
  return k;   // its mean
};
const beta = (a: number, b: number, rnd: () => number): number => {
  const x = gamma(a, rnd);
  return x / (x + gamma(b, rnd));
};

/** Thompson sampling: the arm whose sampled hit chance is highest. */
export const choose = (b: Bandit, ctx: number, rnd: () => number = Math.random): number => {
  let best = 0, top = -1;
  for (let i = 0; i < ARMS.length; i++) {
    const p = beta(1 + b.s[ctx][i], 1 + b.f[ctx][i], rnd);
    if (p > top) { top = p; best = i; }
  }
  return best;
};

export const reward = (b: Bandit, ctx: number, arm: number, hit: boolean): void => {
  for (let i = 0; i < ARMS.length; i++) { b.s[ctx][i] *= GAMMA; b.f[ctx][i] *= GAMMA; }
  if (hit) b.s[ctx][arm] += 1;
  else b.f[ctx][arm] += 1;
};

/** How hard the smart enemies hit Link, by skill tier. */
export const DAMAGE_BY_TIER = [1, 1.25, 1.5] as const;
