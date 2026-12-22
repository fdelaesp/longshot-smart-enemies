// The side quests and what shows each one is found and how far it is. Pure (no game calls): tested.
// Progress is read from items Link has held (kept per save, since trade items are given away) and two counters.
// ponytail: item-based only; quests the game tracks by flags alone (Epona, Big Poe sales, bottles, beans) are left
// out until their flag names are known (game.flags needs Longshot's name list).

export type Counter = "skulltulas" | "heartPieces";
/** Done when any of `items` was ever held, or the counter reaches `count`. */
export type Step = { label: string; items?: string[]; count?: number };
export type Quest = {
  id: string; name: string; where: string;
  /** Found when any of these was ever held, or (counter quests) the counter is 1 or more. */
  found?: string[]; counter?: Counter;
  /** A trade chain: a later step done means every earlier one is (the item was given away). */
  chain?: boolean;
  /** 0.3.0: the boss Smart Enemies' side-quest gate holds shut until this quest's item is had (shown in the log). */
  needed?: string;
  steps: Step[];
};

export const QUESTS: Quest[] = [
  { id: "masks", name: "The Happy Mask Shop", where: "Castle Town, after Zelda's Letter", chain: true,
    found: ["Item_ZeldaLetter", "Armor_Child_Mask_Keaton", "Armor_Child_Mask_Skull", "Armor_Child_Mask_Spooky", "Armor_Child_Mask_Bunny", "Armor_Child_Mask_Truth"],
    steps: [
      { label: "Show Zelda's Letter to the Kakariko gate guard", items: ["Item_ZeldaLetter"] },
      { label: "Keaton Mask: sell it to the Kakariko gate guard", items: ["Armor_Child_Mask_Keaton"] },
      { label: "Skull Mask: sell it to the Skull Kid in the Lost Woods", items: ["Armor_Child_Mask_Skull"] },
      { label: "Spooky Mask: sell it to the boy in the Graveyard", items: ["Armor_Child_Mask_Spooky"] },
      { label: "Bunny Hood: sell it to the running man in Hyrule Field", items: ["Armor_Child_Mask_Bunny"] },
      { label: "Mask of Truth: yours to keep", items: ["Armor_Child_Mask_Truth"] },
    ] },
  { id: "biggoron", name: "Biggoron's Sword", where: "Kakariko, the Cucco lady (adult)", chain: true,
    needed: "the Iron Knuckle in the Spirit Temple (Biggoron's Sword equipped)",
    found: ["Item_PocketEgg", "Item_PocketCucco", "Item_CojiroCucco", "Item_OddMushroom", "Item_OddPowder", "Item_PoacherSaw",
      "Item_Prescription", "Item_EyeballFrog", "Item_EyeDrop", "Item_ClaimCheck"],   // not the broken sword: Medigoron's knife breaks too
    steps: [
      { label: "Pocket Egg: hatch it overnight", items: ["Item_PocketEgg"] },
      { label: "Pocket Cucco: wake Talon, give it back", items: ["Item_PocketCucco"] },
      { label: "Cojiro: take it to the Lost Woods", items: ["Item_CojiroCucco"] },
      { label: "Odd Mushroom: to the old hag in Kakariko", items: ["Item_OddMushroom"] },
      { label: "Odd Potion: back to the Lost Woods", items: ["Item_OddPowder"] },
      { label: "Poacher's Saw: to the carpenter boss in Gerudo Valley", items: ["Item_PoacherSaw"] },
      { label: "Broken Goron's Sword: to Biggoron on Death Mountain", items: ["Item_Sword_BrokenGiant"] },
      { label: "Prescription: to King Zora", items: ["Item_Prescription"] },
      { label: "Eyeball Frog: to the scientist at Lake Hylia", items: ["Item_EyeballFrog"] },
      { label: "Eye Drops: rush them to Biggoron", items: ["Item_EyeDrop"] },
      { label: "Claim Check: wait three days", items: ["Item_ClaimCheck"] },
      { label: "Biggoron's Sword", items: ["Item_Sword_Biggoron"] },
    ] },
  { id: "skulltulas", name: "The Cursed Family", where: "Kakariko, the House of Skulltula", counter: "skulltulas",
    needed: "Ganondorf, later (20 tokens: the Stone of Agony)",
    steps: [
      { label: "10 tokens: Adult's Wallet", count: 10 },
      { label: "20 tokens: Stone of Agony", count: 20 },
      { label: "30 tokens: Giant's Wallet", count: 30 },
      { label: "40 tokens: Bombchus", count: 40 },
      { label: "50 tokens: a Piece of Heart", count: 50 },
      { label: "100 tokens: the last son is free", count: 100 },
    ] },
  { id: "hearts", name: "Pieces of Heart", where: "All over Hyrule", counter: "heartPieces",
    steps: [
      { label: "1 Piece of Heart", count: 1 }, { label: "12 Pieces of Heart", count: 12 },
      { label: "24 Pieces of Heart", count: 24 }, { label: "All 36 Pieces of Heart", count: 36 },
    ] },
  { id: "fairies", name: "The Great Fairies", where: "Fountains behind cracked walls",
    needed: "Morpha (Farore's Wind or Double Magic), Twinrova (Nayru's Love)",
    found: ["Item_FairyBless_MP", "Item_DinFire", "Item_FaroreWind", "Item_NayruLove", "Item_FairyBless_MPDouble", "Item_FairyBless_DefenseDouble"],
    steps: [
      { label: "Magic: Death Mountain summit, bomb the wall (child)", items: ["Item_FairyBless_MP"] },
      { label: "Din's Fire: Hyrule Castle, the boulder by the moat (child)", items: ["Item_DinFire"] },
      { label: "Farore's Wind: Zora's Fountain, bomb the wall (child)", items: ["Item_FaroreWind"] },
      { label: "Nayru's Love: Desert Colossus, bomb the wall", items: ["Item_NayruLove"] },
      { label: "Double Magic: Death Mountain Crater, hammer the rocks (adult)", items: ["Item_FairyBless_MPDouble"] },
      { label: "Double Defense: outside Ganon's Castle (adult)", items: ["Item_FairyBless_DefenseDouble"] },
    ] },
  { id: "games", name: "Games and Prizes", where: "Minigames around Hyrule",
    needed: "Barinade (Silver Scale), Volvagia (a bigger quiver or bomb bag)",
    found: ["Item_BulletBag_Medium", "Item_BulletBag_Large", "Item_Quiver_Medium", "Item_Quiver_Large", "Item_BombBag_Medium",
      "Item_BombBag_Large", "Item_Scale_Silver", "Item_Scale_Gold", "Item_FishingRod"],
    steps: [
      { label: "Bigger Bullet Bag: Castle Town shooting gallery", items: ["Item_BulletBag_Medium", "Item_BulletBag_Large"] },
      { label: "Biggest Bullet Bag: Lost Woods target", items: ["Item_BulletBag_Large"] },
      { label: "Big Quiver: Kakariko shooting gallery", items: ["Item_Quiver_Medium", "Item_Quiver_Large"] },
      { label: "Biggest Quiver: Gerudo horseback archery", items: ["Item_Quiver_Large"] },
      { label: "Big Bomb Bag: Bombchu Bowling", items: ["Item_BombBag_Medium", "Item_BombBag_Large"] },
      { label: "Biggest Bomb Bag: the rolling Goron", items: ["Item_BombBag_Large"] },
      { label: "Silver Scale: Zora diving game", items: ["Item_Scale_Silver", "Item_Scale_Gold"] },
      { label: "Golden Scale: fishing pond (adult)", items: ["Item_Scale_Gold"] },
    ] },
  // 0.2.0: by what a bottle holds (the game names a bottle by its contents): each step is where that first comes from.
  { id: "bottles", name: "Bottles", needed: "King Dodongo (any bottle)", where: "Four: Talon (Lon Lon), Ruto's Letter (Lake Hylia), the Cucco lady (Kakariko), the Poe Collector",
    found: ["Item_Bottle", "Item_Bottle_Empty", "Item_Bottle_Milk", "Item_Bottle_Letter", "Item_Bottle_Bug", "Item_Bottle_Fish",
      "Item_Bottle_Fairy", "Item_Bottle_Poe", "Item_Bottle_BigPoe", "Item_Bottle_BlueFire", "Item_Bottle_RedPotion",
      "Item_Bottle_GreenPotion", "Item_Bottle_BluePotion", "Item_Bottle_HalfMilk"],
    steps: [
      { label: "Lon Lon Milk: win Talon's Cucco game (child)", items: ["Item_Bottle_Milk", "Item_Bottle_HalfMilk"] },
      { label: "Ruto's Letter: the bottle in Lake Hylia (child)", items: ["Item_Bottle_Letter"] },
      { label: "A fairy: catch one at a fountain (swing the bottle)", items: ["Item_Bottle_Fairy"] },
      { label: "A potion: buy one in Kakariko's potion shop", items: ["Item_Bottle_RedPotion", "Item_Bottle_GreenPotion", "Item_Bottle_BluePotion"] },
      { label: "Blue Fire: scoop it in the Ice Cavern (adult)", items: ["Item_Bottle_BlueFire"] },
    ] },
  { id: "poes", name: "The Big Poes", where: "Hyrule Field on Epona (adult), the Poe Collector in Castle Town",
    found: ["Item_Bottle_BigPoe"],
    steps: [
      { label: "Catch a Big Poe: arrows from Epona in Hyrule Field", items: ["Item_Bottle_BigPoe"] },
      { label: "Sell 10 to the Poe Collector (Castle Town guard house): a Bottle" },
    ] },
  { id: "epona", name: "Epona", where: "Lon Lon Ranch, Malon (child)",
    found: ["Item_Melody_EponaSong"],
    steps: [
      { label: "Epona's Song: sing with Malon at the ranch (child)", items: ["Item_Melody_EponaSong"] },
      { label: "Race Ingo twice at the ranch (adult): Epona is yours" },
    ] },
  { id: "beans", name: "Magic Beans", where: "Zora's River, the bean seller",
    found: ["Item_MagicBean"],
    steps: [
      { label: "Buy beans by Zora's River (child)", items: ["Item_MagicBean"] },
      { label: "Plant them in soft soil, come back as an adult: the plants carry you to hidden pieces" },
    ] },
];

