// Item gates (hard): a boss takes no damage until Link has the item, and the player is told BEFORE the fight
// (hub towns, the dungeon's door) and in a quest log on the HUD. Dying or leaving and coming back with the item
// always works: the rule is lifted the moment the item is there. Fails open: an item or flag the game cannot read
// (null, an error) puts no gate up, so a save can never be locked by a read the mod could not make.
import game from "longshot/game";
import items from "longshot/items";
import storage from "longshot/storage";
import rules from "longshot/rules";
import ui from "longshot/ui";
import { t } from "longshot/i18n";
import { GOLD, line, navi, PANEL, say } from "./say.ts";
import actors from "longshot/actors";
import player from "longshot/player";
import log from "longshot/log";
import { type Rule, has } from "longshot";

const heldOk = (item: string): boolean | null => {
  try { const n = items.held(item); return n == null ? null : n > 0; } catch { return null; }
};
const sword = (): boolean | null => {
  try {
    const t = game.flags.text("PlayerStatus.EquipWeapon");
    if (t == null) return null;
    return /Biggoron|Giant/.test(t) && !/Broken/.test(t);
  } catch { return null; }
};

/** Each gate: the boss it closes, the test that opens it, where it is told before the fight, and its hint. */
export const GATES = [
  { id: "bongo", target: "Enemy_DungeonBoss_BongoBongo", ok: () => heldOk("Item_Arrow_Ice"), item: "item.bongo" },
  { id: "nabooru", target: "Enemy_MiddleBoss_IronKnuckle_Nabooru", ok: sword, item: "item.nabooru" },
] as const;

/** Each warning: the towns where someone there tells it first (when Link walks up to them), the NPCs that may
 *  (the first prefix that has someone on the map), and the dungeon where Navi reminds you of it on the way in. */
export const WARNINGS = [
  { id: "bongo", hint: "hint.bongo", towns: ["KakarikoVillage_Adult", "Graveyard_Adult"], npcs: ["Npc_Kakariko", "Npc_"], dungeon: "ShadowTemple" },
  { id: "nabooru", hint: "hint.nabooru", towns: ["GerudoFortress", "GerudoValley", "DesertColossus"], npcs: ["Npc_Gerudo", "Npc_"], dungeon: "SpiritTemple" },
  { id: "ice", hint: "hint.ice", towns: ["ZoraFountain", "ZoraDomain", "ZorasFountain"], npcs: ["Npc_Zora", "Npc_"], dungeon: "IceCavern" },
  { id: "well", hint: "hint.well", towns: ["KakarikoVillage"], npcs: ["Npc_Kakariko", "Npc_"], dungeon: "BottomOfTheWell" },
] as const;

/** A speaker for an NPC's actor name (the game's names are ids, not names). Pure: tested. */
export const npcSpeaker = (name: string): string =>
  /Gerudo/.test(name) ? "speaker.gerudo" : /Zora/.test(name) ? "speaker.zora" : /Goron/.test(name) ? "speaker.goron"
    : /Kakariko|Hylia|Carpenter|Dampe|Graveyard/.test(name) ? "speaker.villager" : "speaker.traveler";

/** Which of the NPCs present tells it: one per save and warning (the save's seed), so it is the same person on
 *  each visit while that person is there. Pure: tested. */
export const pickNpc = (names: readonly string[], seed: number, id: string): string | null => {
  if (!names.length) return null;
  let h = seed >>> 0;
  for (const c of id) h = (Math.imul(h ^ c.charCodeAt(0), 16777619)) >>> 0;
  return [...names].sort()[h % names.length];
};

const KEY = "gates.v1";
let told: Record<string, boolean> = {};
let seed = 0;
let probed = "";
const heardHere = new Set<string>();   // test runs: each warning once a session (the harness save has heard them)
let rule: Record<string, Rule | null> = {};
let bounced: Record<string, boolean> = {};

const load = (): void => {
  const v = storage.save.get(KEY);
  told = v && typeof v === "object" ? { ...(v as Record<string, boolean>) } : {};
  const sd = storage.save.get("gates.seed");
  seed = typeof sd === "number" ? sd : Math.floor(Math.random() * 2 ** 31);
  if (typeof sd !== "number" && storage.save.slot() !== null) storage.save.set("gates.seed", seed);
};

// The quest log lives in the pause menu (a button on its System page opens a window), not on the HUD. A build
// without that button: the same list on the HUD while the game is paused only.
let lastState: Record<string, boolean | null> = {};
let win: { update(e: ReturnType<typeof ui.h>): void; unmount(): void; readonly isMounted: boolean } | null = null;
let pausePanel: { update(e: ReturnType<typeof ui.h>): void; unmount(): void } | null = null;
let byButton = false;

const logLines = (): string[] => {
  const l = WARNINGS.filter((w) => told[w.id]).map((w) => {
    const g = GATES.find((x) => x.id === w.id);
    return g ? `${lastState[g.id] ? "✔" : "○"} ${t(`quest.entries.${w.id}`)}` : `• ${t(`quest.entries.${w.id}`)}`;
  });
  return l.length ? l : [t("quest.none")];
};
const logBody = (): ReturnType<typeof ui.h> => ui.h(ui.Box, { style: { flexDirection: "column", padding: 20, gap: 14, background: PANEL, borderRadius: 14 } },
  ...logLines().map((l) => line(l, 26)));

