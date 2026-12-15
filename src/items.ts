// Shadow Link and Rhasgar use items, mirroring the player's most-used one (the learned attack vector):
// - items or ranged most: a bomb (Item_Bomb), set down just behind Link and lit (actors.light: the fuse, blast and
//   damage are the game's; seen hitting Link for 2, damage=bomb: run-220942);
// - else a fire burst: Link within BURST_RANGE of him when it goes off loses 1 heart x progress and tier (a life write,
//   never below 1 heart: the API has no fire to spawn, so this is emulated like the thieves' burn).
// No arrows: a spawned NormalArrow takes the throw (setVelocity answers true) but only falls (velocity 0,-0.44,0)
// and the game removes it within 10 frames (run-221801); Shadow Link's "dark arrows" stay his veil (fx.ts).
// Each is telegraphed (a line and a rumble, TELEGRAPH frames before) and comes every 6..10 s (6..8 at tier 2).
// Rhasgar uses one item a meeting. Anything that fails is dropped for the rest of the game (fail open, logged).
import actors from "longshot/actors";
import settings from "longshot/settings";
import player from "longshot/player";
import input from "longshot/input";
import { placeNear } from "./place.ts";
import log from "longshot/log";
import { say } from "./say.ts";
import mods from "longshot/mods";
import { NORMAL_MAX, coopOn, scaleNow } from "./caps.ts";

export type Use = "bomb" | "burst";
// Tried in turn until one lights: Item_Bomb takes it (run-220426); LiftableExplodeObject_BallBomb cannot be made
// (run-215205); Obj_Bomb is made but refuses the light (run-215626).
export const BOMBS = ["Item_Bomb", "Obj_Bomb", "Obj_BombFlower_A_01"];
let bombAt = 0;
export const TELEGRAPH = 45, BURST_RANGE = 5, RANGE = 15, BURST_HURT = 4;   // 1 heart, then x progress and tier   // farther than RANGE m he is not fighting

/** The item that mirrors the player's attack vector (shares, summing to 1). Pure: tested. */
export const pickUse = (attack: Record<string, number>): Use =>
  (attack.item ?? 0) + (attack.ranged ?? 0) > 0.15 ? "bomb" : "burst";
/** Frames to the next use: 6..10 s at tier 0, 6..8 at tier 2. Pure: tested. */
export const cooldown = (tier: number, r: number): number => Math.round((6 + (4 - tier) * r) * 60);
/** Life after a burst at `life`: never below 1 heart, never heals. Pure: tested. */
/** Rhasgar's hits land x(1 + 0.15 a level) in the Nemesis mod (its toughness()); his burst the same. Pure: tested. */
export const levelScale = (level: number): number => 1 + 0.15 * Math.max(0, Math.min(10, level));
let rhasgarLevel = 0;   // fail open: no Nemesis, or no word from it yet, is level 0 (Lv 1)
try { mods.event<number>("fdelaesp/nemesis:level").on((v) => { if (typeof v === "number") rhasgarLevel = v; }); } catch { /* no events: level 0 */ }
// 0.7.21: one burst takes at most a quarter of Link's max life (it is a life write: no damage rule, Nemesis' cap
// included, sees it; in game a level-2 Rhasgar's burst took 12 -> 4), and never leaves him under a heart.
export const burstLife = (life: number, hurt: number, maxLife = 0): number =>
  life <= 4 ? life : Math.max(4, life - (maxLife > 0 ? Math.min(hurt, Math.max(1, Math.floor(maxLife / 4))) : hurt));

type User = { key: string; name: "shadow" | "rhasgar"; use: Use; next: number; fireAt: number; left: number };
let user: User | null = null;
const broken = new Set<Use>();
const spent = new Set<string>();   // Rhasgar's keys that had their one use
// A fresh bomb takes no light on its first frames: asked again each frame for half a second.
let pending: { what: string; light: () => boolean; until: number } | null = null;

