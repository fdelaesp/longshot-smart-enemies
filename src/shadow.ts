// Shadow Link: the game's own Dark Link (the Water Temple's miniboss), spawned at three moments of the story, once
// each per save (kept when he is beaten; if Link dies or leaves, he comes back next time). Spawned 5 m from Link,
// seen in game with no crash in Hyrule Field (2026-12-11). He mirrors Link: he waits while Link stands still.
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import storage from "longshot/storage";
import rules from "longshot/rules";
import { say } from "./say.ts";
import log from "longshot/log";
import type { Rule } from "longshot";

const TYPE = "Enemy_MiddleBoss_DarkLink";
const KEY = "shadow.v1";

const done = (n: string): boolean => {
  try { return game.flags.evaluate(n) === true; } catch { return false; }
};
const STONES = ["Get_StoneOfForest_IsCompleted_Exp", "Get_StoneOfFire_IsCompleted_Exp", "Get_StoneOfWater_IsCompleted_Exp"];
const SAGES = ["SageOfForest", "SageOfFire", "SageOfWater", "SageOfShadow", "SageOfSpirit"].map((s) => `${s}_IsCompleted_Exp`);

/** The three meetings: where, when, how hard (his hits on Link), and what he says. Pure data. */
export const MEETINGS = [
  { id: "stones", map: "Market_Child", when: () => STONES.every(done) && !done("DoorOfTime_IsCompleted_Exp"), hits: 1.25,
    say: "shadow.stones", beaten: "shadow.stones_beaten" },
  { id: "adult", map: "Market_Adult", when: () => true, hits: 1.5,
    say: "shadow.adult", beaten: "shadow.adult_beaten" },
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
  const m = MEETINGS.find((x) => x.map === st.map && !seen[x.id] && (x.id !== "adult" || st.age === "adult") &&
    (x.id !== "stones" || st.age === "child") && (test || x.when()));
  if (!m) return;
  const p = player.state();
  if (!p?.position) return;
  readyAt = frame + 1e9;   // one try a visit
  const me = actors.list({ type: "Player", limit: 1 })[0];
  const yaw = me?.rotation?.yaw ?? 0;
  const pos = { x: p.position.x + Math.sin(yaw) * 5, y: p.position.y + 0.5, z: p.position.z + Math.cos(yaw) * 5 };
  rule = rules.damageTaken.add({ scale: m.hits, max: 16, where: { source: { owner: TYPE } } });
  meeting = m;
  actors.spawn({ type: TYPE, position: pos }).then((k) => {
    if (!k) { log.warn(`smartenemies: shadow link (${m.id}) could not be made`); clear(); return; }
    key = k;
    say(m.say, { speaker: "speaker.shadow", seconds: 8 });
    log.info(`smartenemies: shadow link appears (${m.id}) in ${st.map}, his hits x${m.hits}`);
  }, (e) => { log.warn(`smartenemies: shadow link spawn: ${e instanceof Error ? e.message : String(e)}`); clear(); });
};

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
