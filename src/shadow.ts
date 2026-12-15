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
import { checkPlaced, placeNear, type V3 } from "./place.ts";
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
  // 0.7.20, the user's rule: no Shadow Link while Link is a child (the "stones" meeting in Market_Child is gone: the
  // rebel captain, Nemesis' Varek, is the child's last fight). The first: as Link first walks out of the Temple of Time
  // an adult (it is in Market_Adult: no map of its own), once a save, again each entry until beaten.
  // 0.7.22: off: Nemesis 0.11.17 owns the first adult Shadow Link (in the Temple of Time, Link locked in until he falls)
  { id: "adult", map: "Market_Adult", when: () => false, hits: 1.5,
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

let checks = 0, tries = 0, again = false, firstCheck = false;
const TRIES = 3;   // 0.7.20: spawns a visit (one the game took right away is made again, up to this)

/** 0.7.20: every spawn goes through place.ts (on the ground, room over it, in Link's view, else beside him); the
 *  first check (1 s on) also moves one Link cannot see, the later ones (every 2 s) only one in the ground or lost. */
const recheck = async (look: boolean): Promise<void> => {
  if (!key) return;
  const r = await checkPlaced(key, look);
  if (r.startsWith("moved")) log.info(`smartenemies: shadow link put back by Link (${look ? "1 s after coming" : "later"}): ${r}`);
};

const spawnHim = (m: (typeof MEETINGS)[number], map: string, p: V3): void => {
  const me = actors.list({ type: "Player", limit: 1 })[0];
  const yaw = ((me?.rotation?.yaw ?? 0) * Math.PI) / 180;   // degrees (0.7.19 took it as radians)
  // ponytail: off by default (run-030842 had him stuck still in InterruptDrown for 2/3 of the samples)
  const smart = settings.get("smart") !== false && settings.get("smart_shadow") === true;
  tries++;
  placeNear(p, 5, yaw).then((pl) => {
    log.info(`smartenemies: shadow link spot (${pl.how}): ${pl.at.x.toFixed(1)}, ${pl.at.y.toFixed(1)}, ${pl.at.z.toFixed(1)}; ground ${pl.ground?.toFixed(1) ?? "-"}; Link at ${p.y.toFixed(1)}`);
    const make = (type: string) => actors.spawn({ type, position: pl.at });
    // the smart copy (content.ts) first; the game's own if the copy is missing (fail open)
    return smart ? make(SMART).then((k) => k ?? make(TYPE), () => make(TYPE)) : make(TYPE);
  }).then((k) => {
    if (!k) { log.warn(`smartenemies: shadow link (${m.id}) could not be made (try ${tries} of ${TRIES})`); jGlitch("spawn-failed", { who: "shadow", meeting: m.id }); again = tries < TRIES; if (!again) clear(); return; }
    key = k; firstCheck = true;
    if (tries === 1) say(m.say, { speaker: "speaker.shadow", seconds: 8 });
    log.info(`smartenemies: shadow link appears (${m.id}) in ${map}, his hits x${m.hits}`);
  }, (e) => { log.warn(`smartenemies: shadow link spawn: ${e instanceof Error ? e.message : String(e)}`); again = tries < TRIES; if (!again) clear(); });
};

/** Called once a second from main's update with the current map; spawns him when a meeting is due. */
export const shadowTick = (frame: number, test = false): void => {   // test (debug): story checks skipped
  const st = game.state();
  if (st.mode !== "play" || !st.map) return;
  if (st.map !== mapNow) { mapNow = st.map; readyAt = frame + 300; again = false; tries = 0; if (key || meeting) clear(); return; }   // 5 s after arriving
  if (key) {
    if (firstCheck) { firstCheck = false; recheck(true).catch(() => { /* fail open */ }); }
    else if (++checks % 2 === 0) recheck(false).catch(() => { /* fail open */ });
    return;
  }
  if (again && meeting) { again = false; const p = player.state()?.position; if (p) spawnHim(meeting, st.map, p); return; }   // 0.7.20: made again
  if (frame < readyAt) return;
  if (st.map.startsWith("LonLonRanch") && !seen.field && (test || MEETINGS.find((x) => x.id === "field")!.when()))   // Lon Lon: where the field meeting is hinted
    navi("shadow-field", st.map, "navi.shadow_field");
  const m = MEETINGS.find((x) => x.map === st.map && !seen[x.id] && (x.id !== "adult" || st.age === "adult") &&
    st.age === "adult" && (test || x.when()));
  if (!m || coopOn(() => settings.get("coop"))) return;   // co-op: no meeting (a spawn the other player would not see)
  const p = player.state();
  if (!p?.position) return;
  readyAt = frame + 1e9;   // one meeting a visit (its spawn tried up to TRIES times)
  // The smart copy's hits carry the game's type as their owner (runs 025405/030132: "Link hit by
  // Enemy_MiddleBoss_DarkLink", capped at 12), so one rule covers the copy and the game's own.
  rule = rules.damageTaken.add({ scale: m.hits, max: NORMAL_MAX, where: { source: { owner: TYPE } } });
  meeting = m;
  spawnHim(m, st.map, p.position);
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
  actors.removed.on((e) => {   // a map load takes him: he comes back next visit; 0.7.20: the game taking him in play: made again (TRIES)
    if (!key || e.key !== key) return;
    if (!game.state().loading && tries < TRIES && meeting) { key = null; again = true; log.info(`smartenemies: shadow link removed by the game: made again (try ${tries + 1} of ${TRIES})`); return; }
    clear();
  });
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
