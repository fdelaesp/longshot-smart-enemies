// Side Quest Log: every 2 s in play, the quest items Link holds are added to what this save has seen (kept, since
// trade items are given away); a quest shows up in the log once found. The log is a page from the pause menu's
// System page, or from play with ZL + minus (up/down picks a quest, left/right turns to the nemeses, B goes back); a notice at the top of the screen tells each find and step.
import game, { update } from "longshot/game";
import items from "longshot/items";
import player from "longshot/player";
import storage from "longshot/storage";
import settings from "longshot/settings";
import input from "longshot/input";
import ui from "longshot/ui";
import log from "longshot/log";
import { has, type GamePause } from "longshot";
import permissions from "longshot/permissions";
import { ITEMS, MAX_LEVEL, type Counters, type LockRow, type NemesisRow, type QuestView, locksView, nemesisLines, news, padStep, view } from "./quests.ts";
import mods from "longshot/mods";

const KEY = "seen";
const INK = "#f4ecd8", GOLD = "#ffd860", DIM = "#8a8272", BG = "#0b0d14ee", SEL = "#ffffff";

let seen = new Set<string>();
let counters: Counters = {};
let shown: QuestView[] = [];
let listed: QuestView[] = [];   // what the page lists: the found quests, then the others (0.2.0)
let nem: NemesisRow[] | null = null;   // 0.4.0: the Nemesis mod's journal, as last told (none: no Nemeses page)
let locks: LockRow[] | null = null;   // 0.5.0: Smart Enemies' locked bosses, as last told
const lister = (): QuestView[] => { const l = locksView(locks); return [...(l ? [l] : []), ...view(seen, counters, true)]; };
try { mods.event<LockRow[]>("fdelaesp/smartenemies:gates").on((rows) => { locks = Array.isArray(rows) ? rows : null; listed = lister(); if (win?.isMounted) win.update(page()); }); }
catch (e) { log.info(`sidequests: no locked bosses: ${e instanceof Error ? e.message : String(e)}`); }
try { mods.event<NemesisRow[]>("fdelaesp/nemesis:journal").on((rows) => { nem = Array.isArray(rows) ? rows : null; if (win?.isMounted) win.update(page()); }); }
catch (e) { log.info(`sidequests: no Nemesis journal: ${e instanceof Error ? e.message : String(e)}`); }
let primed = false;   // the first scan after a load only sets the baseline: no notices for what the save already had

const load = (): void => {
  const v = storage.save.get(KEY);
  seen = new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  counters = {}; primed = false; listed = lister();
};

const scan = (): void => {
  let grew = false;
  for (const it of ITEMS) {
    if (seen.has(it)) continue;
    let n: number | null = null;
    try { n = items.held(it); } catch { n = null; }   // an unknown name in this build: never found, never fatal
    if ((n ?? 0) > 0) { seen.add(it); grew = true; }
  }
  const st = player.state();
  counters = { skulltulas: st?.skulltulas ?? null, heartPieces: st?.heartPieces ?? null };
  if (grew && storage.save.slot() !== null) storage.save.set(KEY, [...seen]);
  const now = view(seen, counters);
  if (primed && settings.get("notify")) for (const m of news(shown, now)) ui.notify(m, { seconds: 5 });
  shown = now; listed = lister(); primed = true;
  if (win?.isMounted) win.update(page());
};

// --- the page ---
let win: ReturnType<typeof ui.mount> | null = null;
let sel = 0;
let tab: 0 | 1 = 0;   // 0.6.0: the side quests, or the nemeses (only when Nemesis tells its journal)
const LINE = "#5a5240", EMPTY = "#2c2f3a";
const txt = (s: string, size: number, color: string) => ui.h(ui.Text, { style: { font: "game", fontSize: size, color: color as `#${string}` } }, s);

const listCol = () => ui.h(ui.Box, { style: { size: { width: "34%", height: "100%" }, flexDirection: "column", gap: 18, padding: { left: 70, top: 150 } } },
  ...listed.map((q, i) => txt(`${i === sel ? "▶ " : "   "}${q.name}${q.done ? "  (done)" : ""}`, 34, i === sel ? SEL : q.done ? GOLD : q.started ? INK : DIM)));

/** 0.6.0: a step as a knot on the quest's thread: gold once done, white for the next one, hollow for the rest. */
const knot = (label: string, color: string, fill: string, last: boolean) => ui.h(ui.Box, { style: { flexDirection: "row", gap: 18, minSize: { height: 50 } } },
  ui.h(ui.Box, { style: { size: { width: 20 }, flexShrink: 0, flexDirection: "column", alignItems: "center", padding: { top: 10 } } },
    ui.h(ui.Box, { style: { size: { width: 18, height: 18 }, flexShrink: 0, borderRadius: 9, border: { left: 2, right: 2, top: 2, bottom: 2 }, borderColor: color as `#${string}`, background: fill as `#${string}` } }),
    ...(last ? [] : [ui.h(ui.Box, { style: { size: { width: 3 }, flexGrow: 1, background: LINE } })])),
  ui.h(ui.Box, { style: { flexGrow: 1, flexShrink: 1, flexBasis: 0, padding: { bottom: 10 } } }, txt(label, 30, color)));

