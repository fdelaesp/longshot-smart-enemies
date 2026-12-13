// The journal: one "[SE-J] <kind> <json>" line in the game's log per event, and "[SE-J] GLITCH <kind> <json>" when
// something looks wrong, so tools/learner.py can tell what happened in real play without the player describing it.
// Rate-limited per kind (and per actor for the stuck check) so the log stays small. Fail open: never throws.
import log from "longshot/log";

/** Rate limiter: whether `key` may print at `now` (ms), at most once per `every` ms. Pure but for its map: tested. */
export const limiter = (every: number) => {
  const last = new Map<string, number>();
  return (key: string, now: number): boolean => {
    const t = last.get(key);
    if (t != null && now - t < every) return false;
    last.set(key, now);
    return true;
  };
};

/** Whether a line may print: every hit on Link always (the learner counts them), the rest once per kind per 3 s.
 *  Pure but for the limiter's map: tested. */
export const mayPrint = (allow: (key: string, now: number) => boolean, tag: string, kind: string, now: number): boolean =>
  (tag === "" && kind.startsWith("hit ")) || allow(`${tag}${kind}`, now);
const allow = limiter(3000);
const line = (tag: string, kind: string, data: Record<string, unknown>): void => {
  try { if (mayPrint(allow, tag, kind, Date.now())) log.info(`[SE-J] ${tag}${kind} ${JSON.stringify(data)}`); } catch { /* never in the way */ }
};
export const jEvent = (kind: string, data: Record<string, unknown> = {}): void => line("", kind, data);
export const jGlitch = (kind: string, data: Record<string, unknown> = {}): void => line("GLITCH ", kind, data);

/** Stuck check: an enemy that kept one behaviour and moved under 0.3 m for over 8 s (with Link near). Pure: tested.
 *  `seen` maps an actor key to where/what it was first seen doing; returns true once when it crosses the limit. */
export type Seen = Map<string, { bhv: string; x: number; z: number; since: number; told: boolean }>;
export const STUCK_MS = 8000;
/** Link frozen: the stick pushed for 20 s and Link moved under 0.3 m (a wall can do it: the learner says so). */
export const FROZEN_MS = 20000;
/** A hitch: one game frame that took over 1 s of wall time in play (`frames`: game frames since the last call). */
export const hitch = (frames: number, ms: number): boolean => frames >= 1 && frames <= 2 && ms > 1000;
export const stuck = (seen: Seen, key: string, bhv: string, x: number, z: number, now: number, ms = STUCK_MS): boolean => {
  const s = seen.get(key);
  if (!s || s.bhv !== bhv || Math.hypot(x - s.x, z - s.z) > 0.3) { seen.set(key, { bhv, x, z, since: now, told: false }); return false; }
  if (s.told || now - s.since < ms) return false;
  s.told = true;
  return true;
};
