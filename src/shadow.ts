// Shadow Link: the game's own Dark Link (the Water Temple's miniboss), spawned at three moments of the story, once
// each per save (kept when he is beaten; if Link dies or leaves, he comes back next time). Spawned 5 m from Link,
// seen in game with no crash in Hyrule Field (2026-12-11). He mirrors Link: he waits while Link stands still.
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import storage from "longshot/storage";
import rules from "longshot/rules";
import settings from "longshot/settings";
import { navi, say } from "./say.ts";
import log from "longshot/log";
import world from "longshot/world";
import type { Rule } from "longshot";
import { NORMAL_MAX, coopOn } from "./caps.ts";
import { jGlitch } from "./journal.ts";

const TYPE = "Enemy_MiddleBoss_DarkLink";
const SMART = "fdelaesp/smartenemies:DarkSmart";   // content.ts makes it
const KEY = "shadow.v1";

const done = (n: string): boolean => {
  try { return game.flags.evaluate(n) === true; } catch { return false; }
};
const STONES = ["Get_StoneOfForest_IsCompleted_Exp", "Get_StoneOfFire_IsCompleted_Exp", "Get_StoneOfWater_IsCompleted_Exp"];
const SAGES = ["SageOfForest", "SageOfFire", "SageOfWater", "SageOfShadow", "SageOfSpirit"].map((s) => `${s}_IsCompleted_Exp`);

/** The field meeting (in place of a "Shadow Epona": no horse can be beaten, see README): Epona won, the Water Temple
 *  done, one sage left. Pure: tested. */
export const fieldDue = (epona: boolean, sages: readonly boolean[]): boolean =>
  epona && sages[2] === true && sages.filter(Boolean).length === sages.length - 1;

/** The meetings: where, when, how hard (his hits on Link), and what he says. Pure data. */
export const MEETINGS = [
  { id: "stones", map: "Market_Child", when: () => STONES.every(done) && !done("DoorOfTime_IsCompleted_Exp"), hits: 1.25,
    say: "shadow.stones", beaten: "shadow.stones_beaten" },
  { id: "adult", map: "Market_Adult", when: () => true, hits: 1.5,
    say: "shadow.adult", beaten: "shadow.adult_beaten" },
  { id: "field", map: "HyruleField_Adult", when: () => fieldDue(done("Get_Epona_IsCompleted_Exp"), SAGES.map(done)), hits: 1.75,
    say: "shadow.field", beaten: "shadow.field_beaten" },
  { id: "castle", map: "GanonCastle", when: () => SAGES.every(done), hits: 2,
    say: "shadow.castle", beaten: "shadow.castle_beaten" },
] as const;

type Seen = Record<string, boolean>;
let seen: Seen = {};
let key: string | null = null, rule: Rule | null = null, meeting: (typeof MEETINGS)[number] | null = null;
let readyAt = -1, mapNow = "";

const load = (): void => {
  const v = storage.save.get(KEY);
  seen = v && typeof v === "object" ? { ...(v as Seen) } : {};
};

const clear = (): void => {
  rule?.remove(); rule = null;
  key = null; meeting = null;
};

type V3 = { x: number; y: number; z: number };
/** 0.7.20: six spots r m round Link, ahead of him first (yaw in degrees). Pure: tested. */
export const spots = (x: number, z: number, yawDeg: number, r = 5): { x: number; z: number }[] =>
  [0, 60, -60, 120, -120, 180].map((t) => { const a = ((yawDeg + t) * Math.PI) / 180; return { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }; });
/** 0.7.20: he needs putting back: ground over 1 m above his feet (inside it), or over 25 m from Link (out of the
 *  fight: in a wall's far side, fallen off). Pure: tested. */
export const misplaced = (y: number, groundAbove: number | null, dist: number): boolean =>
  (groundAbove !== null && groundAbove - y > 1) || dist > 25;

