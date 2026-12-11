// The HUD: the player's level bar (from the learned skill) and a health bar over each enemy in the fight.
// Drawn with canvases the mod redraws itself, only when the numbers change: no render each frame.
import ui from "longshot/ui";
import actors from "longshot/actors";
import { t } from "longshot/i18n";
import type { ActorInfo } from "longshot";

/** Level 1..21 from skill 0..1 (5% a level), and how far into the level (0..1). Pure: tested. */
export const levelOf = (skill: number): { level: number; part: number } => {
  const x = Math.min(1, Math.max(0, skill)) * 20;
  return { level: Math.floor(x) + 1, part: x - Math.floor(x) };
};

let levelRoot: { unmount(): void } | null = null;
let levelCanvas: ReturnType<typeof ui.createCanvas> | null = null;
let shownLevel = "";

/** The level bar (bottom-left), redrawn when the level, its part or the tier change. */
export const drawLevel = (skill: number, tier: number, style: string): void => {
  const { level, part } = levelOf(skill);
  const key = `${level}:${part.toFixed(2)}:${tier}:${style}`;
  if (key === shownLevel && levelRoot) return;
  if (!levelRoot) {
    levelCanvas = ui.createCanvas();
    levelRoot = ui.mount(ui.h(ui.Canvas, { canvas: levelCanvas, style: { size: { width: 380, height: 34 } } }),
      { surface: "hud", region: "bottom-left", id: "level", title: "Link's level" });
  }
  shownLevel = key;
  levelCanvas!.redraw((d) => {
    d.rect({ x: 0, y: 14, w: 380, h: 14, radius: 6, fill: "#0a0a14d9" });
    d.rect({ x: 2, y: 16, w: Math.max(0, 376 * part), h: 10, radius: 3, fill: tier === 2 ? "#e05050" : tier === 1 ? "#e0b040" : "#50c060" });
    d.text(t("hud.link", { level, style, tier }), { x: 2, y: 0, size: 22, font: "game", color: "#f3ead8", dropShadow: { color: "#000000b0", y: 2 } });   // as the game's own HUD text: cream, a soft drop shadow
  });
};

type Bar = { root: { unmount(): void }; canvas: ReturnType<typeof ui.createCanvas>; shown: number; seen: number };
const bars = new Map<string, Bar>();
const MAX_BARS = 8;

/** Health bars over the enemies given (the fight's nearest), each redrawn when its life changes; gone ones removed. */
export const drawEnemyBars = (foes: readonly ActorInfo[], frame: number): void => {
  for (const e of foes.slice(0, MAX_BARS)) {
    if (e.life == null || e.life <= 0 || !e.maxLife || e.maxLife <= 0) continue;
    let b = bars.get(e.key);
    if (!b) {
      if (bars.size >= MAX_BARS) continue;
      const canvas = ui.createCanvas();
      const root = ui.mount(ui.h(ui.World, { at: e.actor, offset: [0, 2.2, 0], maxDistance: 25 },
        ui.h(ui.Canvas, { canvas, style: { size: { width: 90, height: 10 } } })), { surface: "world" });
      b = { root, canvas, shown: -1, seen: frame };
      bars.set(e.key, b);
    }
    b.seen = frame;
    const f = Math.max(0, Math.min(1, e.life / e.maxLife));
    if (Math.abs(f - b.shown) < 0.005) continue;
    b.shown = f;
    b.canvas.redraw((d) => {
      d.rect({ x: 0, y: 0, w: 90, h: 10, radius: 3, fill: "#000000b0" });
      d.rect({ x: 1, y: 1, w: 88 * f, h: 8, radius: 2, fill: f > 0.5 ? "#40d040" : f > 0.25 ? "#e0c030" : "#e03030" });
    });
  }
  for (const [k, b] of bars) {
    if (frame - b.seen > 30) { b.root.unmount(); bars.delete(k); }   // out of the fight for half a second, or dead
  }
};

/** The HUD setting turned off: the level bar and every enemy bar go at once. */
export const hideHud = (): void => {
  levelRoot?.unmount(); levelRoot = null; levelCanvas = null; shownLevel = "";
  for (const b of bars.values()) b.root.unmount();
  bars.clear();
};