/** Every item a quest reads: what the tracker asks the game about. */
export const ITEMS: string[] = [...new Set(QUESTS.flatMap((q) => [...(q.found ?? []), ...q.steps.flatMap((s) => s.items ?? [])]))];

export type Counters = Partial<Record<Counter, number | null>>;
export type QuestView = { id: string; name: string; where: string; steps: { label: string; done: boolean }[]; next: string | null; done: boolean; started: boolean; needed?: string;
  note?: string; plain?: boolean };   // 0.5.0: a line above the steps; plain: no step hidden as ???

/** 0.6.0: the Nemeses page (the Nemesis mod's "journal" event): a line for each nemesis, met or not, with its level
 *  as the fight's bar shows it (1 to 11: the stored one is 0 to 10) and what beating it pays. Pure: tested. */
export type NemesisRow = { name: string; where: string; status: string; level: number; wins: number; pay?: number };
export const MAX_LEVEL = 11;
export const nemesisLines = (rows: readonly NemesisRow[]) => rows.map((r) => ({
  name: r.name.charAt(0).toUpperCase() + r.name.slice(1), level: Math.min(MAX_LEVEL, Math.max(0, r.level) + 1), met: r.status !== "not met", hunting: r.status === "hunting you",
  about: `${r.status === "not met" ? "Not met yet" : r.status === "met" ? "Met, not beaten yet" : r.status === "hunting you" ? "Hunting you now" : "Beaten"}${r.wins > 0 ? ` (${r.wins} ${r.wins === 1 ? "win" : "wins"})` : ""}  ·  ${r.where}`,
  pay: r.pay ? `Pays ${r.pay} rupees` : "" }));