/** The first spot with ground under it and nothing between it and Link's eyes; none: 1.5 m beside Link. */
const place = async (p: V3, yaw: number): Promise<V3> => {
  for (const s of spots(p.x, p.z, yaw)) {
    try {
      const g = await world.ray({ x: s.x, y: p.y + 4, z: s.z }, { x: s.x, y: p.y - 8, z: s.z });
      if (!g?.hit || g.kind !== "ground") continue;   // not water, not a rock or a stall
      const seen = await world.ray({ x: p.x, y: p.y + 1.2, z: p.z }, { x: s.x, y: g.position.y + 1, z: s.z });
      if (seen?.hit && seen.distance < 4.5) continue;   // a wall between them
      return { x: s.x, y: g.position.y + 0.3, z: s.z };
    } catch { /* next */ }
  }
  for (const s of spots(p.x, p.z, yaw, 2)) {   // none in view: 2 m off, ground under it, not looked through
    try {
      const g = await world.ray({ x: s.x, y: p.y + 3, z: s.z }, { x: s.x, y: p.y - 4, z: s.z });
      if (g?.hit && g.kind === "ground") return { x: s.x, y: g.position.y + 0.3, z: s.z };
    } catch { /* next */ }
  }
  return { x: p.x, y: p.y + 0.3, z: p.z };   // last: where Link stands (ground for sure); the game pushes them apart
};

let checks = 0;
/** 0.7.20: in the ground or lost far off: back near Link. The ray from 4 m over him (not higher: a stall's roof
 *  would read as ground over him). */
const recheck = async (): Promise<void> => {
  const a = key ? actors.list({ key, limit: 1 })[0] : undefined, p = player.state()?.position;
  if (!a?.position || !p) return;
  const g = await world.ray({ x: a.position.x, y: a.position.y + 4, z: a.position.z }, { x: a.position.x, y: a.position.y - 1, z: a.position.z });
  const above = g?.hit && g.kind === "ground" ? g.position.y : null;
  if (!misplaced(a.position.y, above, Math.hypot(a.position.x - p.x, a.position.z - p.z))) return;
  const me = actors.list({ type: "Player", limit: 1 })[0];
  const to = await place(p, me?.rotation?.yaw ?? 0);
  if (actors.setPosition(a.actor, to)) log.info(`smartenemies: shadow link put back by Link (was at y ${a.position.y.toFixed(1)}, ground ${above?.toFixed(1) ?? "-"})`);
};

/** Called once a second from main's update with the current map; spawns him when a meeting is due. */
export const shadowTick = (frame: number, test = false): void => {   // test (debug): story checks skipped
  const st = game.state();
  if (st.mode !== "play" || !st.map) return;
  if (st.map !== mapNow) { mapNow = st.map; readyAt = frame + 300; if (key) clear(); return; }   // 5 s after arriving
  if (key) { if (++checks % 2 === 0) recheck().catch(() => { /* fail open */ }); return; }   // 0.7.20: every 2 s
  if (frame < readyAt) return;
  if (st.map.startsWith("LonLonRanch") && !seen.field && (test || MEETINGS[2].when()))   // Lon Lon: where the field meeting is hinted
    navi("shadow-field", st.map, "navi.shadow_field");
  const m = MEETINGS.find((x) => x.map === st.map && !seen[x.id] && (x.id !== "adult" || st.age === "adult") &&
    (x.id !== "stones" || st.age === "child") && (test || x.when()));
  if (!m || coopOn(() => settings.get("coop"))) return;   // co-op: no meeting (a spawn the other player would not see)
  const p = player.state();
  if (!p?.position) return;
  readyAt = frame + 1e9;   // one try a visit
  const me = actors.list({ type: "Player", limit: 1 })[0];
  const yaw = me?.rotation?.yaw ?? 0;   // degrees (0.7.19 took it as radians)
  const at = p.position;
  // The smart copy's hits carry the game's type as their owner (runs 025405/030132: "Link hit by
  // Enemy_MiddleBoss_DarkLink", capped at 12), so one rule covers the copy and the game's own.
  rule = rules.damageTaken.add({ scale: m.hits, max: NORMAL_MAX, where: { source: { owner: TYPE } } });
  meeting = m;
  // ponytail: off by default (run-030842 had him stuck still in InterruptDrown for 2/3 of the samples)
  const smart = settings.get("smart") !== false && settings.get("smart_shadow") === true;
  // 0.7.20: on the ground, in Link's view (0.7.19: Link's height + 0.5 m, blind: inside a wall or the ground in Market_Child)
  place(at, yaw).then((pos) => {
  const make = (type: string) => actors.spawn({ type, position: pos });
  // the smart copy (content.ts) first; the game's own if the copy is missing (fail open)
  return (smart ? make(SMART).then((k) => k ?? make(TYPE), () => make(TYPE)) : make(TYPE)); }).then((k) => {
    if (!k) { log.warn(`smartenemies: shadow link (${m.id}) could not be made`); jGlitch("spawn-failed", { who: "shadow", meeting: m.id }); clear(); return; }
    key = k;
    say(m.say, { speaker: "speaker.shadow", seconds: 8 });
    log.info(`smartenemies: shadow link appears (${m.id}) in ${st.map}, his hits x${m.hits}`);
  }, (e) => { log.warn(`smartenemies: shadow link spawn: ${e instanceof Error ? e.message : String(e)}`); clear(); });
};

