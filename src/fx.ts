// Status effects the game has no call for, emulated (the API has no burn or blind: no fake engine feature here):
// - Burn (Gerudo Fortress): a Gerudo thief's sword sets Link alight: 2 ticks, 0.66 s apart, 1/12 of his hearts in all (caps.ts), put out
//   at once by rolling (A while the stick is pushed). Never below 1 heart, never at 2 hearts or less, then 5 s
//   immune. Ticks are life writes (player.set), with a rumble each and a word the first time.
// - Dark arrows (Shadow Link): his hits darken the screen for 3 s (a HUD veil), then 5 s before it can again.
// Gerudo thieves also hit 1.5x harder in their fortress, the miniboss cap a hit at most (caps.ts): the rules' smallest max wins, so
// this caps the hit whatever else (another mod, the live rules) scales it.
import player from "longshot/player";
import input from "longshot/input";
import rules from "longshot/rules";
import ui from "longshot/ui";
import { navi, say } from "./say.ts";
import log from "longshot/log";
import type { Rule } from "longshot";
import { burnTick, cap, maxLifeNow } from "./caps.ts";

const THIEF = /^Enemy_MiddleBoss_GerudoThief/;
const THIEVES = ["Enemy_MiddleBoss_GerudoThief", "Enemy_MiddleBoss_GerudoThief_02", "Enemy_MiddleBoss_GerudoThief_03", "Enemy_MiddleBoss_GerudoThief_04"];
export const BURN = { ticks: 2, every: 40, floor: 4, minLife: 8, immune: 300 } as const;

let fortRules: Rule[] = [], here = "";
let burnLeft = 0, nextTick = -1, burnImmune = -1;
let veil: { update(e: ReturnType<typeof ui.h>): void; unmount(): void } | null = null, veilUntil = -1, veilReady = -1;

/** Fail open (the mod switched off): the thieves' rule off, no burn, no veil. */
export const stopFx = (): void => {
  for (const r of fortRules) { try { r.remove(); } catch { /* gone */ } }
  fortRules = []; burnLeft = 0; burnImmune = -1; here = "";
  try { veil?.unmount(); } catch { /* gone */ }
  veil = null; veilUntil = -1;
};

export const enterFx = (map: string, force = false): void => {
  if (map === here && !force) return;
  here = map;
  for (const r of fortRules) r.remove();
  fortRules = map.startsWith("GerudoFortress")   // GerudoFortress_Adult in game
    ? THIEVES.map((owner) => rules.damageTaken.add({ scale: 1.5, max: cap("mini"), where: { source: { owner } } })) : [];
  if (force) return;   // new caps only: a burn on goes on
  burnLeft = 0; burnImmune = -1;   // a new map: no burn carried over, none barred
  if (fortRules.length) log.info(`smartenemies: ${map}: thieves hit harder and burn`);
};

/** Link hurt: a thief's sword lights him; Shadow Link's hit darkens the screen. */
export const fxHurt = (sourceType: string | null, frame: number): void => {
  const life = player.state()?.life;
  if (sourceType && THIEF.test(sourceType) && (here.startsWith("GerudoFortress") || here === "GerudoTrainingGround") &&
      frame >= burnImmune && life != null && life > BURN.minLife && burnLeft === 0) {
    burnLeft = BURN.ticks; nextTick = frame + BURN.every; burnImmune = Infinity;   // immune from the burn's end (set there)
    navi("burn", here, "msg.burn");
    log.info("smartenemies: Link set alight");
  }
  if (sourceType === "Enemy_MiddleBoss_DarkLink" && frame >= veilReady) {
    veilUntil = frame + 180; veilReady = frame + 480;
    const el = ui.h(ui.Box, { style: { size: { width: "100%", height: "100%" }, background: "#000000c8" } });
    if (!veil) veil = ui.mount(el, { surface: "hud", region: "center", id: "dark", title: "Dark arrow" });
    else veil.update(el);
    say("shadow.dark", { speaker: "speaker.shadow", seconds: 3 });
    log.info("smartenemies: dark arrow: screen darkened");
  }
};

export const fxFrame = (frame: number): void => {
  if (veil && veilUntil >= 0 && frame >= veilUntil) { veil.unmount(); veil = null; veilUntil = -1; }
  if (burnLeft <= 0) return;
  const pad = input.pad.state();
  if (pad.connected && pad.buttons.a && Math.hypot(pad.left.x, pad.left.y) > 0.5) {
    burnLeft = 0; burnImmune = frame + BURN.immune; log.info("smartenemies: rolled the fire out"); return;
  }
  if (frame < nextTick) return;
  const life = player.state()?.life;
  if (life == null || life <= BURN.floor) { burnLeft = 0; burnImmune = frame + BURN.immune; return; }   // never heals, never below 1 heart
  player.set({ life: Math.max(BURN.floor, life - burnTick(maxLifeNow(), BURN.ticks)) });
  input.rumble({ strength: 0.5, seconds: 0.2 });
  burnLeft--; nextTick = frame + BURN.every;
  if (burnLeft === 0) burnImmune = frame + BURN.immune;   // 5 s after the last tick
};
