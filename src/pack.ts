// 0.10.0 pack tactics for the ordinary ground fighters (the user: "ordinary enemies within 10 m focus Link",
// flanking, group turns). The API has no aggro or target to set (actors.answer knows only isDead/isThrown/isPutAway),
// so, as Nemesis does for its gang: every 2 frames a velocity. One or two with a turn close in (their own swing does
// the rest); the others hold a ring round Link, spread evenly so some stand behind him, facing him.
// Fail open: off with the "pack" setting; any error stops it for the session.
import actors from "longshot/actors";
import log from "longshot/log";

type P = { x: number; z: number };
type V = { x: number; y: number; z: number };

export const RANGE = 10, TURN_F = 240, CLOSE = 2.5, RING = 4.5, SPEED = 4, HURT_F = 45;
/** Ground fighters that walk and swing; flyers, burrowers, slow undead and turrets keep their own AI. Pure: tested. */
const PACK = /^Enemy_(Lizalfos|Dinolfos|Moblin|Moblin_Club|Stalfos|Stalfos_Weak|Stalfos_ForChild|Wolfos|Wolfos_White|Stalchild|BabyDodongo|TorchSlug)$/;
export const packKind = (type: string | undefined, file: string | undefined): boolean =>
  !!type && PACK.test(type) && !(/^Enemy_M[0-9a-f]{6,}_/.test(file ?? "") && !(file ?? "").startsWith("Enemy_M0ff06b13_"));   // Nemesis steers its own

/** How many swing at once: one in a small group, two from four. Pure: tested. */
export const turnsFor = (n: number): number => (n >= 4 ? 2 : 1);

/** Turns: key -> frame its turn began. Those engaged keep it TURN_F frames; then the one waiting longest, then the
 *  closest, takes it. Pure: tested. */
export const engaged = (turns: Readonly<Record<string, number>>, key: string, frame: number): boolean => key in turns && frame - turns[key] < TURN_F;
export const giveTurns = (fs: readonly { key: string; dist: number }[], held: Readonly<Record<string, number>>, frame: number): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const f of fs) if (f.key in held) out[f.key] = held[f.key];   // the gone are forgotten
  let count = fs.filter((f) => engaged(out, f.key, frame)).length;
  const n = turnsFor(fs.length);
  const queue = fs.filter((f) => !engaged(out, f.key, frame)).sort((a, b) => (out[a.key] ?? -Infinity) - (out[b.key] ?? -Infinity) || a.dist - b.dist);
  for (const f of queue) if (count < n) { out[f.key] = frame; count++; }
  return out;
};

/** Ring places: every member, by its angle round Link, gets an angle 360/n apart from the first one's; a waiting
 *  member's velocity takes it to its place on the RING (none when within 1 m of it). Pure: tested. */
export const flank = (fs: readonly { key: string; p: P }[], link: P): Record<string, V | null> => {
  const ang = (p: P) => Math.atan2(p.z - link.z, p.x - link.x);
  const by = [...fs].sort((a, b) => ang(a.p) - ang(b.p));
  const out: Record<string, V | null> = {};
  if (!by.length) return out;
  const a0 = ang(by[0].p), step = (2 * Math.PI) / by.length;
  by.forEach((f, i) => {
    const a = a0 + i * step, tx = link.x + Math.cos(a) * RING, tz = link.z + Math.sin(a) * RING;
    const dx = tx - f.p.x, dz = tz - f.p.z, d = Math.hypot(dx, dz);
    out[f.key] = d > 1 ? { x: (dx / d) * SPEED, y: 0, z: (dz / d) * SPEED } : null;
  });
  return out;
};
/** One with a turn (or alone): pulled in until CLOSE. Pure: tested. */
export const closeIn = (m: P, l: P, speed = 5): V | null => {
  const dx = l.x - m.x, dz = l.z - m.z, d = Math.hypot(dx, dz);
  return d > CLOSE ? { x: (dx / d) * speed, y: 0, z: (dz / d) * speed } : null;
};
export const yawTo = (m: P, l: P): number => (Math.atan2(l.x - m.x, l.z - m.z) * 180) / Math.PI;

let turns: Record<string, number> = {}, broken = false;
const hurtAt: Record<string, number> = {};
/** A member hit by Link: its hurt and knockback are its own for HURT_F frames. */
export const packHurt = (key: string, frame: number): void => { hurtAt[key] = frame; };

/** Every 2 frames in play. */
export const packFrame = (frame: number, link: (P & { y: number }) | undefined): void => {
  if (broken || !link || frame % 2) return;   // turns every 2 frames; nudges every 10
  try {
    const gang = actors.list({ typePrefix: "Enemy_", near: { position: link, within: RANGE }, limit: 12 }).flatMap((a) =>
      a.position && packKind(a.type, String(a.file ?? "")) && (a.life ?? 1) > 0 ? [{ a, key: String(a.key), p: a.position as P, dist: Math.hypot(a.position.x - link.x, a.position.z - link.z) }] : []);
    if (!gang.length) { turns = {}; return; }
    turns = giveTurns(gang, turns, frame);
    const ring = flank(gang.filter((g) => !engaged(turns, g.key, frame)), link);
    for (const g of gang) {
      if (frame - (hurtAt[g.key] ?? -9999) < HURT_F) continue;
      // 0.10.0 in game (run-085228): a velocity every 2 frames and a forced facing froze Lizalfos in Wait (11 "stuck",
      // no swing at Link). Now the one with a turn is left to its own AI; the others are nudged only every 10 frames.
      if (engaged(turns, g.key, frame) || frame % 10) continue;
      const v = ring[g.key];
      if (v) actors.setVelocity(g.a.actor, v);
    }
    if (frame % 600 === 0) log.info(`smartenemies: pack: ${gang.length} near Link, ${gang.filter((g) => engaged(turns, g.key, frame)).length} on a turn (${gang.map((g) => `${g.a.type.replace("Enemy_", "")} ${g.dist.toFixed(1)} m`).join(", ")})`);
  } catch (e) {
    broken = true;
    log.warn(`smartenemies: pack off for the session: ${e instanceof Error ? e.message : String(e)}`);
  }
};