const detailCol = () => {
  const q = listed[sel];
  if (!q) return ui.h(ui.Box, { style: { size: { width: "60%" }, padding: { top: 150 } } }, txt("No side quests yet. Explore, talk, collect...", 34, DIM));
  const n = q.steps.filter((s) => s.done).length;
  return ui.h(ui.Box, { style: { size: { width: "60%", height: "100%" }, flexDirection: "column", padding: { top: 150, right: 70 } } },
    txt(q.name, 48, GOLD),
    txt(q.started ? `${q.where}  ·  ${n}/${q.steps.length}` : `Not started  ·  ${q.where}`, 28, DIM),
    ...(q.needed && !q.done ? [txt(`Needed for: ${q.needed}`, 28, GOLD)] : []),
    ...(q.note ? [txt(q.note, 28, GOLD)] : []),
    ui.h(ui.Box, { style: { size: { height: 22 } } }),
    ...q.steps.map((s, i) => { const next = s.label === q.next;
      return knot(next || s.done || q.plain ? s.label : "???", s.done ? GOLD : next || q.plain ? SEL : DIM, s.done ? GOLD : next ? SEL : EMPTY, i === q.steps.length - 1); }));
};

/** 0.6.0: every nemesis with its level, met or not. */
const nemesisCol = () => ui.h(ui.Box, { style: { size: { width: "100%", height: "100%" }, flexDirection: "column", gap: 10, padding: { left: 110, right: 110, top: 130 } } },
  ...nemesisLines(nem ?? []).map((r) => ui.h(ui.Box, { style: { flexDirection: "row", alignItems: "center", size: { height: 86 }, padding: { left: 26, right: 26 }, borderRadius: 10, background: r.hunting ? "#4a1c1ccc" : "#1a1e2acc" } },
    ui.h(ui.Box, { style: { size: { width: "46%" }, flexDirection: "column" } }, txt(r.name, 34, r.met ? GOLD : INK), txt(r.about, 24, r.hunting ? SEL : DIM)),
    ui.h(ui.Box, { style: { size: { width: "12%" } } }, txt(`Lv ${r.level}`, 38, SEL)),
    ui.h(ui.Box, { style: { size: { width: "26%" }, flexDirection: "row", gap: 5 } },
      ...Array.from({ length: MAX_LEVEL }, (_, i) => ui.h(ui.Box, { style: { size: { width: 28, height: 18 }, borderRadius: 4, background: i < r.level ? "#8040c0" : EMPTY } }))),
    ui.h(ui.Box, { style: { size: { width: "16%" }, alignItems: "end" } }, txt(r.pay, 26, INK)))));

const tabName = (name: string, on: boolean) => txt(name, on ? 54 : 38, on ? GOLD : DIM);
const page = () => {
  const both = !!nem?.length, t = both ? tab : 0;
  return ui.h(ui.Window, { title: "Side Quests", fullscreen: true, titleBar: false, popOut: false },
    ui.h(ui.Box, { style: { size: { width: "100%", height: "100%" }, flexDirection: "row", justifyContent: "spaceBetween", background: BG } },
      ...(t ? [nemesisCol()] : [listCol(), detailCol()]),
      ui.h(ui.Box, { style: { position: "absolute", inset: { top: 40, left: 0, right: 0 }, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 60 } },
        tabName("Side Quests", !t), ...(both ? [tabName("Nemeses", !!t)] : [])),
      ui.h(ui.Box, { style: { position: "absolute", inset: { right: 60, bottom: 30 }, flexDirection: "row", alignItems: "center", gap: 14 } },
        ...(live && !hold ? [txt("The game is still running. To stop it here: Mods tab, Side Quest Log, allow the pause.", 24, INK)] : []),
        ...(both ? [txt("Switch page", 30, INK), ui.h(ui.ButtonPrompt, { action: "leftright" })] : []),
        ...(t ? [] : [txt("Select", 30, INK), ui.h(ui.ButtonPrompt, { action: "updown" })]), txt("Back", 30, INK), ui.h(ui.ButtonPrompt, { action: "back" }))));
};

