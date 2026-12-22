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
import { GOLD, line, navi, PANEL, say, setTex, tex } from "./say.ts";
import actors from "longshot/actors";
import player from "longshot/player";
import log from "longshot/log";
import files from "longshot/files";
import input from "longshot/input";
import world from "longshot/world";
import mods from "longshot/mods";
import { jEvent } from "./journal.ts";
import { type Rule, has } from "longshot";

const heldOk = (item: string): boolean | null => {
  try { const n = items.held(item); return n == null ? null : n > 0; } catch { return null; }
};
/** Any of these held (any tier, any bottle content): null if ANY read is null, so an unreadable name is no gate.
 *  Pure over `read`: tested. */
export const anyOf = (names: readonly string[], read: (n: string) => number | null): boolean | null => {
  let ok = false;
  for (const n of names) { let v: number | null; try { v = read(n); } catch { v = null; } if (v == null) return null; if (v > 0) ok = true; }
  return ok;
};
const anyHeld = (...names: string[]) => (): boolean | null => anyOf(names, (n) => items.held(n));
export const BOTTLES = ["Item_Bottle", "Item_Bottle_Empty", "Item_Bottle_Milk", "Item_Bottle_HalfMilk", "Item_Bottle_Letter", "Item_Bottle_Bug", "Item_Bottle_Fish", "Item_Bottle_Fairy", "Item_Bottle_Poe", "Item_Bottle_BigPoe", "Item_Bottle_BlueFire", "Item_Bottle_RedPotion", "Item_Bottle_GreenPotion", "Item_Bottle_BluePotion"];
const sword = (): boolean | null => {
  try {
    const t = game.flags.text("PlayerStatus.EquipWeapon");
    if (t == null) return null;
    return /Biggoron|Giant/.test(t) && !/Broken/.test(t);
  } catch { return null; }
};

export const GANONDORF_GATE = false;   // ponytail: on once a gametest shows world.travel works from Ganondorf's tower
/** Each gate: the boss it closes, the test that opens it, where it is told before the fight, and its hint. */
export const GATES = [
  { id: "bongo", targets: ["Enemy_DungeonBoss_BongoBongo"], ok: () => heldOk("Item_Arrow_Ice"), item: "item.bongo" },
  { id: "nabooru", targets: ["Enemy_MiddleBoss_IronKnuckle_Nabooru"], ok: sword, item: "item.nabooru" },
  // 0.9.0, the side-quest gates (sidequest-gate-plan-final.md: the user's "all the quests", picked by a tournament).
  // Every actor and item name below is in the game's RomFS (Pack/Actor); each read fails open (null: no gate).
  { id: "dodongo", targets: ["Enemy_DungeonBoss_Dodongo"], ok: anyHeld(...BOTTLES), item: "item.dodongo" },
  { id: "barinade", targets: ["Enemy_DungeonBoss_Barinade"], ok: anyHeld("Item_Scale_Silver", "Item_Scale_Gold"), item: "item.barinade" },
  { id: "volvagia", targets: ["Enemy_DungeonBoss_Volvagia"], ok: anyHeld("Item_Quiver_Medium", "Item_Quiver_Large", "Item_BombBag_Medium", "Item_BombBag_Large"), item: "item.volvagia" },
  { id: "morpha", targets: ["Enemy_DungeonBoss_Morpha"], ok: anyHeld("Item_FaroreWind", "Item_FairyBless_MPDouble"), item: "item.morpha" },
  { id: "twinrova", targets: ["Enemy_DungeonBoss_Kotake", "Enemy_DungeonBoss_Koume", "Enemy_DungeonBoss_Twinrova"], ok: anyHeld("Item_NayruLove"), item: "item.twinrova" },
  // Ganondorf only, never Ganon (no clean way out of the collapse). Off until world.travel from the tower is proven.
  ...(GANONDORF_GATE ? [{ id: "ganondorf", targets: ["Enemy_DungeonBoss_Ganondorf"], ok: anyHeld("Item_AgonyStone"), item: "item.ganondorf" }] : []),
] as const;

/** 0.9.1 boons: ungated side quests matter as more damage on a boss while their item is had (an unreadable item:
 *  no boon). Stacked multiplicatively by the game's rules: at most x1.95 on Ganondorf. */