/** Dungeons done, 0..8: the 3 stones and 5 medallions (Light's comes with the Temple of Time), in any order. */
export const dungeonsDone = (): number => [...STONES, ...SAGES].filter(done).length;

export const shadowKey = (): string | null => key;
export const rhasgarKey = (): string | null => rhasgar;

/** Fail open (the mod switched off): his damage rule off. */
export const stopShadow = (): void => { try { clear(); } catch { rule = null; } };

export const startShadow = (): void => {
  storage.save.loaded.on(() => load());
  load();
  actors.died.on((e) => {
    if (!key || e.key !== key || !meeting) return;
    seen[meeting.id] = true;
    if (storage.save.slot() !== null) storage.save.set(KEY, seen);
    say(meeting.beaten, { speaker: "speaker.shadow", seconds: 7 });
    log.info(`smartenemies: shadow link beaten (${meeting.id})`);
    clear();
  });
  actors.removed.on((e) => { if (key && e.key === key) clear(); });   // a map load takes him: he comes back next visit
};

// Rhasgar (the separate Nemesis mod's Lizalfos): when he shows up near Link, he speaks in the game's text box, and
// once more when he falls. Only his type is read (its game name ends in _Rhasgar); nothing of that mod is touched.
const RHASGAR = /Rhasgar/;   // its game name (Enemy_M..._Rhasgar) or its mod name (fdelaesp/nemesis:Rhasgar)
let rhasgar: string | null = null, rhasgarMet = 0;
/** Which of his lines: the first meeting, then the others in turn. Pure: tested. */
export const rhasgarLine = (met: number): string => `rhasgar.meet_${met === 0 ? 1 : 2 + ((met - 1) % 2)}`;

export const rhasgarTick = (): void => {
  const p = player.state()?.position;
  if (!p || rhasgar) return;
  const him = actors.list({ near: { position: p, within: 30 }, limit: 80 }).find((a) => RHASGAR.test(`${a.type} ${a.file}`));
  if (!him) return;
  rhasgar = him.key;
  log.info(`smartenemies: Rhasgar seen: ${him.type} / ${him.file}`);
  say(rhasgarLine(rhasgarMet++), { speaker: "speaker.rhasgar", seconds: 7 });
  log.info(`smartenemies: Rhasgar speaks (${him.type})`);
};

export const startRhasgar = (): void => {
  actors.died.on((e) => {
    if (!rhasgar || e.key !== rhasgar) return;
    rhasgar = null;
    say("rhasgar.beaten", { speaker: "speaker.rhasgar", seconds: 6 });
  });
  actors.removed.on((e) => { if (rhasgar && e.key === rhasgar) rhasgar = null; });   // he left (or the map did)
};
