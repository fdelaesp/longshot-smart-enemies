// Where a spawned actor goes, and whether it stayed there. One copy in Smart Enemies and one in Nemesis (two mods,
// two packages): keep them the same. Every actors.spawn of either mod takes its position from placeNear.
// Before (12-14): spawns at Link's height + 0.5 m at a fixed offset, no ray: inside a hill (Rhasgar) or a wall
// (Shadow Link in Market_Child, logged as come, never seen).
import world from "longshot/world";
import actors from "longshot/actors";
import player from "longshot/player";

export type V3 = { x: number; y: number; z: number };
export type Placed = { at: V3; ground: number | null; how: "spot" | "near" | "link" };

/** Six spots r m round c, from angle a0 (radians) on. Pure: tested. */
export const ring = (c: { x: number; z: number }, r: number, a0 = 0): { x: number; z: number }[] =>
  [0, 1, 2, 3, 4, 5].map((i) => { const a = a0 + (i * Math.PI) / 3; return { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r }; });

/** A ray hit that hides one thing from another: the world (ground, an object), not a character, Link or water
 *  (in game, 12-14: the sight ray hit Shadow Link's own body and he was moved as "not seen"). Pure: tested. */
export const blocks = (h: { hit: boolean; kind?: string | null } | null): boolean => !!h?.hit && h.kind !== "character" && h.kind !== "player" && h.kind !== "water";
/** A spot is good: ground under it, 1.8 m of room over that ground (not inside a wall, a roof, a rock), and, when
 *  asked, nothing between Link's eyes and it. Pure: tested. */
export const fits = (ground: { hit: boolean; kind?: string | null } | null, room: { hit: boolean; kind?: string | null } | null, sight: { hit: boolean; distance: number; kind?: string | null } | null, far: number): boolean =>
  !!ground?.hit && ground.kind === "ground" && !blocks(room) && !(blocks(sight) && sight!.distance < far - 0.5);

/** Under the ground (1 m+ of it over the feet), fallen out of the world (20 m under Link) or out of the fight
 *  (25 m off, or not seen from Link's eyes). Pure: tested. */
export const misplaced = (y: number, groundOver: number | null, linkY: number, dist: number, seen: boolean, far = 25): boolean =>
  (groundOver !== null && groundOver - y > 1) || y < linkY - 20 || dist > far || !seen;

const ray = async (a: V3, b: V3) => { try { return await world.ray(a, b); } catch { return null; } };

/** The spot to spawn at: the ring at r (in view when `sight`), then at r/2 (no view asked), then where Link stands
 *  (ground for sure; the game pushes the two apart). */
export const placeNear = async (c: V3, r: number, a0 = 0, sight = true): Promise<Placed> => {
  const eye = { x: c.x, y: c.y + 1.2, z: c.z };
  for (const [rr, look] of [[r, sight], [r / 2, false]] as const) {
    for (const s of ring(c, rr, a0)) {
      const g = await ray({ x: s.x, y: c.y + 4, z: s.z }, { x: s.x, y: c.y - 8, z: s.z });
      if (!g?.hit || g.kind !== "ground") continue;
      const room = await ray({ x: s.x, y: g.position.y + 0.2, z: s.z }, { x: s.x, y: g.position.y + 1.8, z: s.z });
      const seen = look ? await ray(eye, { x: s.x, y: g.position.y + 1, z: s.z }) : null;
      if (fits(g, room, seen, rr)) return { at: { x: s.x, y: g.position.y + 0.3, z: s.z }, ground: g.position.y, how: rr === r ? "spot" : "near" };
    }
  }
  return { at: { x: c.x, y: c.y + 0.3, z: c.z }, ground: null, how: "link" };
};

/** About 1 s after a spawn (`look`: not seen from Link counts too) and every few s after (`look` false: one behind a
 *  tree is not moved): "gone" (the game took it), "ok", or "moved" (put back by Link). */
export const checkPlaced = async (key: string, look = true): Promise<string> => {   // "gone", "ok", or "moved: why"
  const a = actors.list({ key, limit: 1 })[0], c = player.state()?.position;
  if (!a) return "gone";
  if (!a.position || !c) return "ok";
  const p = a.position;
  const over = await ray({ x: p.x, y: p.y + 4, z: p.z }, { x: p.x, y: p.y - 1, z: p.z });   // 4 m: not a roof over him
  const sight = look ? await ray({ x: c.x, y: c.y + 1.2, z: c.z }, { x: p.x, y: p.y + 1, z: p.z }) : null;
  const dist = Math.hypot(p.x - c.x, p.z - c.z);
  const seen = !(blocks(sight) && sight!.distance < Math.hypot(dist, p.y + 1 - c.y - 1.2) - 0.5);
  // 0.11.20: ground under his feet (from 1 m up) wins: under a roof or an awning the 4 m ray hit it (Market_Adult: Rhasgar
  // at 106.5 "under ground at 110.3" three times); in the ground there is none of his own and the 4 m one decides
  const feet = await ray({ x: p.x, y: p.y + 1, z: p.z }, { x: p.x, y: p.y - 1, z: p.z });
  const g = feet?.hit && feet.kind === "ground" ? feet.position.y : over?.hit && over.kind === "ground" ? over.position.y : null;
  if (!misplaced(p.y, g, c.y, dist, seen, look ? 25 : 40)) return "ok";   // later checks: 40 m (in game, a team chasing a walking Link 27 m back was moved every 2 s)
  const why = `at y ${p.y.toFixed(1)} (ground over ${g?.toFixed(1) ?? "-"}, Link ${c.y.toFixed(1)}), ${dist.toFixed(1)} m off${seen ? "" : ", not seen"}`;
  const to = await placeNear(c, 4, Math.random() * 6.28);
  try { return actors.setPosition(a.actor, to.at) ? `moved: ${why}` : "ok"; } catch { return "ok"; }
};
