// The mod's messages as the game's own text box: a dark rounded panel at the bottom, the game's font, key words in
// red ([r]...[/r]: not {}, which t() fills), a bobbing ▼, fading in and out, one at a time (queued, never stacked). Texts come from
// strings/<lang>.json through t() (Spanish and English).
import ui from "longshot/ui";
import { lang, t } from "longshot/i18n";
import log from "longshot/log";
import actors from "longshot/actors";
import permissions from "longshot/permissions";
import { jEvent, jGlitch } from "./journal.ts";

export const RED = "#ff4a3a" as const;
export const PANEL = "#0a0a14d9" as const;
export const INK = "#ffffff" as const;
export const GOLD = "#ffd860" as const;
export const NAVI_PANEL = "#0c2c58e6" as const;
export const NAVI_INK = "#8ff0ff" as const;

/** "[r]red[/r] plain" as [text, red?] runs. Pure: tested. */
export const runs = (s: string): [string, boolean][] => {
  const out: [string, boolean][] = [];
  const re = /\[r\](.*?)\[\/r\]/g;
  let at = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > at) out.push([s.slice(at, m.index), false]);
    out.push([m[1], true]);
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push([s.slice(at), false]);
  return out;
};

/** A line of text with its red runs, in the game's font. */
/** A text's words, each with its colour and whether a space follows it (a red run's word wraps like the others,
 *  and "watched." stays together across runs). Pure: tested. */
export const flowWords = (s: string): [string, boolean, boolean][] => {
  const out: [string, boolean, boolean][] = [];
  for (const [x, red] of runs(s)) {
    if (out.length && /^\s/.test(x)) out[out.length - 1][2] = true;   // a space between runs
    const ws = x.split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => out.push([w, red, i < ws.length - 1 || /\s$/.test(x)]));
  }
  return out;
};

export const line = (s: string, size = 30, color: `#${string}` = INK, hi: `#${string}` = RED, center = false): ReturnType<typeof ui.h> =>
  ui.h(ui.Box, { style: { flexDirection: "row", flexWrap: "wrap", ...(center ? { justifyContent: "center" as const } : {}) } },
    ...flowWords(s).map(([w, red, gap]) => ui.h(ui.Text, { style: { font: "game", fontSize: size, color: red ? hi : color,
      margin: { right: gap ? Math.round(size * 0.28) : 0 } } }, w)));

type Msg = { speaker: string; text: string; seconds: number; navi: boolean; key: string; who: string; plain: boolean };
const queue: Msg[] = [];
let showing: { readonly isMounted: boolean; unmount(): void } | null = null;
let showingUntil = 0;   // a Navi bubble's end (a world label has no timer of its own)
let hold = 0;          // test runs: every message held this long, so a screenshot finds it
let tick = 0;          // frames, counted by sayFrame
let naviAt = -1e9;     // Navi's last reminder
const naviSaid = new Set<string>();
const naviHeld = new Map<string, number>();   // a hint refused (another said less than 40 s ago): since when
export const sayHold = (seconds: number): void => { hold = seconds; };

/** The pictures tools/ui_textures.py made from the player's own game (tex/index.json: name -> size); empty: plain colours. */
export let tex: Record<string, readonly [number, number]> = {};
export const setTex = (t: Record<string, readonly [number, number]>): void => { tex = t; };

/** The talk window's height for a width: the game's picture's own shape, or a plain panel's. Pure: tested. */
export const talkFrame = (t: Record<string, readonly [number, number]>, width: number): { art: boolean; height: number } => {
  const s = t["talk_base.png"];
  return s && s[0] > 0 ? { art: true, height: Math.round(width * s[1] / s[0]) } : { art: false, height: 0 };
};

/** A message's picture (tools/ui_textures.py draws each message without a {value} in the game's talk face): its name,
 *  or "" for the menu font. Pure: tested. */
export const sayPicture = (t: Record<string, readonly [number, number]>, language: string, key: string, plain: boolean): string => {
  const n = `say_${language}_${key}.png`;
  return plain && key && t[n] ? n : "";
};

// The game's talk window (as an NPC speaks): a wide dark glass panel with swirl ends, cream words, key words in
// the game's warm red, a small gold mark at the bottom; the speaker on a plate over its top left.
const TALK = { glass: "#1c140cc4", swirl: "#8f7748", ink: "#f3ead8", key: "#ff6a3d", mark: "#d9b45a", plate: "#1d1610e8" } as const;
const art = (name: string, style: Record<string, unknown>, tint: `#${string}`): ReturnType<typeof ui.h> =>
  ui.h(ui.Image, { src: `tex/${name}`, fit: "fill", tint, style: { position: "absolute", ...style } as never }) as unknown as ReturnType<typeof ui.h>;