export const itemUserKey = (): string | null => user?.key ?? null;
/** A new user (his key) for this meeting; null ends it. */
export const setItemUser = (key: string | null, name: "shadow" | "rhasgar", use: Use, frame: number, tier: number): void => {
  user = key && !broken.has(use) && !spent.has(key) ? { key, name, use, next: frame + cooldown(tier, Math.random()), fireAt: -1, left: name === "rhasgar" ? 1 : Infinity } : null;
  if (user && name === "rhasgar") spent.add(key as string);
  if (user) log.info(`smartenemies: ${name} will use ${use}`);
};
export const stopItems = (): void => { user = null; pending = null; };

const fail = (u: User, why: string): void => {
  broken.add(u.use);
  if (user === u) user = null;
  log.warn(`smartenemies: ${u.name} ${u.use} dropped: ${why}`);
};
const nextBomb = (u: User, why: string): void => {
  log.info(`smartenemies: ${BOMBS[bombAt]} ${why}`);
  if (++bombAt >= BOMBS.length) fail(u, `no bomb: ${why}`);
};

let rot = 0;
/** test (debug): the items in turn, Rhasgar's one use not limited, so one run tries every one. */
export const itemFrame = (frame: number, tier: number, test = false): void => {
  if (pending) {
    const ok = pending.light();
    if (ok || frame >= pending.until) {
      log.info(`smartenemies: ${pending.what} (${ok ? "lit" : "not lit"})`);
      pending = null;
      if (!ok && user?.use === "bomb") nextBomb(user, "takes no light");
    }
  }
  const u = user;
  if (!u) return;
  const me = actors.list({ key: u.key, limit: 1 })[0];
  const p = player.state();
  if (!me?.position || !p?.position) { user = null; return; }   // gone: the died/removed events end the meeting too
  const dx = p.position.x - me.position.x, dz = p.position.z - me.position.z;
  const d = Math.hypot(dx, dz);
  if (test) u.left = Math.max(u.left, 1);
  if (u.fireAt < 0) {
    if (frame < u.next || u.left <= 0 || d > RANGE) return;
    if (test) { const ok = (["bomb", "burst"] as Use[]).filter((x) => !broken.has(x)); u.use = ok[rot++ % ok.length] ?? u.use; }
    u.fireAt = frame + TELEGRAPH;
    say(`items.${u.use}`, { speaker: u.name === "shadow" ? "speaker.shadow" : "speaker.rhasgar", seconds: 2 });
    input.rumble({ strength: 0.3, seconds: 0.3 });
    return;
  }
  if (frame < u.fireAt) return;
  u.fireAt = -1; u.left--; u.next = frame + cooldown(tier, Math.random());
  try {
    if (u.use === "burst" || coopOn(() => settings.get("coop"))) {   // co-op: a burst, not a bomb (spawns are not shared)
      if (d <= BURST_RANGE && p.life != null) player.set({ life: burstLife(p.life, Math.min(NORMAL_MAX, Math.round(BURST_HURT * scaleNow() * (u.name === "rhasgar" ? levelScale(rhasgarLevel) : 1))), p.maxLife ?? 0) });
      input.rumble({ strength: 0.7, seconds: 0.4 });
      log.info(`smartenemies: ${u.name} fire burst (${d <= BURST_RANGE ? "hit" : "missed"}, ${d.toFixed(1)} m${u.name === "rhasgar" ? `, his level ${rhasgarLevel}` : ""})`);
      return;
    }
    const k = d > 0 ? 0.7 / d : 0;   // just behind Link, away from him (his own blast took him: run-220714)
    const behind = { x: p.position.x + dx * k, y: p.position.y, z: p.position.z + dz * k };
    const type = BOMBS[bombAt];
    // 0.7.20: through place.ts like every spawn: on the ground 0.7 m behind Link (no view asked), else at his feet
    placeNear(behind, 0.01, 0, false).then((pl) => actors.spawn({ type, position: pl.at })).then((key) => {
      const a = key ? actors.list({ key, limit: 1 })[0] : undefined;
      if (!a) { nextBomb(u, "could not be made"); return; }
      pending = { what: `${u.name} ${type} at Link, ${d.toFixed(1)} m, life ${p.life}`, until: frame + 30, light: () => actors.light(a.actor) };
    }, (e) => fail(u, e instanceof Error ? e.message : String(e)));
  } catch (e) { fail(u, e instanceof Error ? e.message : String(e)); }
};