/** 0.5.0: Smart Enemies' locked bosses (its "gates" event): each boss that takes no damage until Link has its item,
 *  told plainly even before it is met, with where to find the item of the one met last. No rows: no entry. Pure: tested. */
export interface LockRow { name: string; place: string; needs: string; open: boolean; last: boolean; how: string; [k: string]: string | boolean }
export const locksView = (rows: readonly LockRow[] | null): QuestView | null => {
  if (!rows?.length) return null;
  const last = rows.find((r) => r.last && !r.open);
  return { id: "locks", name: "Locked Bosses", where: "No damage until you have the item; stay and Navi takes you outside", plain: true,
    done: rows.every((r) => r.open), started: true, next: null, note: last ? `Last one you met: ${last.how || last.name}` : undefined,
    steps: rows.map((r) => ({ label: r.open ? `${r.name} (${r.place}): open` : `${r.name} (${r.place}): LOCKED. Needs: ${r.needs}`, done: r.open })) };
};

const stepDone = (s: Step, q: Quest, seen: ReadonlySet<string>, c: Counters): boolean =>
  (s.items ?? []).some((i) => seen.has(i)) || (s.count != null && q.counter != null && (c[q.counter] ?? 0) >= s.count);

/** The quests found so far, in the table's order, with their steps; `all` adds the others after them (not started:
 *  their first step is the "where to go" hint), so the log is a guide from the start. */
