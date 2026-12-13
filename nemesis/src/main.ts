// Smart Enemies: Nemesis. Three nemeses hunt Link (src/logic.ts KINDS): Rhasgar the Scaled (a Lizalfos), Gorrak the
// Club (a club Moblin) and Vessa the Blade (a Gerudo thief, in the Gerudo lands only), each with its own level.
// "Every new place" (0.6.0, on by default): one comes 10 s after each map change, not a reload of the same map, at
// most once every 90 s, never in a boss room, picked among the kinds that fit the map (pickKind). Off: the 0.5 way,
// Rhasgar alone in the open field, every few maps and kills, on a 35% roll. Either way it shows up 7 m from Link,
// on ground Link can see.
// Each win makes that one tougher and pays (rupees the first time in a map, a full heal, 300 s of lighter hits); each
// loss makes it weaker and keeps it out of that map. Co-op (Squadala): run this mod in one game only, its spawns
// are not shared.
//
// ponytail: a copy keeps its base enemy's type, so its damage rules apply to every enemy of that type while it
// lives; pickKind skips a kind whose base enemy the map already has.
import mods from "longshot/mods";
import { update } from "longshot/game";
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import world from "longshot/world";
import rules from "longshot/rules";
import storage from "longshot/storage";
import settings from "longshot/settings";
import ui from "longshot/ui";
import log from "longshot/log";
import type { Rule } from "longshot";
import { COOLDOWN_S, type Kind, KINDS, type Pack, fromStoredPack, isField, loss, pickKind, shouldAppear, toughness, win } from "./logic.ts";

const KEY = "nemesis.v1";          // 0.5: Rhasgar's record alone (read once, to carry his level over)
const KEY2 = "nemesis.v2";         // 0.6: every kind's record
const AWAY = 40;            // metres: Link this far for LEAVE_AFTER seconds and he leaves
const LEAVE_AFTER = 180;
const BUFF_SECONDS = 300;

let pack: Pack = fromStoredPack(null, null);
let cur: Kind = KINDS[0];          // the one out, or the last one out (the bar shows it)
let lastAt = -1e9;                 // frame of the last appearance (the cooldown)
let key: string | null = null;     // his actor's key while he is out
let map = "";
let lastEntered = "";              // the last map a nemesis could come to: a reload of it (void-out, warp) is not a new place
let awaySince = -1;
let missing = 0;
let corpse: string | null = null, corpseAt = -1;
let place: { x: number; y: number; z: number } | null = null;
let spawnAt = -1;                  // frame to try the spawn at (a few seconds after the map loads)
let live: Rule[] = [];
let buff: Rule | null = null;
let buffUntil = -1;
let frame = 0;

const opt = (id: "on" | "force" | "every"): boolean => {   // a toggle may come as true or 1 (LONGSHOT_SET)
  try { const v: unknown = settings.get(id); return v === true || v === 1 || v === "1"; } catch { return false; }
};
// His bar (bottom right): his level out of 10, and while he is out, his life. Redrawn only when they change.
let barCanvas: ReturnType<typeof ui.createCanvas> | null = null, barShown = "";
const drawBar = (life: number | null): void => {
  const n = pack[cur.id];
  const k = `${cur.id}:${n.level}:${life == null ? "-" : life.toFixed(2)}`;
  if (k === barShown) return;
  if (!barCanvas) {
    barCanvas = ui.createCanvas();
    ui.mount(ui.h(ui.Canvas, { canvas: barCanvas, style: { size: { width: 260, height: 34 } } }),
      { surface: "hud", region: "bottom-right", id: "nemesis", title: "Nemesis level" });
  }
  barShown = k;
  barCanvas.redraw((d) => {
    d.rect({ x: 0, y: 14, w: 260, h: 14, radius: 6, fill: "#0a0a14d9" });
    d.rect({ x: 2, y: 16, w: 256 * Math.min(1, n.level / 10), h: 10, radius: 3, fill: "#8040c0" });
    if (life != null) d.rect({ x: 2, y: 24, w: 256 * life, h: 2, fill: "#e03030" });
    d.text(`${cur.name.split(" ")[0]} Lv ${n.level + 1}${life != null ? "  ·  hunting you" : ""}`, { x: 258, y: 0, align: "end", size: 20, font: "game", color: "#ffffff", shadow: "#000000" });
  });
};

const load = (): void => { pack = fromStoredPack(storage.save.get(KEY2), storage.save.get(KEY)); };
const save = (): void => { if (storage.save.slot() !== null) storage.save.set(KEY2, pack); };