const openLog = (): void => {
  const el = ui.h(ui.Window, { title: t("quest.title"), width: 900, height: 420 }, logBody());
  if (win?.isMounted) win.update(el);
  else win = ui.mount(el, { surface: "window", open: true, focus: true });
  log.info("smartenemies: quest log opened");
};

const pausedPanel = (paused: boolean): void => {
  if (byButton) return;
  if (!paused) { pausePanel?.unmount(); pausePanel = null; return; }
  const el = ui.h(ui.Box, { style: { flexDirection: "column", padding: 16, background: PANEL, borderRadius: 14, gap: 10 } },
    line(t("quest.title"), 26, GOLD), ...logLines().map((l) => line(l, 22)));
  if (pausePanel) pausePanel.update(el);
  else pausePanel = ui.mount(el, { surface: "hud", region: "right", id: "quests", title: "Quest log (paused)" });
};

const remember = (id: string): void => {
  told[id] = true;
  if (storage.save.slot() !== null) storage.save.set(KEY, told);
  if (win?.isMounted) win.update(ui.h(ui.Window, { title: t("quest.title"), width: 900, height: 420 }, logBody()));   // an open log shows it at once
};

/** Once a second: lift or put up each gate; the warnings: someone in town when Link walks up to them, Navi on
 *  the way into the dungeon (her reminder, or the first word if nobody told it). */
export const gatesTick = (map: string, entered: boolean, debug = false): void => {
  const state: Record<string, boolean | null> = {};
  for (const g of GATES) {
    const ok = g.ok();
    state[g.id] = ok;
    const shut = ok === false;   // null: unknown, no gate
    if (shut && !rule[g.id]) {
      rule[g.id] = rules.damageDealt.add({ scale: 0, where: { target: g.target } });
      log.info(`smartenemies: gate ${g.id} shut (${g.item} missing)`);
    } else if (!shut && rule[g.id]) {
      rule[g.id]!.remove(); rule[g.id] = null;
      log.info(`smartenemies: gate ${g.id} open`);
    }
  }
  const p = player.state()?.position;
  let npcs: string[] | null = null;
  for (const w of WARNINGS) {
    if (state[w.id] === true || state[w.id] === null && GATES.some((g) => g.id === w.id)) continue;   // has it: nothing to say
    if (map.startsWith(w.dungeon)) {
      if (entered && navi(`warn-${w.id}`, map, `navi.${w.id}.vague`)) { log.info(`smartenemies: navi reminds ${w.id} in ${map}`); }
      continue;
    }
    if ((told[w.id] && !(debug && !heardHere.has(w.id))) || !p || !w.towns.some((x) => map.startsWith(x))) continue;
    npcs ??= actors.list({ typePrefix: "Npc_", near: { position: p, within: 120 }, limit: 60 }).map((a) => a.type).filter((n) => !n.startsWith("Npc_Navi"));   // Navi rides with Link: never the one who tells
    if (debug && probed !== map) { probed = map; log.info(`smartenemies: npcs in ${map}: ${[...new Set(npcs)].join(" ")}`); }
    const pool = w.npcs.map((pre) => npcs!.filter((n) => n.startsWith(pre))).find((l) => l.length) ?? [];
    const who = pickNpc([...new Set(pool)], seed, w.id);
    if (!who) continue;
    const near = actors.list({ type: who, near: { position: p, within: 4 }, limit: 1 });
    if (!near.length) continue;
    say(w.hint, { speaker: npcSpeaker(who), seconds: 9 });
    remember(w.id); heardHere.add(w.id);
    log.info(`smartenemies: ${who} warns ${w.id} in ${map}`);
  }
  lastState = state;
  if (win?.isMounted) win.update(ui.h(ui.Window, { title: t("quest.title"), width: 900, height: 420 }, logBody()));
};

/** Each frame from main (cheap): the paused-only fallback panel. */
export const gatesFrame = (paused: boolean): void => {
  if (!byButton && (paused !== !!pausePanel)) pausedPanel(paused);
};

/** A hit on a shut boss: one reminder, so a player who skipped the hints knows why and how to get out. */
export const gateBounce = (target: string): void => {
  const g = GATES.find((x) => x.target === target && rule[x.id]);
  if (!g || bounced[g.id]) return;
  bounced[g.id] = true;
  navi(`bounce-${g.id}`, "boss", `navi.${g.id}.clear`);
  remember(g.id);   // a failed try: the log now says plainly what it needs
};

export const startGates = (): void => {
  storage.save.loaded.on(() => { load(); bounced = {}; });
  load();
  try {
    if (has("game.pauseMenu.addButton")) {
      const b = game.pauseMenu.addButton({ label: t("quest.button") });
      b.pressed.on(() => { try { openLog(); } catch (e) { log.warn(`smartenemies: quest log: ${e instanceof Error ? e.message : String(e)}`); } });
      byButton = true;
    }
  } catch (e) {   // the page's 2 buttons taken by other mods: the paused panel instead
    log.warn(`smartenemies: pause menu button not added: ${e instanceof Error ? e.message : String(e)}`);
  }
  log.info(`smartenemies: quest log in ${byButton ? "the pause menu" : "a panel while paused"}`);
};