const T_GANONDORF = ["Enemy_DungeonBoss_Ganondorf"], T_TWINROVA = ["Enemy_DungeonBoss_Kotake", "Enemy_DungeonBoss_Koume", "Enemy_DungeonBoss_Twinrova"];
export const BOONS = [
  { id: "wallet", targets: T_GANONDORF, scale: 1.25, ok: anyHeld("Item_Wallet_Large") },        // Skulltula 30 tokens: Giant's Wallet
  { id: "fishing", targets: T_GANONDORF, scale: 1.25, ok: anyHeld("Item_Scale_Gold") },          // the fishing pond's trophy
  { id: "archery", targets: T_GANONDORF, scale: 1.25, ok: anyHeld("Item_Quiver_Large") },        // horseback archery's trophy
  { id: "bigpoe", targets: ["Enemy_DungeonBoss_BongoBongo"], scale: 1.5, ok: anyHeld("Item_Bottle_BigPoe") },
  { id: "firearrow", targets: T_TWINROVA, scale: 1.25, ok: anyHeld("Item_Arrow_Fire") },        // fire melts Kotake's ice
  { id: "bulletbag", targets: ["Enemy_DungeonBoss_Gohma"], scale: 1.25, ok: anyHeld("Item_BulletBag_Medium", "Item_BulletBag_Large") },
] as const;
let boon: Record<string, { remove(): void } | null> = {};

/** Each warning: the towns where someone there tells it first (when Link walks up to them), the NPCs that may
 *  (the first prefix that has someone on the map), and the dungeon where Navi reminds you of it on the way in. */