const enterExit = { enter: { opacity: [0, 1] as [number, number], translate: [{ y: 16 }, { y: 0 }] as [{ y: number }, { y: number }], duration: 0.25 }, exit: { opacity: [1, 0] as [number, number], duration: 0.3 } };

/** A text in the game's talk face where its picture was made (drawn at 1.5x, shown at 1x), else the menu font. */
const words = (key: string, text: string, plain: boolean, size: number, color: `#${string}`, hi: `#${string}`): ReturnType<typeof ui.h> => {
  let n = "";
  try { n = sayPicture(tex, lang(), key, plain); } catch { n = ""; }
  const s = n ? tex[n] : undefined;
  return s ? ui.h(ui.Image, { src: `tex/${n}`, fit: "fill", tint: color,
    style: { size: { width: Math.round(s[0] / 1.5 * size / 34), height: Math.round(s[1] / 1.5 * size / 34) } } }) as unknown as ReturnType<typeof ui.h>
    : line(text, size, color, hi);
};

const box = (m: Msg): ReturnType<typeof ui.h> => {
  const width = 1100, f = talkFrame(tex, width);
  if (!f.art)   // no pictures: the same window in plain colours
    return ui.h(ui.Box, { style: {
      size: { width }, padding: { left: 60, right: 60, top: 26, bottom: 30 }, margin: { bottom: 40 },
      flexDirection: "column", background: TALK.glass, borderRadius: 40, gap: 8, ...enterExit,
    } },
    ...(m.speaker ? [line(m.speaker, 26, TALK.mark)] : []),
    words(m.key, m.text, m.plain, 30, TALK.ink, TALK.key),
    ui.h(ui.Text, { style: { font: "game", fontSize: 22, color: TALK.mark, alignSelf: "center", drift: { y: 8, repeat: { every: 600 } } } }, "▼"));
  const plate = tex["talk_name.png"];
  let pic = "";
  try { pic = sayPicture(tex, lang(), m.key, m.plain); } catch { pic = ""; }
  // the game stretches its window to the text: about 1100 x 250 for three lines, taller for more
  const height = Math.max(250, pic ? Math.round((tex[pic]?.[1] ?? 0) / 1.5) + 80 : 250);
  const bob = hold ? {} : { drift: { y: 6, repeat: { every: 600 } } };   // test runs: still, so a shot finds it
  // the frame's pictures behind (absolute); the words and the mark in the flow, so the mark sits on the frame's bottom
  return ui.h(ui.Box, { style: { size: { width, height }, margin: { bottom: 18 }, flexDirection: "column", alignItems: "center",
    padding: { left: 120, right: 100, top: m.speaker ? 44 : 24, bottom: 0 }, ...enterExit } },
    art("talk_base.png", { inset: { left: 0, right: 0, top: 0, bottom: 14 } }, TALK.glass),
    ...(tex["talk_deco.png"] ? [art("talk_deco.png", { inset: { left: 0, right: 0, top: 0, bottom: 14 } }, TALK.swirl)] : []),
    ...(m.speaker ? [ui.h(ui.Box, { style: { position: "absolute", inset: { left: 90, top: -30 }, size: { width: 260, height: 56 },
      alignItems: "center", justifyContent: "center" } },
      ...(plate ? [art("talk_name.png", { inset: { left: 0, right: 0, top: 0, bottom: 0 } }, TALK.plate)] : []),
      words(m.who, m.speaker, true, 26, TALK.mark, TALK.mark))] : []),
    ui.h(ui.Box, { style: { flexGrow: 1, alignSelf: "stretch", flexDirection: "column", justifyContent: "center" } },
      words(m.key, m.text, m.plain, 34, TALK.ink, TALK.key)),
    tex["talk_more.png"]   // the game's own chevron (its picture is 128 square, the mark 80 wide: drawn 56 wide as the game's)
      ? ui.h(ui.Image, { src: "tex/talk_more.png", fit: "fill", tint: TALK.mark, style: { size: { width: 90, height: 90 }, margin: { top: -34, bottom: -16 }, ...bob } })
      : ui.h(ui.Text, { style: { font: "game", fontSize: 52, color: TALK.mark, margin: { top: -14 }, ...bob } }, "▼"));
};

