// 0.8.0 drops and preparation: an ordinary enemy that dies may leave what Link needs (a heart when he is low,
// ammo he owns and is short of, rupees; a rare fairy from a tough one). Coming into a dungeon prepared (a filled
// bottle, ammo at half or more) makes those drops likelier there, and Navi says so; coming in with an empty bottle
// gets a hint about potions. All on top of the game's own drops; anything that fails is off for the session.
import actors from "longshot/actors";
import type { Actor } from "longshot";
import items from "longshot/items";
import player from "longshot/player";
import log from "longshot/log";
import { placeNear } from "./place.ts";

export type Ammo = { have: number; max: number };
export type Need = { life: number; maxLife: number; arrows: Ammo | null; bombs: Ammo | null; seeds: Ammo | null };

export const TOUGH = /^Enemy_(IronKnuckle|Stalfos|Lizalfos|Dinolfos|ReDead|Gibdo|Moblin|Darknut|Wolfos_White|LikeLike|Dodongo|Freezard|MiddleBoss)/;
/** No drops from these (swarms, or the game's own setups): farming them would be free. */
export const SKIP = /^Enemy_(Keese|Skulltula|Deku_Baba|DekuBaba|Octorok|Tektite|Guay|Leever|Bubble|Torch|Spike|Beamos|Armos|Shabom|Anubis|Peahat_Larva)/;
const short = (a: Ammo | null): boolean => a !== null && a.max > 0 && a.have < a.max / 2;

/** What a dead enemy leaves (an actor name), or null. `r` in [0,1). Pure: tested. */
export const pickDrop = (enemy: string, n: Need, r: number, prepared: boolean): string | null => {
  if (!enemy.startsWith("Enemy_") || SKIP.test(enemy) || /^Enemy_M[0-9a-f]{6,}_/.test(enemy)) return null;   // nemesis copies have their own rewards
  const boost = prepared ? 1.3 : 1;
  const tough = TOUGH.test(enemy);
  let p = 0;
  const take = (chance: number): boolean => { p += chance * boost; return r < p; };
  if (tough && take(0.06)) return "Obj_Fairy";
  if (n.maxLife > 0 && n.life <= n.maxLife / 3 && take(0.45)) return "Obj_Heart";
  if (short(n.arrows) && take(0.25)) return "Obj_ArrowBundle_Small";
  if (short(n.bombs) && take(0.2)) return "Item_BombBundle_Small";
  if (short(n.seeds) && take(0.2)) return "Obj_DekuSeed";
  if (tough && take(0.2)) return r * 7 % 1 < 0.3 ? "Obj_Rupee_Purple" : "Obj_Rupee_Red";
  if (take(0.12)) return tough ? "Obj_Rupee_Blue" : "Obj_Rupee_Green";
  return null;
};

export const FILLED = ["Item_Bottle_RedPotion", "Item_Bottle_GreenPotion", "Item_Bottle_BluePotion", "Item_Bottle_Fairy", "Item_Bottle_Milk", "Item_Bottle_HalfMilk"];
/** Prepared: a filled bottle, and every ammo Link owns at half or more. Pure: tested. */
export const isPrepared = (filled: number, n: Need): boolean => filled > 0 && ![n.arrows, n.bombs, n.seeds].some(short);

// --- the game side ---
const held = (name: string): number | null => { try { return items.held(name); } catch { return null; } };
const bag = (have: string, sizes: [string, number][]): Ammo | null => {
  const max = sizes.reduce((m, [b, n]) => ((held(b) ?? 0) > 0 ? Math.max(m, n) : m), 0);
  const h = held(have);
  return max > 0 && h !== null ? { have: h, max } : null;
};
export const readNeed = (): Need => {
  const st = player.state();
  return {
    life: st?.life ?? 0, maxLife: st?.maxLife ?? 0,
    arrows: bag("Item_Arrow_Normal", [["Item_Quiver_Small", 30], ["Item_Quiver_Medium", 40], ["Item_Quiver_Large", 50]]),
    bombs: bag("Item_Bomb", [["Item_BombBag_Small", 20], ["Item_BombBag_Medium", 30], ["Item_BombBag_Large", 40]]),
    seeds: bag("Item_DekuSeed", [["Item_BulletBag_Small", 30], ["Item_BulletBag_Medium", 40], ["Item_BulletBag_Large", 50]]),
  };
};
export const filledBottles = (): number => FILLED.reduce((s, b) => s + Math.max(0, held(b) ?? 0), 0);

let off = false;
const lastAt = new Map<string, [number, number, number]>();   // where each enemy was last seen (a dead one may not say)
export const noteEnemy = (key: string, at: [number, number, number]): void => { lastAt.set(key, at); if (lastAt.size > 256) lastAt.delete(lastAt.keys().next().value as string); };

export const dropFor = (actor: Actor, key: string, type: string, prepared: boolean): void => {
  if (off) return;
  const pos = (() => { try { return (actors.info(actor)?.position as [number, number, number] | undefined) ?? lastAt.get(key); } catch { return lastAt.get(key); } })();
  lastAt.delete(key);
  if (!pos) return;
  const what = pickDrop(type, readNeed(), Math.random(), prepared);
  if (!what) return;
  placeNear(pos, 0.01, 0, false).then((pl) => actors.spawn({ type: what, position: pl.at })).then((k) => {
    log.info(`smartenemies: drop ${what} from ${type}${prepared ? " (prepared)" : ""}: ${k ? "made" : "refused"}`);
  }).catch((e) => { off = true; log.warn(`smartenemies: drops off: ${e instanceof Error ? e.message : String(e)}`); });
};
