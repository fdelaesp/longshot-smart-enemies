// Shadow Link: the game's own Dark Link (the Water Temple's miniboss), spawned at three moments of the story, once
// each per save (kept when he is beaten; if Link dies or leaves, he comes back next time). Spawned 5 m from Link,
// seen in game with no crash in Hyrule Field (2026-12-11). He mirrors Link: he waits while Link stands still.
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import storage from "longshot/storage";
import rules from "longshot/rules";
import { navi, say } from "./say.ts";
import log from "longshot/log";
import type { Rule } from "longshot";
import { cap } from "./caps.ts";

const TYPE = "Enemy_MiddleBoss_DarkLink";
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

/** Called once a second from main's update with the current map; spawns him when a meeting is due. */
export const shadowTick = (frame: number, test = false): void => {   // test (debug): story checks skipped
  const st = game.state();
  if (st.mode !== "play" || !st.map) return;
  if (st.map !== mapNow) { mapNow = st.map; readyAt = frame + 300; if (key) clear(); return; }   // 5 s after arriving
  if (key || frame < readyAt) return;
  if (st.map.startsWith("LonLonRanch") && !seen.field && (test || MEETINGS[2].when()))   // Lon Lon: where the field meeting is hinted
    navi("shadow-field", st.map, "navi.shadow_field");
  const m = MEETINGS.find((x) => x.map === st.map && !seen[x.id] && (x.id !== "adult" || st.age === "adult") &&
    (x.id !== "stones" || st.age === "child") && (test || x.when()));
  if (!m) return;
  const p = player.state();
  if (!p?.position) return;
  readyAt = frame + 1e9;   // one try a visit
  const me = actors.list({ type: "Player", limit: 1 })[0];
  const yaw = me?.rotation?.yaw ?? 0;
  const pos = { x: p.position.x + Math.sin(yaw) * 5, y: p.position.y + 0.5, z: p.position.z + Math.cos(yaw) * 5 };
  rule = rules.damageTaken.add({ scale: m.hits, max: cap("mini"), where: { source: { owner: TYPE } } });
  meeting = m;
  actors.spawn({ type: TYPE, position: pos }).then((k) => {
    if (!k) { log.warn(`smartenemies: shadow link (${m.id}) could not be made`); clear(); return; }
    key = k;
    say(m.say, { speaker: "speaker.shadow", seconds: 8 });
    log.info(`smartenemies: shadow link appears (${m.id}) in ${st.map}, his hits x${m.hits}`);
  }, (e) => { log.warn(`smartenemies: shadow link spawn: ${e instanceof Error ? e.message : String(e)}`); clear(); });
};

/** New heart caps: his damage rule again, while he is out (removed first: never stacked). */
export const recapShadow = (): void => {
  if (!rule || !meeting) return;
  rule.remove();
  rule = rules.damageTaken.add({ scale: meeting.hits, max: cap("mini"), where: { source: { owner: TYPE } } });
};

/** The adventure so far, 0..1: the 3 stones and 5 medallions done (Light's comes with the Temple of Time). */
export const progress = (): number => [...STONES, ...SAGES].filter(done).length / (STONES.length + SAGES.length);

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
