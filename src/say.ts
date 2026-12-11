// The mod's messages as the game's own text box: a dark rounded panel at the bottom, the game's font, key words in
// red ([r]...[/r]: not {}, which t() fills), a bobbing ▼, fading in and out, one at a time (queued, never stacked). Texts come from
// strings/<lang>.json through t() (Spanish and English).
import ui from "longshot/ui";
import { t } from "longshot/i18n";
import log from "longshot/log";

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
export const line = (s: string, size = 30, color: `#${string}` = INK): ReturnType<typeof ui.h> =>
  ui.h(ui.Box, { style: { flexDirection: "row", flexWrap: "wrap" } },
    ...runs(s).map(([x, red]) => ui.h(ui.Text, { style: { font: "game", fontSize: size, color: red ? RED : color } }, x)));

type Msg = { speaker: string; text: string; seconds: number; navi: boolean };
const queue: Msg[] = [];
let showing: { readonly isMounted: boolean } | null = null;
let hold = 0;          // test runs: every message held this long, so a screenshot finds it
let tick = 0;          // frames, counted by sayFrame
let naviAt = -1e9;     // Navi's last reminder
const naviSaid = new Set<string>();
export const sayHold = (seconds: number): void => { hold = seconds; };

const box = (m: Msg): ReturnType<typeof ui.h> =>
  ui.h(ui.Box, { style: {
    size: { width: 1180 }, padding: { left: 40, right: 40, top: 22, bottom: 30 }, margin: { bottom: 40 },
    flexDirection: "column", background: m.navi ? NAVI_PANEL : PANEL, borderRadius: 18, gap: 8,
    ...(m.navi ? { borderColor: NAVI_INK, border: 2 } : {}),
    enter: { opacity: [0, 1], translate: [{ y: 16 }, { y: 0 }], duration: 0.25 },
    exit: { opacity: [1, 0], duration: 0.3 },
  } },
  ...(m.speaker ? [line(m.speaker, 28, m.navi ? NAVI_INK : GOLD)] : []),
  line(m.text),
  ui.h(ui.Text, { style: { font: "game", fontSize: 26, color: RED, alignSelf: "end",
    drift: { y: 14, repeat: { every: 600 } } } }, "▼"));

/** Queues a message by its key (strings/*.json), with a speaker key or none. */
export const say = (key: string, opts: { speaker?: string; seconds?: number; vars?: Record<string, string | number> } = {}): void => {
  queue.push({ speaker: opts.speaker ? t(opts.speaker) : "", text: t(key, opts.vars), seconds: hold || (opts.seconds ?? 6),
    navi: opts.speaker === "speaker.navi" });
  if (queue.length > 6) queue.shift();   // a burst never piles up: the oldest goes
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
  if (showing?.isMounted || !queue.length) return;
  const m = queue.shift()!;
  try {
    showing = ui.mount(box(m), { surface: "hud", region: "bottom", id: "say", title: "Messages", anchor: "center", for: m.seconds });
  } catch (e) {
    log.warn(`smartenemies: message not shown: ${e instanceof Error ? e.message : String(e)}`);
    showing = null;
  }
};