export const view = (seen: ReadonlySet<string>, c: Counters, all = false): QuestView[] => {
  const v = QUESTS.flatMap((q) => one(q, seen, c));
  return all ? [...v, ...QUESTS.filter((q) => !v.some((x) => x.id === q.id)).map((q): QuestView => ({ id: q.id, name: q.name,
    where: q.where, steps: q.steps.map((s) => ({ label: s.label, done: false })), next: q.steps[0]?.label ?? null, done: false, started: false, needed: q.needed }))] : v;
};

const one = (q: Quest, seen: ReadonlySet<string>, c: Counters): QuestView[] => {
  const found = q.counter ? (c[q.counter] ?? 0) >= 1 : (q.found ?? []).some((i) => seen.has(i));
  if (!found) return [];
  const done = q.steps.map((s) => stepDone(s, q, seen, c));
  if (q.chain) for (let i = done.length - 2; i >= 0; i--) done[i] ||= done[i + 1];
  const steps = q.steps.map((s, i) => ({ label: s.label, done: done[i] }));
  const next = steps.find((s) => !s.done)?.label ?? null;
  return [{ id: q.id, name: q.name, where: q.where, steps, next, done: next === null, started: true, needed: q.needed }];
};

/** What changed between two views: the notices to show. */
export const news = (before: QuestView[], after: QuestView[]): string[] => after.flatMap((q) => {
  const b = before.find((x) => x.id === q.id);
  if (!b) return [`New side quest: ${q.name}`];
  return q.steps.filter((s, i) => s.done && !b.steps[i]?.done).map((s) => `${q.name}: ${s.label.split(":")[0]} done`);
});

/** One frame of the page's controls (pure: tested): one move per push of up/down, wrapping; B pressed closes. */
export const padStep = (s: { sel: number; lastY: number; lastB: boolean }, up: boolean, down: boolean, stickY: number, b: boolean, n: number) => {
  const y = up || stickY > 0.6 ? 1 : down || stickY < -0.6 ? -1 : 0;
  const moved = n > 0 && y !== 0 && y !== s.lastY;
  const sel = moved ? (s.sel + (y > 0 ? n - 1 : 1)) % n : s.sel;
  return { sel, lastY: y, lastB: b, close: b && !s.lastB, moved };
};
