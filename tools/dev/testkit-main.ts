// Test kit (never shipped): spawns enemies around Link once he is in play, then logs where they stand relative to
// him (distance, angle from his facing) once a second, so a run's log shows whether they spread and flank.
import { update } from "longshot/game";
import game from "longshot/game";
import player from "longshot/player";
import actors from "longshot/actors";
import log from "longshot/log";
import content from "longshot/content";
import world from "longshot/world";
import items from "longshot/items";
import input from "longshot/input";
import camera from "longshot/camera";

for (const m of ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly", "ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple", "BottomOfTheWell", "IceCavern", "GerudoTrainingGround", "InsideGanonCastle", "GerudoValley_Adult", "GerudoValley_Child", "DesertColossus_Adult", "Graveyard_Adult", "Graveyard_Child", "SacredForestMeadow_Adult", "LostWood_Child", "DeathMountainTrail_Child"])
  content.read.placements(m).then((l) => {
    const c = new Map<string, number>();
    for (const x of l ?? []) if (x.actor.startsWith("Enemy_")) c.set(x.actor, (c.get(x.actor) ?? 0) + 1);
    log.info(`testkit: dungeon ${m}: ${[...c].map(([k, v]) => `${k}x${v}`).join(" ")}`);
  }, (e) => log.warn(`testkit: dungeon ${m}: ${e}`));
for (const m of ["HyruleField", "LostWood", "SacredForestMeadow", "ZoraRiver", "GerudoValley", "DesertColossus", "HauntedWasteland", "DeathMountainTrail", "DeathMountainCrater", "Graveyard"])
  content.read.placements(m).then((l) => log.info(`testkit: placements ${m}: ${(l ?? []).filter((x) => /^Enemy_(Tektite|Peahat|Leever|Guay|Keese|Wolfos|Lizalfos)/.test(x.actor)).map((x) => `${x.actor}@${x.file.split("/").pop()}`).join(" ")}`), (e) => log.warn(`testkit: placements ${m}: ${e}`));
for (const a of ["Enemy_Wolfos", "Enemy_Moblin_Club", "Enemy_Moblin", "Enemy_Stalchild", "Enemy_ReDead", "Enemy_IronKnuckle_Silver"])
  content.read.component(a, "BSA").then((v) => log.info(`testkit: ${a} BSA ${JSON.stringify(v)}`), (e) => log.warn(`testkit: BSA ${a}: ${e}`));

import settings from "longshot/settings";
const KIND = String(settings.get("kind") || "fdelaesp/smartenemies:LizSmart");
// Place test: "x/y/z" moves Link there (no spawns), then the Tektites near him are logged and, later, hit to death.
const GOTO = String(settings.get("goto") || "").split("/").map(Number);
let gone = false, killed = false;
actors.died.on((e) => log.info(`testkit: died ${e.type} ${e.file} key=${e.key}`));
actors.spawned.on((e) => {   // arrow probe: every actor made while shooting (an ice arrow's own effect?)
  if (String(settings.get("mode")).startsWith("arrows") && spawnLog) log.info(`testkit: spawned-event ${e.type}/${(e as unknown as { file?: string }).file ?? ""} key=${e.key}`);
});
actors.damaged.on((e) => { if (e.type === "Player") log.info(`testkit: Link hit by ${e.sourceType} amount=${e.amount} life=${e.life} damage=${e.damageType}`); else log.info(`testkit: hit ${e.type} by source=${e.sourceType} owner=${e.ownerType} kind=${e.sourceKind} damage=${e.damageType} amount=${e.amount}`); });
let armed = false, targetSpawned = false;
let shootSub: { off(): void } | null = null;
const arrowsSeen = new Set<string>();
const arrowAt = new Map<string, { x: number; y: number; z: number }>();
let targetKey = "", holdTarget = 0;
const horseKeys: Record<string, string> = {};
const arrowFlags: string[] = [];
let lastFlags = "", lastRaw = "", padRoll = false, spawnLog = false;
// In Dodongo's Cavern: Link is put by the first smart miniboss Lizalfos placement, then enemies near him are logged.
let lizAt: [number, number, number] | null = null;
let moved = false;
let spawnedAt = -1;
let ready = 0;
let probed = "";
let nearTried = "";
let storyProbed = false;
let killedLink = false;
let nearAt: [number, number, number] | null = null;
let doors: { id: string; actor: string; pos: [number, number, number]; params?: unknown }[] = [];
let respawnPass = 0, voidAt = -1;
let glide: { a: [number, number, number]; b: [number, number, number]; t: number } | null = null;
let walkSub: { off(): void } | null = null;
let darkN = 0, darkA = false, darkWatch = 0, darkHome: { x: number; y: number; z: number; yaw: number } | null = null;   // mode=dark: jump attacks at Shadow Link, counted and watched 2 s

update.on((f) => {
  try {
    const st = game.state();
    if (st.mode !== "play" || !st.map) { ready = 0; return; }
    const p = player.state();
    if (!p?.position) return;
    ++ready;
    if (ready === 90 && !storyProbed) {               // story flags and items: what a mod can read (v0.5 probe)
      storyProbed = true;
      const ev = (n: string) => { try { return String(game.flags.evaluate(n)); } catch (e) { return `ERR ${e instanceof Error ? e.message : e}`; } };
      const held = (n: string) => { try { return String(items.held(n)); } catch (e) { return `ERR ${e instanceof Error ? e.message : e}`; } };
      const txt = (n: string) => { try { return JSON.stringify(game.flags.text(n)); } catch (e) { return `ERR ${e instanceof Error ? e.message : e}`; } };
      const flags = ["Get_StoneOfForest_IsCompleted_Exp", "Get_StoneOfFire_IsCompleted_Exp", "Get_StoneOfWater_IsCompleted_Exp",
        "DoorOfTime_IsCompleted_Exp", "SageOfForest_IsCompleted_Exp", "SageOfFire_IsCompleted_Exp", "SageOfWater_IsCompleted_Exp",
        "SageOfShadow_IsCompleted_Exp", "SageOfSpirit_IsCompleted_Exp", "Get_Epona_IsCompleted_Exp", "Epona_IsCompleted_Exp",
        "GanonCastle_IsAllBarrierClear", "GanonCastle_IsEnterBossRoom", "SubEvent_GetIceArrow_IsCompleted_Exp", "Meet_DekuTree_IsCompleted_Exp"];
      log.info(`testkit: flags ${flags.map((n) => `${n}=${ev(n)}`).join(" ")}`);
      const its = ["Item_Arrow_Ice", "Item_Arrow_Fire", "Item_Arrow_Normal", "Item_Range_Bow", "Pouch_Arrow_Ice", "Item_Sword_Biggoron",
        "Item_Sword_Giant", "Item_Sword_Kokiri", "Item_Mask_Truth", "Item_Melody_EponaSong", "Item_Ocarina_Time"];
      log.info(`testkit: items ${its.map((n) => `${n}=${held(n)}`).join(" ")}`);
      log.info(`testkit: equip ${["PlayerStatus.EquipWeapon", "PlayerStatus.EquipShield", "PlayerStatus.EquipArmor", "PlayerStatus.EquipHeadArmor"].map((n) => `${n}=${txt(n)}`).join(" ")} age=${game.state().age}`);
    }
    if (ready === 60 && probed !== st.map) {       // the map's enemies and doors, once a map (temple probe)
      probed = st.map;
      content.read.placements(st.map).then((l) => {
        const en = (l ?? []).filter((x) => /^Enemy_|Door|Shutter|Bars|Clear/i.test(x.actor));
        log.info(`testkit: probe ${st.map} ${en.length}: ${en.slice(0, 120).map((x) => `${x.actor}@${x.position.map((v) => v.toFixed(0)).join(",")}#${x.id}~${x.file.split("/").pop()}`).join(" ")}`);
      }, (e) => log.warn(`testkit: probe ${e}`));
    }
    const NEAR = String(settings.get("near") || "");
    if (NEAR && ready === 120 && !moved && nearTried !== st.map) {   // to a real placement of NEAR in this map (a room's own enemy)
      nearTried = st.map;
      content.read.placements(st.map).then((l) => {
        const hits = (l ?? []).filter((x) => x.actor.startsWith(NEAR));
        if (hits.length) moved = true;
        log.info(`testkit: near ${NEAR} in ${st.map}: ${hits.map((x) => `${x.actor} ${x.file.split("/").pop()}:${x.id}@${x.position.map((v) => v.toFixed(0))}`).join(" | ")}`);
        const pick = hits[Number(settings.get("pick") ?? 0) || 0] ?? hits[0];
        if (!pick) return;
        const link = actors.list({ type: "Player", limit: 1 })[0];
        nearAt = pick.position;
        doors = (l ?? []).filter((x) => /Door|Shutter|Bars/i.test(x.actor) && !/Frame|Surround|Pillar/.test(x.actor) &&
          Math.hypot(x.position[0] - pick.position[0], x.position[2] - pick.position[2]) < 30).map((x) => ({ id: x.id, actor: x.actor, pos: x.position, params: x.params }));
        if (settings.get("glide")) {   // walk in: from outside the nearest door to 4 m short of the enemy, a step a frame
          const d = doors.slice().sort((u, v) => Math.hypot(u.pos[0] - pick.position[0], u.pos[2] - pick.position[2]) - Math.hypot(v.pos[0] - pick.position[0], v.pos[2] - pick.position[2]))[Number(settings.get("door") ?? 0) || 0];
          const from = d ? d.pos : [pick.position[0] + 12, pick.position[1], pick.position[2]] as [number, number, number];
          let ux = from[0] - pick.position[0], uz = from[2] - pick.position[2]; const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
          glide = { a: [from[0] + ux * 6, from[1], from[2] + uz * 6], b: [pick.position[0] + ux * 4, pick.position[1], pick.position[2] + uz * 4], t: 0 };
          for (const x of doors) log.info(`testkit: door ${x.actor}#${x.id} params ${JSON.stringify(x.params).slice(0, 600)}`);
          if (d && settings.get("open")) {   // open it: every flag-like text in its params set to 1 (a switch a mod may write)
            const names = JSON.stringify(d.params ?? {}).match(/"[A-Za-z0-9_.]*(Flag|Switch|Clear|Open)[A-Za-z0-9_.]*"/g) ?? [];
            for (const q of new Set(names)) { const n = q.slice(1, -1); try { log.info(`testkit: set ${n}: ${game.flags.set(n, 1)}`); } catch (e) { log.info(`testkit: set ${n}: ${e instanceof Error ? e.message : e}`); } }
          }
          log.info(`testkit: walk in to ${pick.actor} via ${d ? d.actor : "no door"}: ${glide.a.map((v) => v.toFixed(1))} -> ${glide.b.map((v) => v.toFixed(1))}`);
        } else
        log.info(`testkit: Link to ${pick.actor}: ${link && actors.setPosition(link.actor, { x: pick.position[0] + 4, y: pick.position[1] + 1, z: pick.position[2] })}; doors ${doors.map((d) => `${d.actor}#${d.id}=${game.flags.placement(d.id)}`).join(" ")}`);
        spawnedAt = f.frame;
      }, (e) => log.warn(`testkit: near ${e}`));
    }
    if (glide && glide.t === 0) {   // put outside the door, then walk in with the stick (room events need Link's own steps)
      const link = actors.list({ type: "Player", limit: 1 })[0];
      if (link) actors.setPosition(link.actor, { x: glide.a[0], y: glide.a[1] + 0.6, z: glide.a[2] });
      glide.t = 1;
      let flip = 1, lastD = 1e9, at = 0;
      const g = glide;
      walkSub = input.pad.intercept((d) => {
        const q = player.state()?.position, c = camera.state();
        if (!q || !c || g.t > 600) { if (g.t > 600 && walkSub) { walkSub.off(); walkSub = null; } return; }
        g.t++;
        const dx = g.b[0] - q.x, dz = g.b[2] - q.z, dist = Math.hypot(dx, dz);
        if (dist < 1.5) { d.left.x = 0; d.left.y = 0; return; }
        if (g.t - at > 45) { if (dist > lastD + 0.3) flip = -flip; lastD = dist; at = g.t; }   // getting farther: turn the other way
        let fx = c.target.x - c.position.x, fz = c.target.z - c.position.z; const fn = Math.hypot(fx, fz) || 1; fx /= fn; fz /= fn;
        const ux = dx / dist, uz = dz / dist;
        d.left.y = ux * fx + uz * fz;
        d.left.x = flip * (ux * -fz + uz * fx);
        if (g.t % 30 < 3) d.buttons.a = true;   // open a door in the way
        if (g.t % 60 === 0) log.info(`testkit: walking dist=${dist.toFixed(1)} link=${[q.x, q.y, q.z].map((v) => v.toFixed(1))} flip=${flip}`);
      });
    }
    if (NEAR && nearAt && settings.get("die") && spawnedAt >= 0 && f.frame - spawnedAt === 1200 && !killedLink) {
      killedLink = true;
      log.info(`testkit: kill Link in ${st.map}: ${player.kill()}`);
    }
    if (killedLink && f.frame % 300 === 0) {
      const q = player.state()?.position;
      log.info(`testkit: after death: mode=${st.mode} map=${st.map} link=${q ? [q.x, q.y, q.z].map((v) => v.toFixed(0)) : "?"}`);
    }
    if (NEAR && nearAt && settings.get("clear") && spawnedAt >= 0 && f.frame - spawnedAt === 1800) {   // 30 s of fight, then clear the room
      const link = actors.list({ type: "Player", limit: 1 })[0];
      const foes = actors.list({ typePrefix: "Enemy_", near: { position: { x: nearAt[0], y: nearAt[1], z: nearAt[2] }, within: 25 }, limit: 16 });
      log.info(`testkit: clearing ${foes.map((e) => `${e.type}/${e.file}`).join(" ")}`);
      for (const e of foes) if (link) actors.damage(e.actor, 99, link.actor);
    }
    if (NEAR && nearAt && spawnedAt >= 0 && (f.frame - spawnedAt) % 600 === 0 && f.frame > spawnedAt)
      log.info(`testkit: doors ${doors.map((d) => { const a = actors.list({ near: { position: { x: d.pos[0], y: d.pos[1], z: d.pos[2] }, within: 1.5 }, nearest: true, limit: 1 })[0];
        return `${d.actor}=${a ? `${a.type}:${(actors.animation(a.actor) ?? [])[0]?.name ?? "-"}` : "gone"}`; }).join(" ")} link=${[p.position.x, p.position.z].map((v) => v.toFixed(0))}`);
    if (settings.get("mode") === "respawn" && st.map.startsWith("HyruleField") && ready === 200) {
      const link = actors.list({ type: "Player", limit: 1 })[0];
      log.info(`testkit: to the Tektites: ${link && actors.setPosition(link.actor, { x: -272, y: 131.8, z: 550 })}`);
    }
    if (settings.get("mode") === "respawn" && st.map.startsWith("HyruleField") && ready === 500) {
      // Map-return test: log the Tektites near the arrival; the first time, kill them and drop Link into the void
      // (a void-out reloads the map), so the second log shows what came back.
      const link = actors.list({ type: "Player", limit: 1 })[0];
      const t = actors.list({ typePrefix: "Enemy_Tektite", near: { position: p.position, within: 80 }, limit: 16 });
      log.info(`testkit: respawn pass ${respawnPass} tektites=${t.length} ${t.map((e) => `${e.file}@${e.position ? [e.position.x, e.position.z].map((v) => v.toFixed(1)) : "?"},life=${e.life}`).join(" | ")}`);
      if (respawnPass++ === 0 && link) {
        for (const e of t) actors.damage(e.actor, 99, link.actor);
      }
    }
    if (voidAt >= 0 && f.frame >= voidAt) {
      voidAt = -1;
      const link = actors.list({ type: "Player", limit: 1 })[0];
      log.info(`testkit: void-out: ${link && actors.setPosition(link.actor, { x: -272, y: -400, z: 550 })}`);
    }
    if (settings.get("mode") === "dark") {   // Link kept 2.5 m from Shadow Link facing him; each ZL+A (jump attack) logged, then his moves for 2 s
      const dl = actors.list({ typePrefix: "Enemy_MiddleBoss_DarkLink", limit: 1 })[0];
      const me = actors.list({ type: "Player", limit: 1 })[0];
      if (!dl?.position || !me) return;
      const dx = p.position.x - dl.position.x, dz = p.position.z - dl.position.z, d = Math.hypot(dx, dz);
      if (!darkHome) darkHome = { x: p.position.x, y: p.position.y, z: p.position.z, yaw: me.rotation?.yaw ?? 0 };   // where Link starts: open ground
      if (f.frame % 30 === 0 && darkWatch === 0 && (d > 3.5 || d < 1.5)) {   // Link home, Shadow Link 2.5 m ahead of him
        const h = darkHome, r = (h.yaw * Math.PI) / 180;
        actors.setPosition(me.actor, { x: h.x, y: h.y + 0.2, z: h.z });
        actors.setRotation(me.actor, { yaw: h.yaw, pitch: 0, roll: 0 });
        actors.setPosition(dl.actor, { x: h.x + Math.sin(r) * 2.5, y: h.y + 0.3, z: h.z + Math.cos(r) * 2.5 });
      }
      const pad = input.pad.state();
      const a = pad.buttons.a && pad.buttons.zl;
      const name = () => (actors.animation(dl.actor) ?? [])[0]?.name ?? "?";
      if (a && !darkA) { darkN++; darkWatch = 120; log.info(`testkit: dark try ${darkN} at ${d.toFixed(1)}m bhv=${String(dl.behaviour)} anim=${name()}`); }
      darkA = a;
      if (f.frame % 60 === 0) log.info(`testkit: dark sample ${d.toFixed(1)}m spd=${(dl.speed ?? 0).toFixed(1)} bhv=${String(dl.behaviour)} anim=${name()}`);
      if (darkWatch > 0) { if (darkWatch % 10 === 0) log.info(`testkit: dark watch ${darkN} ${d.toFixed(1)}m bhv=${String(dl.behaviour)} anim=${name()}`); darkWatch--; }
      return;
    }
    if (settings.get("mode") === "padlog") {   // the burn's roll check (A with the stick past half), as fx.ts reads it
      const pad = input.pad.state();
      const on = pad.connected && pad.buttons.a && Math.hypot(pad.left.x, pad.left.y) > 0.5;
      if (on && !padRoll) log.info(`testkit: roll seen (connected=${pad.connected} stick=${Math.hypot(pad.left.x, pad.left.y).toFixed(2)})`);
      padRoll = on;
      return;
    }
    if (settings.get("mode") === "horses" && p?.position) {   // Shadow Epona probe: which horse spawns, has life, takes damage
      const H = ["fdelaesp/smartenemies:ShadowEpona", "fdelaesp/smartenemies:ShadowEponaE", "Animal_Horse", "Animal_Epona_Adult"];
      if (ready === 300) H.forEach((h, i) => {
        const a = (i / H.length) * Math.PI * 2;
        actors.spawn({ type: h, position: { x: p.position!.x + Math.sin(a) * 8, y: p.position!.y + 0.5, z: p.position!.z + Math.cos(a) * 8 } })
          .then((k) => { horseKeys[h] = String(k); log.info(`testkit: horse ${h} spawned ${k}`); }, (e) => log.info(`testkit: horse ${h} failed ${e}`));
      });
      const find = (k: string) => actors.list({ near: { position: p.position!, within: 80 }, limit: 200 }).find((x) => x.key === k);
      if (ready === 420 || ready === 900) for (const [h, k] of Object.entries(horseKeys)) {
        const x = find(k);
        log.info(`testkit: horse ${h} at ${ready}: ${x ? `life=${x.life}/${x.maxLife} visible=${x.visible} ground=${x.onGround} pos=${x.position && [x.position.x, x.position.y, x.position.z].map((v) => v.toFixed(1))}` : "gone"}`);
      }
      if (ready === 480) {
        const link = actors.list({ type: "Player", limit: 1 })[0];
        for (const [h, k] of Object.entries(horseKeys)) { const x = find(k); if (x && link) log.info(`testkit: horse ${h} damage 4: ${actors.damage(x.actor, 4, link.actor)}`); }
      }
      if (ready === 500) for (const h of ["Animal_Horse", "Animal_Epona_Adult"]) { const x = horseKeys[h] && find(horseKeys[h]); if (x) log.info(`testkit: horse ${h} setLife ${h === "Animal_Horse" ? 100 : 0}: ${actors.setLife(x.actor, h === "Animal_Horse" ? 100 : 0)}`); }
      if (ready === 540) for (const [h, k] of Object.entries(horseKeys)) { const x = find(k); log.info(`testkit: horse ${h} after damage: ${x ? `life=${x.life}/${x.maxLife} alive=${actors.alive(x.actor)}` : "gone"}`); }
      return;
    }
    if (String(settings.get("mode")).startsWith("arrows")) {
      const seen = actors.list({ near: { position: p.position, within: 40 }, limit: 60 }).filter((x) => /Arrow/i.test(x.type));
      if (f.frame % 10 === 0) for (const x of actors.list({ near: { position: p.position, within: 25 }, limit: 120 }))
        if (!arrowsSeen.has("t:" + x.type)) { arrowsSeen.add("t:" + x.type); if (ready > 600) log.info(`testkit: new actor type ${x.type}/${x.file}`); }
      for (const x of seen) { if (!x.position) continue;   // the target put 2.5 m ahead of each new arrow, on its line, so every kind lands a hit
        const was = arrowAt.get(x.key);
        if (was && !arrowAt.has(x.key + "!") && targetKey) {
          const q = x.position; const dx = q.x - was.x, dy = q.y - was.y, dz = q.z - was.z, n = Math.hypot(dx, dy, dz);
          if (n > 0.05 && settings.get("padshoot")) {
            arrowAt.set(x.key + "!", was);
            const t = actors.list({ near: { position: q, within: 60 }, limit: 120 }).find((a) => a.key === targetKey);
            holdTarget = f.frame + 40;
            if (t) log.info(`testkit: target onto arrow ${x.key}: ${actors.setPosition(t.actor, { x: q.x + dx / n * 2.5, y: q.y + dy / n * 2.5 - 0.8, z: q.z + dz / n * 2.5 })}`);
          }
        }
        arrowAt.set(x.key, { x: x.position.x, y: x.position.y, z: x.position.z });
      }
      for (const x of seen) if (!arrowsSeen.has(x.key)) { arrowsSeen.add(x.key); log.info(`testkit: arrow actor ${x.type}/${x.file} key=${x.key} at=${JSON.stringify(x.position)} target=${targetKey} found=${!!actors.list({ near: { position: p.position, within: 60 }, limit: 120 }).find((a) => a.key === targetKey)}`); }
    }
    if (String(settings.get("mode")).startsWith("arrows")) {   // arrow probe: bow, three arrow kinds, a target
      if (ready === 200 && !armed) {
        armed = true;
        for (const [it, n] of [["Item_Range_Bow", 1], ["Item_Arrow_Fire", 1], ["Item_Arrow_Ice", 1], ["Item_Quiver_Large", 1], ["Pouch_Arrow_Normal", 1], ["Obj_ArrowBundle_Large", 1], ["TBox_ArrowBundle_Large", 1], ["Shop_ArrowBundle_03", 1], ["Obj_MagicJar_Large", 1], ["Obj_MagicJar_Large", 1]] as [string, number][])
          items.grant(it, { count: n } as never).then((r) => log.info(`testkit: grant ${it}: ${JSON.stringify(r)}`), (e) => log.info(`testkit: grant ${it}: ${e}`));
      }
      if (ready > 400) {   // keep the target 5 m ahead of the camera, in every arrow's path; a new one if it is gone
        const c = camera.state();
        const t = targetKey ? actors.list({ near: { position: p.position, within: 80 }, limit: 150 }).find((a) => a.key === targetKey) : undefined;
        if (c && t && f.frame > holdTarget) {
          let fx = c.target.x - c.position.x, fz = c.target.z - c.position.z; const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
          actors.setPosition(t.actor, { x: p.position.x + fx * 3, y: p.position.y, z: p.position.z + fz * 3 });
        } else if (!t && ready % 120 === 0 && targetSpawned) { targetSpawned = false; log.info(`testkit: target ${targetKey} gone`); }
      }
      if (ready >= 400 && ready % 120 === 40 && !targetSpawned) { targetSpawned = true;
        const c = camera.state(); let fx = 0, fz = 1;
        if (c) { fx = c.target.x - c.position.x; fz = c.target.z - c.position.z; const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n; }
        actors.spawn({ type: settings.get("mode") === "arrows-horse" ? "Animal_Horse" : "Enemy_Lizalfos", position: { x: p.position.x + fx * 6, y: p.position.y + 0.5, z: p.position.z + fz * 6 } })
          .then((k) => { targetKey = String(k); log.info(`testkit: target ${k}`); }, (e) => log.warn(`testkit: target failed ${e}`));
      }
      if (ready === 700 && !shootSub && settings.get("padshoot")) {   // the bow button held 1.5 s and let go, three times, from the mod's own pad filter
        let t = 0;
        const order = ["x", "y", "r", "zr", "l"] as const;
        let last = -1;
        shootSub = input.pad.intercept((d) => {
          t++; const i = Math.floor(t / 300); const k = t % 100;
          if (i >= order.length) { shootSub?.off(); return; }
          if (i !== last) { last = i; log.info(`testkit: try ${order[i]} arrows=${items.held("Item_Arrow_Normal")}`); }
          (d.buttons as unknown as Record<string, boolean>)[order[i]] = k > 5 && k < 70;
        });
      }
      if (ready === 600) spawnLog = true;
      if (ready === 250) {   // which arrow is chosen: candidate flag names, tried once (has), then watched
        const pre = ["PlayerStatus.", "PlayerStatus.Equip", "PlayerStatus.Select", "PlayerStatus.Selected", "PlayerStatus.Current", "PlayerStatus.Use", "Player.", ""];
        const mid = ["Arrow", "ArrowType", "ArrowKind", "Arrows", "Bow", "BowArrow", "BowType", "Item", "ItemX", "ItemY", "ItemR", "ItemZR", "Item0", "Item1", "Item2", "Items", "ItemButton", "ButtonItem", "ButtonX", "XButton", "QuickSelect", "QuickSelectItem", "QuickItem", "ActionItem", "SubWeapon", "RangeWeapon", "Magic", "MagicPoint", "MagicPower", "MaxMagic", "MagicMax", "Mp"];
        arrowFlags.push("PlayerStatus.EquipWeapon");   // control: a known text flag
        for (const p0 of pre) for (const m of mid) {
          const n = p0 + m;
          for (const f of [() => game.flags.has(n) || null, () => game.flags.text(n), () => game.flags.enumValue(n), () => game.flags.evaluate(n)]) {
            try { if (f() !== null) { arrowFlags.push(n); break; } } catch { /* not this kind */ }
          }
        }
        log.info(`testkit: flag names found: ${arrowFlags.join(" ") || "none"}`);
      }
      if (ready > 250 && ready % 60 === 0 && arrowFlags.length) {
        const k = (f: () => unknown): string => { try { return JSON.stringify(f()); } catch (e) { return `!${e instanceof Error ? e.name : "err"}`; } };
        const n = "PlayerStatus.EquipArrow";
        const raw = `text=${k(() => game.flags.text(n))} enum=${k(() => game.flags.enumValue(n))} enums=${k(() => game.flags.enumValues(n))} get=${k(() => game.flags.get(n))} eval=${k(() => game.flags.evaluate(n))}`;
        if (raw !== lastRaw) { lastRaw = raw; log.info(`testkit: EquipArrow ${raw}`); }
        const v = arrowFlags.map((n) => { let x: unknown = null; for (const f of [() => game.flags.text(n), () => game.flags.enumValue(n), () => game.flags.get(n), () => game.flags.evaluate(n)]) { try { x = f(); if (x !== null) break; } catch { /* other kind */ } } return `${n}=${String(x)}`; }).join(" ");
        if (v !== lastFlags) { lastFlags = v; log.info(`testkit: flags ${v}`); }
      }
      if (ready % 120 === 0) log.info(`testkit: held ${["Item_Range_Bow", "Item_Arrow_Normal", "Item_Arrow_Fire", "Item_Arrow_Ice", "Pouch_Arrow_Normal", "Obj_ArrowBundle_Large"].map((n) => { try { return `${n}=${items.held(n)}`; } catch { return `${n}=?`; } }).join(" ")} projectiles ${actors.list({ near: { position: p.position, within: 30 }, limit: 40 }).filter((x) => /Arrow/i.test(x.type)).map((x) => `${x.type}/${x.file}`).join(" ")}`);
      return;
    }
    if (settings.get("mode") === "respawn") return;
    if (String(settings.get("mode")).startsWith("nemesis")) {   // nemesis: Link wins; nemesis-lose: Rhasgar wins      // no spawns: hit the Lizalfos near Link (Rhasgar) until it falls
      if (settings.get("goto") === "auto" && !gone && ready > 200 && st.map.startsWith("HyruleField")) {
        gone = true;                                   // dry ground 30 m from the arrival, away from the map's exit
        const at = p.position;
        (async () => {
          for (const d of [30, 25, 20]) for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4, x = at.x + Math.sin(a) * d, z = at.z + Math.cos(a) * d;
            const g = await world.ray({ x, y: at.y + 15, z }, { x, y: at.y - 15, z });
            if (g?.hit && g.kind === "ground" && Math.abs(g.position.y - at.y) < 2) {
              const link = actors.list({ type: "Player", limit: 1 })[0];
              log.info(`testkit: Link to dry ${x.toFixed(1)},${g.position.y.toFixed(1)},${z.toFixed(1)}: ${link && actors.setPosition(link.actor, { x, y: g.position.y + 1, z })}`);
              return;
            }
          }
          log.info("testkit: no dry ground found");
        })().catch((e) => log.warn(`testkit: goto ${e}`));
      }
      if (GOTO.length === 3 && GOTO.every(Number.isFinite) && !gone && ready > 200 && st.map.startsWith("HyruleField")) {
        gone = true;
        const link = actors.list({ type: "Player", limit: 1 })[0];
        log.info(`testkit: Link to ${GOTO}: ${link && actors.setPosition(link.actor, { x: GOTO[0], y: GOTO[1] + 1, z: GOTO[2] })}`);
      }
      if (ready > 900 && f.frame % 120 === 0) {
        const link = actors.list({ type: "Player", limit: 1 })[0];
        const liz = actors.list({ file: "Enemy_M184bc458_Rhasgar", limit: 1 })[0];
        log.info(`testkit: nemesis near=${liz ? `${liz.type}/${liz.file} key=${liz.key} life=${liz.life}/${liz.maxLife} bhv=${String(liz.behaviour)}` : "none"} link life=${p.life} rupees=${p.rupees}`);
        if (liz && link && settings.get("mode") === "nemesis-lose") log.info(`testkit: Link takes 99: ${actors.damage(link.actor, 99, liz.actor)}`);
        else if (liz && link) actors.damage(liz.actor, 8, link.actor);
      }
      return;
    }
    if (GOTO.length === 3 && GOTO.every(Number.isFinite) && st.map.startsWith("HyruleField")) {
      const link = actors.list({ type: "Player", limit: 1 })[0];
      if (!gone && ready > 200 && link) {
        gone = true;
        log.info(`testkit: Link to ${GOTO}: ${actors.setPosition(link.actor, { x: GOTO[0], y: GOTO[1] + 1, z: GOTO[2] })}`);
      }
      if (gone && f.frame % 120 === 0) {
        const t = actors.list({ typePrefix: "Enemy_Tektite", near: { position: p.position, within: 40 }, limit: 8 });
        log.info(`testkit: link=${[p.position.x, p.position.y, p.position.z].map((v) => v.toFixed(1))} tektites ${t.map((e) => `${e.file}@${e.position ? [e.position.x, e.position.y, e.position.z].map((v) => v.toFixed(1)) : "?"},life=${e.life},bhv=${String(e.behaviour)}`).join(" | ")}`);
        if (!killed && ready > 1500 && t.length) {
          killed = true;
          for (const e of t) log.info(`testkit: hit ${e.file}: ${actors.damage(e.actor, 99, link!.actor)}`);
        }
      }
      return;
    }
    if (ready === 300 && spawnedAt < 0 && (st.map.startsWith("HyruleField") || settings.get("mode") === "here" || settings.get("mode") === "far")) {          // 5 s of play, then three enemies at 6 m, 120 degrees apart
      spawnedAt = f.frame;
      if (settings.get("mode") === "here") for (let i = 0; i < 5; i++)   // more hearts: a thief's hit must not end the burn test
        items.grant("Obj_Heart_Container").then((r) => log.info(`testkit: heart container ${JSON.stringify(r)} maxLife=${player.state()?.maxLife}`), (e) => log.info(`testkit: heart container: ${e}`));
      const R = settings.get("mode") === "far" ? 14 : 6;   // a spear Moblin charges from afar
      const kinds = KIND.includes("+") ? KIND.split("+").map((k) => k.includes(":") || k.startsWith("Enemy_") ? k : `fdelaesp/smartenemies:${k}`) : [KIND, KIND, KIND];
      for (let i = 0; i < kinds.length; i++) {          // "A+B+C": one of each, around Link
        const a = (i * 2 * Math.PI) / kinds.length + 0.3;
        actors.spawn({ type: kinds[i], position: { x: p.position.x + Math.sin(a) * R, y: p.position.y + 0.5, z: p.position.z + Math.cos(a) * R } })
          .then((k) => log.info(`testkit: spawned ${k}`), (e) => log.warn(`testkit: spawn failed ${e}`));
      }
    }
    if (st.map === "DodongoCavern" && ready === 120 && !lizAt) {
      content.read.placements("DodongoCavern", { actor: "Enemy_M0ff06b13_MidLizSmart" }).then((l) => {
        log.info(`testkit: smart placements ${JSON.stringify(l?.map((x) => x.position))}`);
        if (l?.length) lizAt = l[0].position;
      }, (e) => log.warn(`testkit: placements ${e}`));
    }
    if (lizAt && !moved && ready > 200) {
      moved = true;
      const link = actors.list({ type: "Player", limit: 1 })[0];
      const ok = link && actors.setPosition(link.actor, { x: lizAt[0] + 4, y: lizAt[1] + 0.5, z: lizAt[2] });
      log.info(`testkit: Link to ${JSON.stringify(lizAt)}: ${ok}`);
      spawnedAt = f.frame;
    }
    if (spawnedAt >= 0 && (f.frame - spawnedAt) % 60 === 0) {
      const link = actors.list({ type: "Player", limit: 1 })[0];
      const yaw = link?.rotation?.yaw ?? 0;
      const foes = actors.list({ typePrefix: "Enemy_", near: { position: p.position, within: 30 }, nearest: true, limit: 8 });
      const parts = foes.map((e) => {
        if (!e.position) return "?";
        const dx = e.position.x - p.position!.x, dz = e.position.z - p.position!.z;
        let ang = (Math.atan2(dx, dz) * 180) / Math.PI - yaw;
        ang = ((ang + 540) % 360) - 180;
        return `${e.type}:${Math.hypot(dx, dz).toFixed(1)}m@${ang.toFixed(0)}deg,life=${e.life},ground=${e.onGround},spd=${(e.speed ?? 0).toFixed(1)},bhv=${String(e.behaviour)},anim=${(actors.animation(e.actor) ?? []).slice(0, 2).map((s) => JSON.stringify(s)).join("/")}`;
      });
      log.info(`testkit: f=${f.frame} n=${foes.length} ${parts.join(" | ")}`);
      if (f.frame - spawnedAt >= 900 && f.frame - spawnedAt < 960 && link)   // 15 s in: a 1-point hit on each wakes sleepers
        for (const e of foes) log.info(`testkit: poke ${e.type}: ${actors.damage(e.actor, 1, link.actor)}`);
    }
  } catch (e) {
    log.warn(`testkit: ${e}`);
  }
});
