// Side Quest Log: every 2 s in play, the quest items Link holds are added to what this save has seen (kept, since
// trade items are given away); a quest shows up in the log once found. The log is a page from the pause menu's
// System page (up/down picks a quest, B goes back); a notice at the top of the screen tells each find and step.
import game, { update } from "longshot/game";
import items from "longshot/items";
import player from "longshot/player";
import storage from "longshot/storage";
import settings from "longshot/settings";
import input from "longshot/input";
import ui from "longshot/ui";
import log from "longshot/log";
import { has } from "longshot";
import { ITEMS, type Counters, type NemesisRow, type QuestView, nemesesView, news, padStep, view } from "./quests.ts";
import mods from "longshot/mods";

const KEY = "seen";
const INK = "#f4ecd8", GOLD = "#ffd860", DIM = "#8a8272", BG = "#0b0d14ee", SEL = "#ffffff";

let seen = new Set<string>();
let counters: Counters = {};
let shown: QuestView[] = [];
let listed: QuestView[] = [];   // what the page lists: the found quests, then the others (0.2.0)
let nem: NemesisRow[] | null = null;   // 0.4.0: the Nemesis mod's journal, as last told (none: no entry)
const lister = (): QuestView[] => { const n = nemesesView(nem); return [...view(seen, counters, true), ...(n ? [n] : [])]; };
try { mods.event<NemesisRow[]>("fdelaesp/nemesis:journal").on((rows) => { nem = Array.isArray(rows) ? rows : null; listed = lister(); if (win?.isMounted) win.update(page()); }); }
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
const txt = (s: string, size: number, color: string) => ui.h(ui.Text, { style: { font: "game", fontSize: size, color: color as `#${string}` } }, s);

const listCol = () => ui.h(ui.Box, { style: { size: { width: "34%", height: "100%" }, flexDirection: "column", gap: 18, padding: { left: 70, top: 150 } } },
  ...listed.map((q, i) => txt(`${i === sel ? "▶ " : "   "}${q.name}${q.done ? "  (done)" : ""}`, 34, i === sel ? SEL : q.done ? GOLD : q.started ? INK : DIM)));

const detailCol = () => {
  const q = listed[sel];
  if (!q) return ui.h(ui.Box, { style: { size: { width: "60%" }, padding: { top: 150 } } }, txt("No side quests yet. Explore, talk, collect...", 34, DIM));
  const n = q.steps.filter((s) => s.done).length;
  return ui.h(ui.Box, { style: { size: { width: "60%", height: "100%" }, flexDirection: "column", gap: 12, padding: { top: 150, right: 70 } } },
    txt(q.name, 48, GOLD),
    txt(q.started ? `${q.where}  ·  ${n}/${q.steps.length}` : `Not started  ·  ${q.where}`, 28, DIM),
    ...(q.needed && !q.done ? [txt(`Needed for: ${q.needed}`, 28, GOLD)] : []),
    ui.h(ui.Box, { style: { size: { height: 14 } } }),
    ...q.steps.map((s) => txt(`${s.done ? "+" : s.label === q.next ? "▶" : "·"}  ${s.label === q.next || s.done ? s.label : "???"}`, 30,
      s.done ? DIM : s.label === q.next ? SEL : DIM)));
};

const page = () => ui.h(ui.Window, { title: "Side Quests", fullscreen: true, titleBar: false, popOut: false },
  ui.h(ui.Box, { style: { size: { width: "100%", height: "100%" }, flexDirection: "row", justifyContent: "spaceBetween", background: BG } },
    listCol(), detailCol(),
    ui.h(ui.Box, { style: { position: "absolute", inset: { top: 40, left: 0, right: 0 }, alignItems: "center" } }, txt("Side Quests", 56, GOLD)),
    ui.h(ui.Box, { style: { position: "absolute", inset: { right: 60, bottom: 30 }, flexDirection: "row", alignItems: "center", gap: 14 } },
      txt("Select", 30, INK), ui.h(ui.ButtonPrompt, { action: "updown" }), txt("Back", 30, INK), ui.h(ui.ButtonPrompt, { action: "back" }))));

let padSub: { off(): void } | null = null;
let pad: ReturnType<typeof padStep> = { sel: 0, lastY: 0, lastB: true, close: false, moved: false };
let closing = false;   // B closed the page: the pad stays ours until B is let go, so the game's menu never sees it
const closeLog = (): void => { if (win || padSub) log.info(`sidequests: log closed (mode ${game.state().mode})`); win?.unmount(); win = null; padSub?.off(); padSub = null; closing = false; };
const openLog = (): void => {
  log.info(`sidequests: log opened (${listed.length} quests, ${shown.length} started)`);
  sel = Math.min(sel, Math.max(0, listed.length - 1));
  if (win?.isMounted) win.update(page()); else win = ui.mount(page(), { surface: "window", open: true, focus: true });
  if (padSub) { closing = false; return; }
  pad = { sel, lastY: 0, lastB: true, close: false, moved: false };
  padSub = input.pad.intercept((d) => {
    const bt = d.buttons;
    if (closing) { if (bt.b) d.cancel(); else closeLog(); return; }
    pad = padStep(pad, bt.dpadUp, bt.dpadDown, d.left.y, bt.b, listed.length);
    sel = pad.sel;
    d.cancel();
    if (pad.close) { win?.unmount(); win = null; closing = true; } else if (pad.moved) win?.update(page());
  });
};

// --- start ---
storage.save.loaded.on(() => { load(); closeLog(); });
load();
try {
  if (has("game.pauseMenu.addButton")) {
    game.pauseMenu.addButton({ label: "Side Quests" }).pressed.on(() => {
      try { openLog(); } catch (e) { log.warn(`sidequests: log: ${e instanceof Error ? e.message : String(e)}`); }
    });
  } else log.warn("sidequests: no pause menu button in this build");
} catch (e) { log.warn(`sidequests: pause menu button not added: ${e instanceof Error ? e.message : String(e)}`); }

let tick = 0;
update.on(() => {
  const st = game.state();
  if (st.mode !== "paused" && (win?.isMounted || padSub) && !closing) closeLog();   // the log goes with the game's menu
  if (st.mode !== "play" || st.loading || storage.save.slot() === null || ++tick % 120) return;
  try { scan(); } catch (e) { log.warn(`sidequests: scan: ${e instanceof Error ? e.message : String(e)}`); }
});
log.info("sidequests: on");