const clearRules = (): void => { for (const r of live) r.remove(); live = []; };

const leave = (why: string): void => {
  if (key) actors.remove(key);
  key = null;
  awaySince = -1;
  clearRules();
  log.info(`nemesis: ${cur.id} leaves (${why}), level ${pack[cur.id].level}`);
};

const trySpawn = async (): Promise<void> => {
  const p = player.state();
  const link = actors.list({ type: "Player", limit: 1 })[0];
  if (!p?.position || !link) return;
  const yaw = ((link.rotation?.yaw ?? 0) * Math.PI) / 180;
  const seenKinds: string[] = [];
  for (const turn of [0, 45, -45, 90, -90, 135, -135, 180]) {   // ahead of Link first, then round to behind
    const a = yaw + (turn * Math.PI) / 180;
    const x = p.position.x + Math.sin(a) * 7, z = p.position.z + Math.cos(a) * 7;
    const ground = await world.ray({ x, y: p.position.y + 4, z }, { x, y: p.position.y - 8, z });
    seenKinds.push(String(ground?.kind ?? "none"));
    if (!ground?.hit || ground.kind !== "ground") continue;   // not water (he drowns), not a rock or a crate
    const eye = { x: p.position.x, y: p.position.y + 1.2, z: p.position.z };
    const seen = await world.ray(eye, { x, y: ground.position.y + 1, z });
    if (seen?.hit && seen.distance < 6.5) continue;   // a wall or a rock between them
    place = { x, y: ground.position.y + 0.3, z };   // spawned from update, not from this ray's callback
    return;
  }
  log.info(`nemesis: no open ground near Link in ${map} (${seenKinds.join(",")}): not this time`);
};

// ponytail: "does the map have this enemy already" is read from the live actor list (anywhere loaded), not the map's
// placements: 10 s in, the map's own enemies are out; one far off and not loaded yet is missed (its hits then get the
// nemesis' scale while it lives, under Smart Enemies' caps).
const has = (base: string): boolean => { try { return actors.list({ type: base, limit: 1 }).length > 0; } catch { return true; } };

const spawnHim = async (pos: { x: number; y: number; z: number }): Promise<void> => {
  const k = opt("every") ? pickKind(pack, map, has, Math.random()) : KINDS[0];
  if (!k) { log.info(`nemesis: ${map}: no kind fits (boss room, all won here, or their enemies live here)`); return; }
  const n = pack[k.id];
  const t = toughness(n.level);
  const taken = t.taken * k.taken, dealt = t.dealt * k.dealt;
  live = [
    rules.damageDealt.add({ scale: taken, where: { target: k.base, sourceKind: "player" } }),
    rules.damageTaken.add({ scale: dealt, where: { source: { owner: k.base } } }),
  ];
  key = await actors.spawn({ type: `fdelaesp/nemesis:${k.id}`, position: pos });
  if (!key) { clearRules(); log.info(`nemesis: ${k.id} could not be made in ${map}`); return; }
  cur = k;
  lastAt = frame;
  pack = { ...pack, [k.id]: { ...n, mapsSince: 0, killsSince: 0 } };
  save();
  ui.notify(n.level ? `${k.name} is back (level ${n.level + 1})` : `${k.name} has found you`, { seconds: 5 });
  if (k.id === "Rhasgar") try { mods.emit("level", n.level); } catch { /* no listener needed */ }   // Smart Enemies scales his items by it
  log.info(`nemesis: ${k.id} appears in ${map} at level ${n.level} (key ${key}, taken x${taken.toFixed(2)}, dealt x${dealt.toFixed(2)})`);
};

storage.save.loaded.on(() => load());
load();

// ponytail: the map is read once a second, not from mapLoaded: that event missed a teleported arrival in testing.
const entered = (next: string): void => {
  if (key) leave("map changed");
  map = next;
  if (!opt("on")) return;
  let go: boolean;
  if (opt("every")) { go = opt("force") || (next !== lastEntered && frame - lastAt >= COOLDOWN_S * 60); lastEntered = next; }   // which kind: at the spawn (pickKind)
  else {
    if (!isField(map)) return;
    const r0 = pack.Rhasgar;
    pack = { ...pack, Rhasgar: { ...r0, mapsSince: r0.mapsSince + 1 } };
    go = shouldAppear(pack.Rhasgar, map, Math.random(), opt("force"));
  }
  log.info(`nemesis: ${map}: ${go ? "one comes" : "not now"} (every ${opt("every")}, ${Math.round((frame - lastAt) / 60)} s since the last)`);
  if (go) spawnAt = frame + 600;   // 10 s in: a spawn while an arrival event still holds play is removed with it
};

