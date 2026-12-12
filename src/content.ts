// Smart Enemies' content module (runs once while the game starts): copies of the Lizalfos (and the Dodongo's Cavern
// Lizalfos) with their own behaviour tree, recomposed from the style the mod learned from the player (the `style`
// setting, written while playing; see `remaps` in habits.ts for the rules), and the game's placements of them the mod
// has seen swapped to the copies. Only commands re-pointed at the tree's own nodes: an added node (a random selector)
// crashed the game in a test. The game builds actors once, at start: a style learned now shapes the next start.
import content from "longshot/content";
import settings from "longshot/settings";
import log from "longshot/log";
import { DARK, KINDS, darkRemaps, decodeStyle, parseExtras, parseSpots, planExtras, remaps } from "./habits.ts";

const copies = new Map<string, string>();   // game actor -> its smart copy made below
const on = (() => { try { return settings.get("smart") !== false; } catch { return true; } })();

if (on) {
  const style = decodeStyle(settings.get("style"));
  const all = remaps(style);
  for (const k of KINDS) {
    const only: readonly string[] | null = k.only;
    const r = only ? all.filter((m) => only.includes(m.command)) : all;
    try {
      const t = content.tree({
        id: `${k.copy}Tree`,
        from: k.tree,
        patch: r.map((m) => ({ op: "root", command: m.command, to: k.nodes[m.to] }) as const),
      });
      // ponytail: changeActor on Enemy_Lizalfos is refused by Longshot 4.1.0 ("ActorParam could not go into the
      // pack (its name)"), so a copy of the actor carries the tree and the game's placements are swapped to it.
      const a = content.actor({ id: k.copy, from: k.actor, components: { BSA: { ActionSlotMainAin: t } } });
      copies.set(k.actor, a);
      let n = 0;
      for (const [file, ids] of parseSpots(settings.get(k.spots))) {
        for (const placement of ids) { content.change({ file, placement, actor: a }); n++; }
      }
      log.info(`smartenemies: content: ${a} (${r.map((m) => `${m.command}->${m.to} [${m.why}]`).join(" ")}), ${n} placements swapped`);
    } catch (e) {
      log.warn(`smartenemies: content: ${k.actor} not changed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

// Shadow Link's smart copy (spawned at his meetings, shadow.ts): always made, even with nothing learned (no re-points:
// the game's own Dark Link under another name), so the meetings need not know what was learned. Only with the
// experimental setting on (off by default).
if (on && (() => { try { const v: unknown = settings.get("smart_shadow"); return v === true || v === 1; } catch { return false; } })()) {
  const r = darkRemaps(decodeStyle(settings.get("style")));
  try {
    const t = content.tree({ id: `${DARK.copy}Tree`, from: DARK.tree, patch: r.map((m) => ({ op: "root", command: m.command, to: m.to }) as const) });
    const a = content.actor({ id: DARK.copy, from: DARK.actor, components: { BSA: { ActionSlotMainAin: t } } });
    log.info(`smartenemies: content: ${a} (${r.map((m) => `${m.command}->${m.to} [${m.why}]`).join(" ") || "nothing learned yet"})`);
  } catch (e) {
    log.warn(`smartenemies: content: ${DARK.actor} not copied (Shadow Link stays the game's own): ${e instanceof Error ? e.message : String(e)}`);
  }
}

// Skilled players (tier 1 or 2) meet 1 or 2 more of an open-field map's own enemies, placed beside them: placed as the
// game's own are, so they survive map changes, come back as the game's do and work in co-op.
if (on && (() => { try { return settings.get("scaling") !== false; } catch { return true; } })()) {
  const tier = decodeStyle(settings.get("style")).tier;
  const plan = planExtras(parseExtras(settings.get("extras")), tier);
  plan.forEach((e, i) => {
    try {
      content.place({ id: `extra${i}`, map: e.map, actor: e.actor, position: e.pos, age: e.age });
    } catch (err) {
      log.warn(`smartenemies: content: extra ${e.actor} in ${e.map} not placed: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  if (plan.length) log.info(`smartenemies: content: ${plan.length} extra enemies (tier ${tier}): ${plan.map((e) => `${e.actor}@${e.map}`).join(" ")}`);
}

// Gerudo Training Ground (Harder mini-dungeons): a smart miniboss beside each fighter spot seen (3 at most),
// tougher than its kind (life x2), whatever the tier.
if (on && (() => { try { const v: unknown = settings.get("mini"); return v !== false && v !== 0; } catch { return true; } })()) {
  const plan = planExtras(parseExtras(settings.get("gtg_extras")), 2, 0).slice(0, 3);
  plan.forEach((e, i) => {
    const actor = copies.get(e.actor) ?? e.actor;
    try {
      content.place({ id: `gtg${i}`, map: e.map, actor, position: e.pos, age: e.age });
    } catch (err) {
      log.warn(`smartenemies: content: GTG miniboss ${actor} not placed: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  if (plan.length) log.info(`smartenemies: content: ${plan.length} GTG minibosses: ${plan.map((e) => copies.get(e.actor) ?? e.actor).join(" ")}`);
}

// Temples: at tier 1 or 2, 1 or 2 enemies of another kind beside a room's own ground enemy (mixed rooms).
if (on && (() => { try { const v: unknown = settings.get("temples"); return v === true || v === 1; } catch { return false; } })()) {
  const tier = decodeStyle(settings.get("style")).tier;
  const plan = planExtras(parseExtras(settings.get("temple_extras")), tier, 0);   // spot already chosen beside it
  plan.forEach((e, i) => {
    try {
      // the smart copy where there is one: temple extras are the learned trees, not the game's own
      content.place({ id: `temple${i}`, map: e.map, actor: copies.get(e.actor) ?? e.actor, position: e.pos, age: e.age });
    } catch (err) {
      log.warn(`smartenemies: content: temple ${e.actor} in ${e.map} not placed: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  if (plan.length) log.info(`smartenemies: content: ${plan.length} temple enemies (tier ${tier}): ${plan.map((e) => `${copies.get(e.actor) ?? e.actor}@${e.map}`).join(" ")}`);
}