export const WARNINGS = [
  { id: "bongo", hint: "hint.bongo", towns: ["KakarikoVillage_Adult", "Graveyard_Adult"], npcs: ["Npc_Kakariko", "Npc_"], dungeon: "ShadowTemple" },
  { id: "nabooru", hint: "hint.nabooru", towns: ["GerudoFortress", "GerudoValley", "DesertColossus"], npcs: ["Npc_Gerudo", "Npc_"], dungeon: "SpiritTemple" },
  { id: "ice", hint: "hint.ice", towns: ["ZoraFountain", "ZoraDomain", "ZorasFountain"], npcs: ["Npc_Zora", "Npc_"], dungeon: "IceCavern" },
  { id: "well", hint: "hint.well", towns: ["KakarikoVillage"], npcs: ["Npc_Kakariko", "Npc_"], dungeon: "BottomOfTheWell" },
  { id: "dodongo", hint: "hint.dodongo", towns: ["KakarikoVillage_Child", "DeathMountainTrail"], npcs: ["Npc_Kakariko", "Npc_"], dungeon: "DodongoCavern" },
  { id: "barinade", hint: "hint.barinade", towns: ["ZoraDomain", "ZorasDomain", "ZoraRiver"], npcs: ["Npc_Zora", "Npc_"], dungeon: "InsideJabuJabuBelly" },
  { id: "volvagia", hint: "hint.volvagia", towns: ["GoronCity"], npcs: ["Npc_Goron", "Npc_"], dungeon: "FireTemple" },
  { id: "morpha", hint: "hint.morpha", towns: ["LakeHylia"], npcs: ["Npc_", "Npc_"], dungeon: "WaterTemple" },
  { id: "twinrova", hint: "hint.twinrova", towns: ["GerudoFortress", "DesertColossus"], npcs: ["Npc_Gerudo", "Npc_"], dungeon: "SpiritTemple" },
  ...(GANONDORF_GATE ? [{ id: "ganondorf", hint: "hint.ganondorf", towns: ["KakarikoVillage"], npcs: ["Npc_Kakariko", "Npc_"], dungeon: "InsideGanonCastle" }] : []),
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
let rule: Record<string, { remove(): void } | null> = {};
/** One damage rule per target (Twinrova has three forms), removed together. */
const ruleOn = (targets: readonly string[], scale: number): { remove(): void } => {
  const rs: Rule[] = targets.map((target) => rules.damageDealt.add({ scale, where: { target } }));
  return { remove: () => { for (const r of rs) { try { r.remove(); } catch { /* gone */ } } } };
};
let bounced: Record<string, boolean> = {};
let stuck: Record<string, number> = {};   // seconds Link has stayed by a shut boss since its reminder

/** A shut boss holds Link in its room: after the reminder, this many seconds by it and Navi takes him back to the
 *  dungeon's entrance, so a hard gate can never lock a save in. Pure: tested. */
export const ESCAPE_AFTER = 25;   // gatesTick runs every 60 game frames (main.ts): about a second each
const ESCAPE_TO: Record<string, string> = { bongo: "Graveyard", nabooru: "DesertColossus", dodongo: "DeathMountainTrail",
  barinade: "ZoraFountain", volvagia: "DeathMountainCrater", morpha: "LakeHylia", twinrova: "DesertColossus", ganondorf: "InsideGanonCastle" };
let escaped = "";   // the gate he was taken out by, until he has arrived
let met: Record<string, boolean> = {};   // told by its room, once a visit
/** The destination map whose name starts with this place's (world.travel takes only those names). Pure: tested. */
export const pickMap = (names: readonly string[], place: string): string | null =>
  place ? names.find((n) => n === place) ?? names.find((n) => n.startsWith(place)) ?? null : null;   // Navi says why once Link has arrived (a message queued before the map change would be lost)
/** `left`: the seconds to tell in the countdown, its last 10 only (0: nothing to tell). */
export const escapeStep = (seconds: number, near: boolean, reminded: boolean): { seconds: number; go: boolean; left: number } => {
  const n = reminded && near ? seconds + 1 : 0, left = ESCAPE_AFTER - n;
  return { seconds: n >= ESCAPE_AFTER ? 0 : n, go: n >= ESCAPE_AFTER, left: left > 0 && left <= 10 ? left : 0 };
};

/** 0.11.0: what the player is told of each gate (the Side Quest Log's "Locked Bosses"): the user was taken out of a
 *  boss fight and nothing on screen said why. An unread item (null) is no gate, so it counts as open. Pure: tested. */
export interface LockRow { name: string; place: string; needs: string; open: boolean; last: boolean; how: string; [k: string]: string | boolean }
export const lockRows = (state: Record<string, boolean | null>, last: string, text: (key: string) => string): LockRow[] =>
  GATES.map((g) => ({ name: text(`boss.${g.id}.name`), place: text(`boss.${g.id}.place`), needs: text(g.item), open: state[g.id] !== false,
    last: g.id === last, how: g.id === last ? text(`quest.entries.${g.id}`).replace(/\[\/?r\]/g, "") : "" }));
let lastMet = "", sent = "", sentAgo = 0;
const LAST = "gates.last";
/** Once a second: told when it changes and every 30 s (a mod that starts later, or a load, still gets it). */
const tellLocks = (rows: LockRow[]): void => {
  const s = JSON.stringify(rows);
  if (s === sent && ++sentAgo < 30) return;
  sent = s; sentAgo = 0;
  try { mods.emit("gates", rows); } catch { /* none listens */ }
};
const meet = (id: string): void => { lastMet = id; if (storage.save.slot() !== null) storage.save.set(LAST, id); };
/** A notice at the top of the screen that names the boss, what it needs and the log that lists it. */
const tellGate = (key: string, id: string, seconds: number, n = 0): void => {
  const g = GATES.find((x) => x.id === id);
  if (g) ui.notify(t(`gate.${key}`, { boss: t(`boss.${id}.name`), place: t(`boss.${id}.place`), item: t(g.item), n,
    log: t(sqlOn ? "gate.log_side" : "gate.log_own") }), { key: `gate-${id}`, seconds });
};

const load = (): void => {
  const v = storage.save.get(KEY);
  told = v && typeof v === "object" ? { ...(v as Record<string, boolean>) } : {};
  const lm = storage.save.get(LAST);
  lastMet = typeof lm === "string" ? lm : "";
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
// The page as the game draws its own Collection page (the user's own screens side by side): an opaque dark brown
// field; on the left the chosen entry, its item's picture large, its name in the game's serif title face, the
// swirl-ended rule and the text centred under it; on the right a carved wooden column of slots, a ring on the
// chosen one. The pictures and the serif titles are the game's, made from the player's own files by
// tools/ui_textures.py into tex/ (never shipped); without them the page draws the same layout in plain colours.
const MENU = { field: "#1d140c", wood: "#2e2013", slot: "#140d07", cream: "#f3ead8", gold: "#e2bd62", rule: "#b6a27c", dim: "#8c7a5e" } as const;
const ICONS: Record<string, string> = { bongo: "Item_Arrow_Ice", nabooru: "Weapon_Sword_Biggoron", ice: "Item_Bomb", well: "Item_DekuStick" };
let sel = 0;
type El = ReturnType<typeof ui.h>;
const img = (name: string, style: Record<string, unknown>, tint?: `#${string}`, fit: "contain" | "cover" | "fill" = "contain"): El | null =>
  tex[name] ? (ui.h(ui.Image, { src: `tex/${name}`, fit, ...(tint ? { tint } : {}), style: style as never }) as El) : null;
/** A title: the game's serif picture at this height, or the menu font where there is none. */
const title = (key: string, text: string, height: number): El => {
  const s = tex[`title_${key}.png`];
  return s ? img(`title_${key}.png`, { size: { width: Math.round(height * s[0] / s[1]), height } })!
    : ui.h(ui.Text, { style: { font: "game", fontSize: Math.round(height * 0.9), fontWeight: "bold", color: "#ffffff" } }, text);
};
const rule2 = (width: number): El => img("divider.png", { size: { width, height: Math.round(width * (tex["divider.png"]?.[1] ?? 1) / (tex["divider.png"]?.[0] ?? 1)) } }, MENU.rule)
  ?? ui.h(ui.Box, { style: { size: { width, height: 2 }, background: MENU.rule } });
const known = (id: string): boolean => !!told[id];
const entryText = (id: string): string => {
  const g = GATES.find((x) => x.id === id);
  return `${g ? (lastState[g.id] ? "✔ " : "") : ""}${t(`quest.entries.${id}`)}`;
};
const leftColumn = (): El => {
  const w = WARNINGS[sel];
  const on = known(w.id);
  const done = on && GATES.some((g) => g.id === w.id && lastState[g.id]);
  return ui.h(ui.Box, { style: { size: { width: "46%", height: "100%" }, flexDirection: "column", alignItems: "center",
    justifyContent: "center", gap: 26, padding: { left: 70, right: 70, top: 120, bottom: 90 } } },
    ui.h(ui.Box, { style: { size: { width: 300, height: 300 }, alignItems: "center", justifyContent: "center" } },
      on ? ui.h(ui.Icon, { item: ICONS[w.id], style: { size: { width: 280, height: 280 } } as never })
        : img("unknown.png", { size: { width: 150, height: 150 } }, MENU.dim) ?? ui.h(ui.Text, { style: { font: "game", fontSize: 140, color: MENU.dim } }, "?")),
    on ? title(w.id, t(`quest.names.${w.id}`), 54) : ui.h(ui.Text, { style: { font: "game", fontSize: 56, color: MENU.dim } }, "???"),
    rule2(640),
    ui.h(ui.Box, { style: { size: { width: 640 }, flexDirection: "column", alignItems: "center" } },
      on ? line(entryText(w.id), 30, MENU.cream, MENU.gold, true) : ui.h(ui.Text, { style: { font: "game", fontSize: 30, color: MENU.dim, textAlign: "center" } }, t("quest.unknown"))),
    done ? img("done.png", { size: { width: 64, height: 64 } }, MENU.gold) : null);
};
const slotRow = (id: string, i: number): El => {
  const on = known(id), here = i === sel;
  return ui.h(ui.Box, { style: { flexDirection: "row", alignItems: "center", gap: 28 } },
    ui.h(ui.Box, { style: { size: { width: 150, height: 150 }, alignItems: "center", justifyContent: "center" } },
      img("slot.png", { position: "absolute", inset: 0 }, MENU.slot)
        ?? ui.h(ui.Box, { style: { position: "absolute", inset: 8, background: MENU.slot, borderRadius: 24 } }),
      on ? ui.h(ui.Icon, { item: ICONS[id], style: { size: { width: 104, height: 104 } } as never })
        : img("unknown.png", { size: { width: 52, height: 52 } }, MENU.dim) ?? ui.h(ui.Text, { style: { font: "game", fontSize: 54, color: MENU.dim } }, "?"),
      here ? (img("cursor.png", { position: "absolute", inset: 0 }, "#ffffff")
        ?? ui.h(ui.Box, { style: { position: "absolute", inset: 0, border: 4, borderColor: "#ffffff", borderRadius: 24 } })) : null),
    ui.h(ui.Text, { style: { font: "game", fontSize: 30, color: here ? "#ffffff" : on ? MENU.cream : MENU.dim } },
      on ? t(`quest.names.${id}`) : "???"));
};
const rightColumn = (): El => ui.h(ui.Box, { style: { size: { width: "40%", height: "100%" }, flexDirection: "column",
  justifyContent: "center", gap: 34, padding: { left: 80, top: 120, bottom: 120 }, background: tex["column.png"] ? undefined : MENU.wood } },
  img("column.png", { position: "absolute", inset: 0 }, "#ffffff", "fill"),
  ...WARNINGS.map((w, i) => slotRow(w.id, i)));
const logBody = (): El => ui.h(ui.Box, { style: {
  size: { width: "100%", height: "100%" }, flexDirection: "row", justifyContent: "spaceBetween", background: MENU.field,
  enter: { opacity: [0, 1], duration: 0.15 }, exit: { opacity: [1, 0], duration: 0.12 } } },
  img("bg.png", { position: "absolute", inset: 0 }, "#ffffff", "cover"),
  leftColumn(),
  rightColumn(),
  ui.h(ui.Box, { style: { position: "absolute", inset: { top: 0, left: 0, right: 0 }, size: { height: 120 }, alignItems: "center", justifyContent: "center" } },
    img("header.png", { position: "absolute", inset: 0 }, "#ffffff", "cover"),
    title("page", t("quest.title"), 52)),
  ui.h(ui.Box, { style: { position: "absolute", inset: { right: 60, bottom: 30 }, flexDirection: "row", alignItems: "center", gap: 14 } },
    ui.h(ui.Text, { style: { font: "game", fontSize: 30, color: MENU.cream } }, t("quest.select")),
    ui.h(ui.ButtonPrompt, { action: "updown" }),
    ui.h(ui.Box, { style: { size: { width: 30 } } }),
    ui.h(ui.Text, { style: { font: "game", fontSize: 30, color: MENU.cream } }, t("quest.back")),
    ui.h(ui.ButtonPrompt, { action: "back" })));
const page = (): El => ui.h(ui.Window, { title: t("quest.title"), fullscreen: true, titleBar: false, popOut: false }, logBody());

/** The pictures tools/ui_textures.py made (tex/index.json: name -> size); none: plain colours. */
export const loadQuestTex = (): void => {
  files.text("tex/index.json").then((s) => {
    const j = JSON.parse(s) as Record<string, [number, number]>;
    setTex(j && typeof j === "object" ? j : {});
    log.info(`smartenemies: quest log pictures: ${Object.keys(tex).length}`);
  }, () => { setTex({}); log.info("smartenemies: quest log pictures: none (tools/ui_textures.py makes them): plain colours"); });
};

// While the page is open the controller is the page's: up and down (the d-pad or the stick) move the ring, B closes
// the page and leaves the game's menu open, as the game's own pages do; the game reads nothing meanwhile.
/** One frame of the page's controls (pure: tested): the ring moves once per push of up or down, wrapping; B,
 *  pressed (not held from the button that opened it), closes the page only: that B is the page's, the game's menu
 *  never sees it, so the player is back on its System page, as the game's own nested pages behave. */
export const padStep = (s: { sel: number; lastY: number; lastB: boolean }, up: boolean, down: boolean, stickY: number, b: boolean, n: number):
  { sel: number; lastY: number; lastB: boolean; close: boolean; moved: boolean } => {
  const y = up || stickY > 0.6 ? 1 : down || stickY < -0.6 ? -1 : 0;
  const moved = y !== 0 && y !== s.lastY;
  const sel = moved ? (s.sel + (y > 0 ? n - 1 : 1)) % n : s.sel;
  return { sel, lastY: y, lastB: b, close: b && !s.lastB, moved };
};
let padSub: { off(): void } | null = null;
let padState = { sel: 0, lastY: 0, lastB: true };
let closing = false;   // the page shut by B: its controls stay the page's until B is let go, so the game never sees it
const closeLog = (): void => { win?.unmount(); win = null; padSub?.off(); padSub = null; closing = false; };
const takePad = (): void => {
  if (padSub) { closing = false; return; }
  padState = { sel, lastY: 0, lastB: true };
  try {
    padSub = input.pad.intercept((d) => {
      const bt = d.buttons;
      if (closing) { if (bt.b) d.cancel(); else closeLog(); return; }
      const r = padStep(padState, bt.dpadUp, bt.dpadDown, d.left.y, bt.b, WARNINGS.length);
      padState = r; sel = r.sel;
      d.cancel();   // the game reads nothing while the page is open: its menu stays where it was
      if (r.close) { win?.unmount(); win = null; closing = true; }
      else if (r.moved) win?.update(page());
    });
  } catch (e) { log.warn(`smartenemies: quest log controls: ${e instanceof Error ? e.message : String(e)}`); }
};

const openLog = (): void => {
  if (!win?.isMounted && !told[WARNINGS[sel].id]) sel = Math.max(0, WARNINGS.findIndex((w) => told[w.id]));   // open on something heard
  const el = page();
  if (win?.isMounted) win.update(el);
  else win = ui.mount(el, { surface: "window", open: true, focus: true });
  takePad();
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
  if (win?.isMounted) win.update(page());   // an open log shows it at once
};

/** Once a second: lift or put up each gate; the warnings: someone in town when Link walks up to them, Navi on
 *  the way into the dungeon (her reminder, or the first word if nobody told it). */
/** Fail open: every shut boss opened (an error, or the mod switched off, never leaves a boss unbeatable). */
export const openGates = (): void => {
  try { closeLog(); } catch { win = null; padSub = null; }   // its pad filter never outlives the mod
  for (const g of GATES) { try { rule[g.id]?.remove(); } catch { /* gone with the mod */ } rule[g.id] = null; stuck[g.id] = 0; }
  for (const b of BOONS) { try { boon[b.id]?.remove(); } catch { /* gone */ } boon[b.id] = null; }
  if (sent && sent !== "[]") tellLocks([]);   // no gate stands: none listed
};

export const gatesTick = (map: string, entered: boolean, debug = false): void => {
  try { tick(map, entered, debug); } catch (e) { openGates(); throw e; }
};

const tick = (map: string, entered: boolean, debug: boolean): void => {
  if (entered) { bounced = {}; met = {}; }   // 0.11.0: each visit is told again
  const out = entered ? escaped : "";   // where he lands inside the dungeon, the door's message would replace this one
  if (out) { say("navi.escape", { speaker: "speaker.navi", seconds: 7 }); tellGate("out", out, 10); escaped = ""; }
  const state: Record<string, boolean | null> = {};
  for (const g of GATES) {
    const ok = g.ok();
    state[g.id] = ok;
    const shut = ok === false;   // null: unknown, no gate
    if (shut && !rule[g.id]) {
      rule[g.id] = ruleOn(g.targets, 0);
      log.info(`smartenemies: gate ${g.id} shut (${g.item} missing)`);
    } else if (!shut && rule[g.id]) {
      rule[g.id]!.remove(); rule[g.id] = null;
      log.info(`smartenemies: gate ${g.id} open`);
    }
  }
  for (const b of BOONS) {
    const on = b.ok() === true;
    if (on && !boon[b.id]) { boon[b.id] = ruleOn(b.targets, b.scale); log.info(`smartenemies: boon ${b.id} on (x${b.scale})`); }
    else if (!on && boon[b.id]) { boon[b.id]!.remove(); boon[b.id] = null; log.info(`smartenemies: boon ${b.id} off`); }
  }
  const p = player.state()?.position;
  let npcs: string[] | null = null;
  for (const w of WARNINGS) {
    if (state[w.id] === true || state[w.id] === null && GATES.some((g) => g.id === w.id)) continue;   // has it: nothing to say
    if (map.startsWith(w.dungeon)) {
      if (entered && w.id !== out && state[w.id] === false) tellGate("door", w.id, 8);   // every visit, by name: Navi's own words are vague and once a session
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
  for (const g of GATES) {   // the way out of a shut boss's room
    if (!rule[g.id] || !p) { stuck[g.id] = 0; continue; }
    const near = g.targets.some((type) => actors.list({ type, near: { position: p, within: 40 }, limit: 1 }).length > 0);
    const r = escapeStep(stuck[g.id] ?? 0, near, !!bounced[g.id]);
    stuck[g.id] = r.seconds;
    if (near && !met[g.id]) { met[g.id] = true; meet(g.id); tellGate("locked", g.id, 8); }
    if (r.left) tellGate("leaving", g.id, 2, r.left);
    if (r.go) {   // out of the dungeon, by the place its hints are told; the dungeon's own entrance if that fails
      escaped = g.id;
      try { mods.emit("escaped", g.id); } catch { /* none listens */ }   // Nemesis holds its ambushes a while
      const inside = WARNINGS.find((w) => w.id === g.id)?.dungeon ?? "";
      let names: string[] = [];
      try { names = world.destinations().flatMap((d) => [d.child, d.adult]).filter((x): x is string => !!x); } catch { names = []; }
      const go = (to: string | null, next?: () => void): void => {
        if (!to) { next?.(); return; }
        try {
          world.travel(to).then((x) => { log.info(`smartenemies: escape from ${g.id} to ${to}: ${JSON.stringify(x)}`); if (!x.done) next?.(); },
            (e) => { log.warn(`smartenemies: escape from ${g.id}: ${e}`); next?.(); });
        } catch (e) { log.warn(`smartenemies: escape from ${g.id} to ${to}: ${e instanceof Error ? e.message : e}`); next?.(); }
      };
      go(pickMap(names, ESCAPE_TO[g.id] ?? ""), () => go(pickMap(names, inside)));
    }
  }
  lastState = state;
  tellLocks(lockRows(state, lastMet, t));
  if (win?.isMounted) win.update(page());
};

/** Each frame from main (cheap): the paused-only fallback panel. */
let sqlOn = false;   // the Side Quest Log has the pause menu: this log's paused panel stays off (it showed through its page)
export const gatesFrame = (paused: boolean): void => {
  if (buttonAt > 0 && --buttonAt === 0) addQuestButton();
  if (!byButton && !sqlOn && (paused !== !!pausePanel)) pausedPanel(paused);
  // B reaches the game's menu, not the log: the log goes when the menu does (the game back in play)
  if (!paused && (win?.isMounted || padSub) && !closing) closeLog();
};

/** A hit on a shut boss: one reminder a visit (0.11.0: was one a session, and lost if Navi had just spoken), so a player who skipped the hints knows why and how to get out. */
export const gateBounce = (target: string): void => {
  const g = GATES.find((x) => (x.targets as readonly string[]).includes(target) && rule[x.id]);
  if (!g || bounced[g.id]) return;
  bounced[g.id] = true;
  jEvent("hint", { event: `bounce-${g.id}`, map: "boss" });
  say(`navi.${g.id}.clear`, { speaker: "speaker.navi", seconds: 7 });
  remember(g.id);   // a failed try: the log now says plainly what it needs
};

export const startGates = (): void => {
  storage.save.loaded.on(() => { load(); bounced = {}; met = {}; stuck = {}; escaped = ""; });
  load();
  loadQuestTex();
  buttonAt = 300;   // 0.9.0: decided 5 s in, once every mod has started: the pause menu holds only 2 mods' buttons
  log.info("smartenemies: quest log button decided in 5 s");
};

let buttonAt = -1;
/** 0.9.0: the Side Quest Log (fdelaesp/sidequests) running takes the pause-menu button (its log names each gate's
 *  boss too); this log then shows as the panel while paused. */
const addQuestButton = (): void => {
  try { if (mods.running("fdelaesp/sidequests")) { sqlOn = true; if (pausePanel) pausedPanel(false); log.info("smartenemies: Side Quest Log is on: it has the pause menu (each gate's boss is in its log)"); return; } } catch { /* no mods API: add ours */ }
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