actors.damaged.on((e) => {
  if (e.sourceKind !== "player" || e.life !== 0 || e.type === "Player") return;
  if (key && e.key === key) {        // decided here, not in died: damaged comes after died
    const st = player.state();
    const r = win(pack[cur.id], map, st?.rupees ?? 0, st?.maxRupees ?? 99);
    pack = { ...pack, [cur.id]: r.next };
    save();
    player.set({ rupees: r.rupees, ...(st?.maxLife ? { life: st.maxLife } : {}) });
    buff?.remove();
    buff = rules.damageTaken.add({ scale: 0.75 });
    buffUntil = frame + BUFF_SECONDS * 60;
    const who = cur.name.split(" ")[0];
    ui.notify(r.paid ? `${who} falls: rupees, full health, and hits hurt less for a while`
      : `${who} falls again: full health, and hits hurt less for a while`, { seconds: 5 });
    log.info(`nemesis: ${cur.id} beaten in ${map}: level now ${r.next.level}, paid ${r.paid}`);
    if (opt("force")) spawnAt = frame + 1200;   // the test toggle: he comes back 20 s later, a level up
    corpse = key;                     // his death plays, then he is taken away (a beaten spawn stays listed)
    corpseAt = frame + 300;
    key = null;
    clearRules();
  } else if (!key) {
    const r0 = pack.Rhasgar;
    pack = { ...pack, Rhasgar: { ...r0, killsSince: r0.killsSince + 1 } };
  }
});

actors.died.on(() => {
  if (!key) return;
  pack = { ...pack, [cur.id]: loss(pack[cur.id], map) };
  save();
  leave("Link fell");
}, { type: "Player" });

update.on((f) => {
  frame = f.frame;
  if (buff && frame >= buffUntil) { buff.remove(); buff = null; }
  if (corpse && frame >= corpseAt) { actors.remove(corpse); corpse = null; }
  if (frame % 60 === 0) {
    const st = game.state();
    if (st.loading) { map = ""; spawnAt = -1; }      // a reload of the same map takes spawned actors with it
    else if (st.mode === "play" && st.map && st.map !== map) entered(st.map);
  }
  if (place && !key && game.state().mode === "play") {
    const pos = place;
    place = null;
    spawnHim(pos).catch((e) => log.warn(`nemesis: spawn failed: ${e instanceof Error ? e.message : String(e)}`));
  }
  if (spawnAt >= 0 && frame >= spawnAt) {
    if (game.state().mode !== "play") { spawnAt = frame + 60; return; }   // a menu or an event: try again in 1 s
    spawnAt = -1;
    if (!key) trySpawn().catch((e) => log.warn(`nemesis: spawn failed: ${e instanceof Error ? e.message : String(e)}`));
  }
  if (frame % 60 === 0 && opt("on")) {
    const him = key ? actors.list({ key, limit: 1 })[0] : undefined;
    try { drawBar(him?.life != null && him.maxLife ? him.life / him.maxLife : null); } catch (e) { log.warn(`nemesis: bar: ${e instanceof Error ? e.message : String(e)}`); }
  }
  if (!key || frame % 60 !== 0) return;
  const me = actors.list({ key, limit: 1 })[0];
  const p = player.state();
  if (!me) {                                           // a fresh spawn may not be listed yet: 3 misses in a row
    if (++missing < 3) return;
    log.info(`nemesis: ${cur.id} is gone (not by Link's hand)`);
    key = null; missing = 0; clearRules(); return;
  }
  missing = 0;
  if (me.position && p?.position && Math.hypot(me.position.x - p.position.x, me.position.z - p.position.z) > AWAY) {
    if (awaySince < 0) awaySince = frame;
    else if (frame - awaySince > LEAVE_AFTER * 60) leave("Link ran off");
  } else awaySince = -1;
});

// A load (even of the same map: a warp, a void-out) takes spawned actors with it: then the map counts as entered
// again once play is back, so he can return. ponytail: the 1 s map poll alone missed such short reloads.
actors.removed.on((e) => {
  if (!key || e.key !== key) return;
  const st = game.state();
  log.info(`nemesis: ${cur.id} removed (mode ${st.mode}, loading ${st.loading})`);
  key = null;
  missing = 0;
  clearRules();
  if (st.loading || st.mode !== "play") map = "";
});

log.info("nemesis: on");