let padSub: { off(): void } | null = null;
let pad: ReturnType<typeof padStep> = { sel: 0, lastY: 0, lastB: true, close: false, moved: false };
let lastSide = true;
let hold: GamePause | null = null;   // 0.6.0: opened from play: the game held still under the page
let live: { life: number } | null = null;   // 0.6.0: opened from play, with the life Link had: a hit closes the page
let closing = false;   // B closed the page: the pad stays ours until B is let go, so the game's menu never sees it
const closeLog = (): void => {
  if (win || padSub) log.info(`sidequests: log closed (mode ${game.state().mode})`);
  win?.unmount(); win = null; padSub?.off(); padSub = null; closing = false; hold?.release(); hold = null; live = null;
};
const openLog = (): void => {
  log.info(`sidequests: log opened (${listed.length} quests, ${shown.length} started, ${nem?.length ?? 0} nemeses${live ? `, from play, ${hold ? "paused" : "not paused"}` : ""})`);
  sel = Math.min(sel, Math.max(0, listed.length - 1));
  if (win?.isMounted) win.update(page()); else win = ui.mount(page(), { surface: "window", open: true, focus: true });
  if (padSub) { closing = false; return; }
  pad = { sel, lastY: 0, lastB: true, close: false, moved: false }; lastSide = true;
  padSub = input.pad.intercept((d) => {
    const bt = d.buttons;
    if (closing) { if (bt.b) d.cancel(); else closeLog(); return; }
    const side = bt.l || bt.r || bt.dpadLeft || bt.dpadRight || Math.abs(d.left.x) > 0.6, turn = side && !lastSide && !!nem?.length;
    lastSide = side;
    if (turn) tab = tab ? 0 : 1;
    pad = padStep(pad, bt.dpadUp, bt.dpadDown, d.left.y, bt.b, tab && nem?.length ? 0 : listed.length);
    sel = pad.sel;
    d.cancel();
    if (pad.close) { win?.unmount(); win = null; closing = true; } else if (pad.moved || turn) win?.update(page());
  });
};

// --- 0.6.0: the log straight from play: ZL held, then minus (minus alone is still the game's Threads of Time) ---
const PAUSE = "camera.write";
let chord = false, wanted = false;
input.pad.intercept((d) => {
  const bt = d.buttons;
  if (!bt.zl) { chord = false; return; }
  if (bt.minus && !chord) wanted = true;
  chord = bt.minus;
  bt.minus = false;   // the game never sees this minus
});
const lifeNow = (): number => player.state()?.life ?? 0;
const openFromPlay = (): void => {
  if (win || padSub) return;
  // No permissions.request here: its window did not show in a test run, and the log must open anyway.
  if (permissions.has(PAUSE)) hold = game.pause();
  live = { life: lifeNow() };
  try { openLog(); } catch (e) { closeLog(); throw e; }
};

// --- start ---
storage.save.loaded.on(() => { load(); closeLog(); });
load();
try {
  if (has("game.pauseMenu.addButton")) {
    game.pauseMenu.addButton({ label: "Side Quests & Nemeses" }).pressed.on(() => {
      try { openLog(); } catch (e) { log.warn(`sidequests: log: ${e instanceof Error ? e.message : String(e)}`); }
    });
  } else log.warn("sidequests: no pause menu button in this build");
} catch (e) { log.warn(`sidequests: pause menu button not added: ${e instanceof Error ? e.message : String(e)}`); }

// 0.6.1: how to open the log, where a player reads: the title screen, and under the game's pause menu (its Threads of
// Time too). The player can move or hide it in the Mods tab's HUD layout.
let hint: ReturnType<typeof ui.mount> | null = null;
const showHint = (margin: number): void => {   // px from the bottom edge; 0: no hint
  if (!!margin === !!hint) return;
  if (!margin) { hint?.unmount(); hint = null; return; }
  hint = ui.mount(ui.h(ui.Box, { style: { padding: { left: 24, right: 24, top: 8, bottom: 8 }, borderRadius: 12, background: BG } },
    txt("Side quests and nemesis levels: while playing, hold ZL and press minus (keyboard: Z + M)", 26, INK)),
    { surface: "hud", region: "bottom", id: "hint", title: "How to open the log", anchor: "center", margin });
};

let tick = 0, told = false;
update.on(() => {
  const st = game.state();
  showHint(win || padSub ? 0 : st.mode === "title" ? 8 : st.mode === "paused" ? 70 : 0);   // under the save slots; above the menu's button prompts
  if (wanted) {
    wanted = false;
    if (st.mode === "play" && !st.loading) {
      try { openFromPlay(); } catch (e) { log.warn(`sidequests: log from play: ${e instanceof Error ? e.message : String(e)}`); }
    }
  }
  if ((win || padSub) && !closing && !hold) {
    const life = lifeNow();
    if (live ? st.mode !== "play" || st.loading || life < live.life : st.mode !== "paused") closeLog();   // hurt, or the game's menu gone
    else if (live) live.life = life;
  }
  if (st.mode !== "play" || st.loading || storage.save.slot() === null || ++tick % 120) return;
  if (!told && settings.get("notify")) { told = true; ui.notify("Side quests and nemesis levels: hold ZL, press minus (keyboard: Z + M)", { seconds: 8 }); }
  try { scan(); } catch (e) { log.warn(`sidequests: scan: ${e instanceof Error ? e.message : String(e)}`); }
});
log.info("sidequests: on");