/** Navi's bubble as the game draws her hints ("This place feels creepy..."): a dusky grey-blue pill, a pale rim,
 *  white words in the game's font, over her own head in the world (on the HUD where she is not about). */
const bubble = (m: Msg): ReturnType<typeof ui.h> =>
  ui.h(ui.Box, { style: {
    padding: { left: 26, right: 26, top: 10, bottom: 12 }, background: "#2c3244e0", borderRadius: 40,
    borderColor: "#dde4f2c8", border: 2, boxShadow: { x: 0, y: 0, blur: 14, color: "#c8d4ff60" },
    maxSize: { width: 860 },
    enter: { opacity: [0, 1], scale: [0.9, 1], duration: 0.25 }, exit: { opacity: [1, 0], duration: 0.3 },
  } }, words(m.key, m.text, m.plain, 26, INK, TALK.key));

/** Adds a message behind the others; a burst never piles up: past 6 the oldest goes. Pure but for q: tested. */
export const enqueue = <T>(q: T[], m: T, max = 6): T[] => { q.push(m); while (q.length > max) q.shift(); return q; };

/** Queues a message by its key (strings/*.json), with a speaker key or none. */
export const say = (key: string, opts: { speaker?: string; seconds?: number; vars?: Record<string, string | number> } = {}): void => {
  enqueue(queue, { speaker: opts.speaker ? t(opts.speaker) : "", text: t(key, opts.vars), seconds: hold || (opts.seconds ?? 6),
    navi: opts.speaker === "speaker.navi", key, who: opts.speaker ?? "", plain: !t(key).includes("{") });
};

/** From main's update, every frame (cheap): the next message once the last one is gone. */
/** Navi's reminder: rare by design, once per event per map (a session's), and never within 40 s of her last one. */
export const navi = (event: string, map: string, key: string, vars?: Record<string, string | number>): boolean => {
  const id = `${event}|${map}`;
  if (naviSaid.has(id)) return false;
  if (tick - naviAt < 40 * 60) {   // journal: a hint held back over 5 min is one the player may never get
    const since = naviHeld.get(id) ?? tick;
    naviHeld.set(id, since);
    if (since >= 0 && tick - since > 5 * 3600) { naviHeld.set(id, -1); jGlitch("hint-held", { event, map }); }
    return false;
  }
  naviSaid.add(id); naviAt = tick; naviHeld.delete(id);
  jEvent("hint", { event, map });
  say(key, { speaker: "speaker.navi", seconds: 7, vars });
  return true;
};

let hudOff: { release(): void } | null = null;   // the game's HUD (its "Talk" prompt too) hidden under our window
const hudBack = (): void => { try { hudOff?.release(); } catch { /* gone */ } hudOff = null; };

/** Fail open (the mod switched off): the window taken down, the game's HUD back. */
export const stopSay = (): void => {
  queue.length = 0;
  try { showing?.unmount(); } catch { /* gone */ }
  showing = null; showingUntil = 0;
  hudBack();
};

export const sayFrame = (): void => {
  tick++;
  if (showing?.isMounted && showingUntil && tick >= showingUntil) { showing.unmount(); showing = null; showingUntil = 0; }
  if (hudOff && !showing?.isMounted) hudBack();
  if (showing?.isMounted || !queue.length) return;
  const m = queue.shift()!;
  try {
    const fairy = m.navi ? actors.list({ type: "Npc_Navi", limit: 1 })[0] : undefined;
    if (fairy) {
      showing = ui.mount(ui.h(ui.World, { at: fairy.actor, offset: [0, 0.45, 0], maxDistance: 40 }, bubble(m)), { surface: "world" });
      showingUntil = tick + m.seconds * 60;
      return;
    }
    showingUntil = 0;
    showing = ui.mount(m.navi ? bubble(m) : box(m), { surface: "hud", region: m.navi ? "center" : "bottom", id: "say", title: "Messages", anchor: "center", for: m.seconds });
    // ui.hideGameHud (types/longshot.d.ts, longshot/ui): no z-order exists for a HUD root, so the game's own HUD,
    // its interaction prompt too, is hidden while the window shows, as the game hides it while someone talks.
    // It needs camera.write (an optional permission, switched on in the Mods tab; never asked for mid-game).
    if (!m.navi) { hudBack(); try { if (permissions.has("camera.write")) hudOff = ui.hideGameHud(); } catch { hudOff = null; } }
  } catch (e) {
    log.warn(`smartenemies: message not shown: ${e instanceof Error ? e.message : String(e)}`);
    showing = null;
  }
};
