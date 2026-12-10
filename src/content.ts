// Smart Enemies' content module (runs once while the game starts): copies of the Lizalfos (and the Dodongo's Cavern
// Lizalfos) with their own behaviour tree, re-wired with the game's own nodes only, and the game's placements of them
// the mod has seen swapped to the copies.
//   - Cower (backing off scared) becomes its jump attack: it presses its advantage instead.
//   - Uproar (a taunt that leaves it open) becomes an attack; which one, and whether its basic attack becomes a jump
//     attack, follows the style the mod learned from the player (the `style` setting, written while playing).
// Only commands re-pointed at the tree's own nodes: an added node (a random selector) crashed the game in a test.
import content from "longshot/content";
import settings from "longshot/settings";
import log from "longshot/log";
import { KINDS, decodeStyle, parseSpots, remaps } from "./habits.ts";

const on = (() => { try { return settings.get("smart") !== false; } catch { return true; } })();

if (on) {
  const r = remaps(decodeStyle(settings.get("style")));
  for (const k of KINDS) {
    try {
      const t = content.tree({
        id: `${k.copy}Tree`,
        from: k.tree,
        patch: [
          { op: "root", command: "Cower", to: k.attacks.jump },
          { op: "root", command: "Uproar", to: k.attacks[r.uproar] },
          ...(r.basic === "jump" ? [{ op: "root", command: "BasicAttack", to: k.attacks.jump } as const] : []),
        ],
      });
      // ponytail: changeActor on Enemy_Lizalfos is refused by Longshot 4.1.0 ("ActorParam could not go into the
      // pack (its name)"), so a copy of the actor carries the tree and the game's placements are swapped to it.
      const a = content.actor({ id: k.copy, from: k.actor, components: { BSA: { ActionSlotMainAin: t } } });
      let n = 0;
      for (const [file, ids] of parseSpots(settings.get(k.spots))) {
        for (const placement of ids) { content.change({ file, placement, actor: a }); n++; }
      }
      log.info(`smartenemies: content: ${a} (taunt -> ${r.uproar} attack, basic attack -> ${r.basic}), ${n} placements swapped`);
    } catch (e) {
      log.warn(`smartenemies: content: ${k.actor} not changed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
