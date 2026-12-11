// The mod's messages as the game's own text box: a dark rounded panel at the bottom, the game's font, key words in
// red ([r]...[/r]: not {}, which t() fills), a bobbing ▼, fading in and out, one at a time (queued, never stacked). Texts come from
// strings/<lang>.json through t() (Spanish and English).
import ui from "longshot/ui";
import { t } from "longshot/i18n";
import log from "longshot/log";
import actors from "longshot/actors";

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
export const line = (s: string, size = 30, color: `#${string}` = INK, hi: `#${string}` = RED, center = false): ReturnType<typeof ui.h> =>
  ui.h(ui.Box, { style: { flexDirection: "row", flexWrap: "wrap", ...(center ? { justifyContent: "center" as const } : {}) } },
    ...runs(s).map(([x, red]) => ui.h(ui.Text, { style: { font: "game", fontSize: size, color: red ? hi : color } }, x)));

type Msg = { speaker: string; text: string; seconds: number; navi: boolean };
const queue: Msg[] = [];
let showing: { readonly isMounted: boolean; unmount(): void } | null = null;
let showingUntil = 0;   // a Navi bubble's end (a world label has no timer of its own)
let hold = 0;          // test runs: every message held this long, so a screenshot finds it
let tick = 0;          // frames, counted by sayFrame
let naviAt = -1e9;     // Navi's last reminder
const naviSaid = new Set<string>();
export const sayHold = (seconds: number): void => { hold = seconds; };

/** The pictures tools/ui_textures.py made from the player's own game (tex/index.json: name -> size); empty: plain colours. */
export let tex: Record<string, readonly [number, number]> = {};
export const setTex = (t: Record<string, readonly [number, number]>): void => { tex = t; };

/** The talk window's height for a width: the game's picture's own shape, or a plain panel's. Pure: tested. */
export const talkFrame = (t: Record<string, readonly [number, number]>, width: number): { art: boolean; height: number } => {
  const s = t["talk_base.png"];
  return s && s[0] > 0 ? { art: true, height: Math.round(width * s[1] / s[0]) } : { art: false, height: 0 };
};

// The game's talk window (as an NPC speaks): a wide dark glass panel with swirl ends, cream words, key words in
// the game's warm red, a small gold mark at the bottom; the speaker on a plate over its top left.
const TALK = { glass: "#120e0ae0", swirl: "#7d8a6a", ink: "#f3ead8", key: "#ff6a3d", mark: "#d8b060", plate: "#1d1610f0" } as const;
const art = (name: string, style: Record<string, unknown>, tint: `#${string}`): ReturnType<typeof ui.h> =>
  ui.h(ui.Image, { src: `tex/${name}`, fit: "fill", tint, style: { position: "absolute", ...style } as never }) as unknown as ReturnType<typeof ui.h>;
const enterExit = { enter: { opacity: [0, 1] as [number, number], translate: [{ y: 16 }, { y: 0 }] as [{ y: number }, { y: number }], duration: 0.25 }, exit: { opacity: [1, 0] as [number, number], duration: 0.3 } };

const box = (m: Msg): ReturnType<typeof ui.h> => {
  const width = 1180, f = talkFrame(tex, width);
  if (!f.art)   // no pictures: the same window in plain colours
    return ui.h(ui.Box, { style: {
      size: { width }, padding: { left: 60, right: 60, top: 26, bottom: 30 }, margin: { bottom: 40 },
      flexDirection: "column", background: TALK.glass, borderRadius: 40, gap: 8, ...enterExit,
    } },
    ...(m.speaker ? [line(m.speaker, 26, TALK.mark)] : []),
    line(m.text, 30, TALK.ink, TALK.key),
    ui.h(ui.Text, { style: { font: "game", fontSize: 22, color: TALK.mark, alignSelf: "center", drift: { y: 8, repeat: { every: 600 } } } }, "▼"));
  const plate = tex["talk_name.png"];
  return ui.h(ui.Box, { style: { size: { width, height: f.height }, margin: { bottom: 30 }, ...enterExit } },
    art("talk_base.png", { inset: { left: 0, right: 0, top: 0, bottom: 0 } }, TALK.glass),
    ...(tex["talk_deco.png"] ? [art("talk_deco.png", { inset: { left: 0, right: 0, top: 0, bottom: 0 } }, TALK.swirl)] : []),
    ui.h(ui.Box, { style: { position: "absolute", inset: { left: 140, right: 140, top: 0, bottom: 0 }, flexDirection: "column", justifyContent: "center" } },
      line(m.text, 34, TALK.ink, TALK.key)),
    ...(m.speaker ? [ui.h(ui.Box, { style: { position: "absolute", inset: { left: 90, top: -18 }, size: { width: 260, height: 56 },
      alignItems: "center", justifyContent: "center" } },
      ...(plate ? [art("talk_name.png", { inset: { left: 0, right: 0, top: 0, bottom: 0 } }, TALK.plate)] : []),
      line(m.speaker, 24, TALK.mark))] : []),
    ui.h(ui.Box, { style: { position: "absolute", inset: { left: 0, right: 0, bottom: 34 }, alignItems: "center" } },
      ui.h(ui.Text, { style: { font: "game", fontSize: 20, color: TALK.mark, drift: { y: 8, repeat: { every: 600 } } } }, "▼")));
};

/** Navi's bubble as the game draws her hints ("This place feels creepy..."): a dusky grey-blue pill, a pale rim,
 *  white words in the game's font, over her own head in the world (on the HUD where she is not about). */
const bubble = (m: Msg): ReturnType<typeof ui.h> =>
  ui.h(ui.Box, { style: {
    padding: { left: 26, right: 26, top: 10, bottom: 12 }, background: "#2c3244e0", borderRadius: 40,
    borderColor: "#dde4f2c8", border: 2, boxShadow: { x: 0, y: 0, blur: 14, color: "#c8d4ff60" },
    maxSize: { width: 760 },
    enter: { opacity: [0, 1], scale: [0.9, 1], duration: 0.25 }, exit: { opacity: [1, 0], duration: 0.3 },
  } }, line(m.text, 28, INK, TALK.key));

/** Adds a message behind the others; a burst never piles up: past 6 the oldest goes. Pure but for q: tested. */
export const enqueue = <T>(q: T[], m: T, max = 6): T[] => { q.push(m); while (q.length > max) q.shift(); return q; };

/** Queues a message by its key (strings/*.json), with a speaker key or none. */
export const say = (key: string, opts: { speaker?: string; seconds?: number; vars?: Record<string, string | number> } = {}): void => {
  enqueue(queue, { speaker: opts.speaker ? t(opts.speaker) : "", text: t(key, opts.vars), seconds: hold || (opts.seconds ?? 6),
    navi: opts.speaker === "speaker.navi" });
};

/** From main's update, every frame (cheap): the next message once the last one is gone. */
/** Navi's reminder: rare by design, once per event per map (a session's), and never within 40 s of her last one. */
export const navi = (event: string, map: string, key: string, vars?: Record<string, string | number>): boolean => {
  const id = `${event}|${map}`;
  if (naviSaid.has(id) || tick - naviAt < 40 * 60) return false;
  naviSaid.add(id); naviAt = tick;
  say(key, { speaker: "speaker.navi", seconds: 7, vars });
  return true;
};

export const sayFrame = (): void => {
  tick++;
  if (showing?.isMounted && showingUntil && tick >= showingUntil) { showing.unmount(); showing = null; showingUntil = 0; }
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
  } catch (e) {
    log.warn(`smartenemies: message not shown: ${e instanceof Error ? e.message : String(e)}`);
    showing = null;
  }
};
