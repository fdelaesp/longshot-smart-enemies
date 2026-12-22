// Rhasgar's rules, as pure functions (tested in test/logic.test.ts): when he comes, how strong he is, what a win pays.

export type Nemesis = {
  /** 0..10: up one each time Link beats him, down one each time he beats Link (no death spiral). */
  level: number;
  /** Maps entered since he last showed up, and normal kills since then. */
  mapsSince: number;
  killsSince: number;
  /** Map folders where a win already paid (later wins there only heal), and where he won (he does not return). */
  paid: string[];
  lost: string[];
};

export const freshNemesis = (): Nemesis => ({ level: 0, mapsSince: 0, killsSince: 0, paid: [], lost: [] });

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^\w{1,64}$/.test(x)).slice(0, 64) : [];
const maps = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^\w{1,64}$/.test(x)).slice(0, 256) : [];
const int = (v: unknown, max: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;

export const fromStored = (v: unknown): Nemesis => {
  if (!v || typeof v !== "object") return freshNemesis();
  const o = v as Record<string, unknown>;
  return { level: int(o.level, 10), mapsSince: int(o.mapsSince, 1000), killsSince: int(o.killsSince, 1000),
    paid: strings(o.paid), lost: strings(o.lost) };
};

/** Open-field maps, by the start of `state().map` (`HyruleField_Child`). */
export const FIELD = ["HyruleField", "LostWood", "SacredForestMeadow", "ZoraRiver", "GerudoValley", "DesertColossus",
  "HountedWasteland", "HauntedWasteland", "DeathMountainTrail", "DeathMountainCrater", "Graveyard"];
export const isField = (map: string): boolean => FIELD.some((m) => map.startsWith(m));

/** Whether he shows up in a map just entered: a field map he has not won in, 3 maps and 5 kills since last time,
 *  then a 35% roll. `force` skips everything but the map checks. */
export const shouldAppear = (n: Nemesis, map: string, roll: number, force = false): boolean => {
  if (!isField(map) || n.lost.includes(map)) return false;
  if (force) return true;
  return n.mapsSince >= 3 && n.killsSince >= 5 && roll < 0.35;
};

/** How hard Link's hits land on him (below 1: he is tougher) and how hard his land on Link, by level. */
export const toughness = (level: number): { taken: number; dealt: number } =>
  ({ taken: 1 / (1 + 0.25 * level), dealt: 1 + 0.15 * level });

/** A win: up a level; rupees only the first time in this map (held to the wallet), always a full heal. */
export const win = (n: Nemesis, map: string, rupees: number, wallet: number):
  { next: Nemesis; rupees: number; paid: boolean } => {
  const first = !n.paid.includes(map);
  const gain = first ? 50 + 25 * n.level : 0;
  return {
    next: { ...n, level: Math.min(10, n.level + 1), mapsSince: 0, killsSince: 0, paid: first ? [...n.paid, map] : n.paid },
    rupees: Math.min(wallet, Math.max(0, rupees) + gain),
    paid: first,
  };
};

/** A loss (Link died, or ran off): down a level, and never again in this map. */
export const loss = (n: Nemesis, map: string): Nemesis =>
  ({ ...n, level: Math.max(0, n.level - 1), mapsSince: 0, killsSince: 0, lost: n.lost.includes(map) ? n.lost : [...n.lost, map] });

// --- 0.7.0: the story (the user's design) ---
// The Bone Brothers (two Stalfos, one nemesis) after the Forest Medallion; Rhasgar and Gorrak after three temple
// medallions (Forest, Fire, Water: the Light Medallion, given before them, does not count). Before its unlock a
// nemesis never comes. Unlocked ones roam: "every new place", 90 s apart. Vessa, a Gerudo loyal to Ganon and the
// hardest, never roams: she waits at the Spirit Temple's entrance (Desert Colossus, child, once Link knows the
// Requiem of Spirit) and again inside as an adult, after the Iron Knuckle (Nabooru) fight. With all six medallions,
// one boss fight: all of them at once, in the first place Link enters after the sixth. Dark Link stays Smart
// Enemies' (its castle meeting, the last fight before Ganon's Castle). Inside Ganon's Castle the whole gang comes
// once more, each time Link enters, until it is beaten (a mod cannot hold the barrier: see README).

/** Each a copy of an enemy seen spawning and fighting in test runs (Lizalfos 18 runs, Gerudo thief 11, club Moblin
 *  4, Stalfos 1). `count`: actors per appearance. `taken`/`dealt` multiply toughness(level). */
export type Kind = { id: string; name: string; base: string; count: number; taken: number; dealt: number; roams: boolean; region?: string; boss?: boolean; leader?: boolean };
export const KINDS: Kind[] = [
  { id: "Rhasgar", name: "Rhasgar the Scaled", base: "Enemy_Lizalfos", count: 1, taken: 1, dealt: 1, roams: true },
  // 0.11.24: "a moblin is not very good as a nemesis": Gorrak is a White Wolfos (a forest alpha), Grumm a Flare Dancer; 0.11.25: the Flare Dancer never fought outside its room (run-004517: life 42/42, Link untouched), so Grumm is a Black Iron Knuckle
  { id: "Gorrak", name: "Gorrak the White Fang", base: "Enemy_Wolfos_White", count: 1, taken: 1, dealt: 1.15, roams: true },
  { id: "Bones", name: "the Bone Brothers", base: "Enemy_Stalfos", count: 2, taken: 1, dealt: 1, roams: true },
  { id: "Vessa", name: "Vessa, Ganon's Blade", base: "Enemy_MiddleBoss_GerudoThief", count: 1, taken: 0.7, dealt: 1.5, roams: false },
  // 0.10: regional lieutenants, each Rhasgar's in its region (never alone, never in the castle team)
  { id: "Zorlak", name: "Zorlak the Drowned", base: "Enemy_Dinolfos", count: 1, taken: 0.9, dealt: 1.2, roams: false, region: "zora" },
  // 0.11.28: "why is a knuckle head the nemesis that should be the final nemesis and leader of the gang": the Iron
  // Knuckle is Varek alone (the last meeting); Grumm is a Dodongo, the crater's fire lizard (ponytail: its fight
  // outside the Cavern is not gametested yet; the Flare Dancer's was not either, and failed)
  { id: "Grumm", name: "Grumm the Cinder Drake", base: "Enemy_Dodongo", count: 1, taken: 0.9, dealt: 1.2, roams: false, region: "goron" },
  // 0.11: the final boss the mercenaries summon (Ganon's Castle, and Castle Town after the six medallions)
  // 0.11: the gang's true leader, a captain of the Hylian Guard turned to Ganondorf (an Iron Knuckle in Hyrule's colours)
  { id: "Captain", name: "Captain Varek of the Hylian Guard", base: "Enemy_IronKnuckle_Silver", count: 1, taken: 0.6, dealt: 1.4, roams: false, leader: true },
  { id: "Shadow", name: "Shadow Link", base: "Enemy_MiddleBoss_DarkLink", count: 1, taken: 0.6, dealt: 1.3, roams: false, boss: true },
];
/** 0.10: the mercenaries (Rhasgar's gang): the three that roam. */
export const MERCENARIES = ["Rhasgar", "Gorrak", "Bones"];
/** 0.11: the three leaders (Ganon's Castle, before Shadow Link): the Captain (the true leader), Vessa, Rhasgar. */
export const LEADERS = ["Captain", "Vessa", "Rhasgar"];
/** 0.10: regions with a lieutenant: its maps, and the minions that come with the gang there (waves). */
export const REGIONS: { id: string; maps: RegExp; lt: string; waves: readonly (readonly string[])[]; line: string }[] = [
  { id: "zora", maps: /^(ZoraRiver|ZoraDomain|ZoraFountain|LakeHylia)/, lt: "Zorlak", waves: [["Enemy_Octorok", "Enemy_Tektite_Blue"], ["Enemy_Tektite_Blue", "Enemy_Tektite_Blue"]],
    line: "Zorlak the Drowned, the Captain's lieutenant, is terrorizing the Zoras!" },
  { id: "goron", maps: /^(DeathMountain|GoronCity)/, lt: "Grumm", waves: [["Enemy_Keese_Fire", "Enemy_Keese_Fire"], ["Enemy_Keese_Fire", "Enemy_Keese_Fire"]],
    line: "Grumm the Cinder Drake, the Captain's beast, is terrorizing the Gorons!" },
  // 0.11: the Hylian lands (adult Castle Town and Kakariko): Captain Varek himself leads the raid
  { id: "hylian", maps: /^(Market_Adult|KakarikoVillage_Adult)/, lt: "Captain", waves: [["Enemy_Stalchild", "Enemy_Stalchild"], ["Enemy_ReDead"]],
    line: "Captain Varek of the Hylian Guard rides in! The Hylians cower." },
];
/** 0.11.7: the rebel captain meets the child (an Iron Knuckle against a Kokiri sword: Link's hits on him x2.5, his on
 *  Link x0.5). */
/** 0.11.9: the user: "remove that figh instead add just the usual gang rhazgar and the bone brothers": the child's
 *  Temple of Time fight (its id stays "rebel", the save's flag) is Rhasgar and the Bone Brothers, at their usual levels;
 *  child Varek is gone (Varek stays adult-only). Only the cap stays: no hit on Link over a quarter of his life. */
/** 0.11.11: the user: "too hard just rhazgar and some minions ... a rhazgar that is mor tough this time": Rhasgar
 *  alone with the ambush's minion waves (3 Wolfos, then a Moblin and 3), Rhasgar tougher here (life x1.5 by Link's
 *  hits x1/1.5, his hits x1.25), the minions' hits x1.5 in every fight; the quarter-of-life cap per hit holds over all. */
export const TEMPLE_GANG = ["Rhasgar"];
export const TEMPLE_TOUGH = { life: 1.5, damage: 1.25 }, MINION_HIT = 1.5;
/** 0.11.11: the user: "give me back my rupies": once a profile, a wallet under RESTORE_TO is put back to it (the
 *  stakes of the Temple of Time losses: 418 -> 268); never lowered, held to the wallet's size. */
export const RESTORE_TO = 418, RESTORE_KEY = "nemesis.restore418";
export const restored = (rupees: number, wallet: number): number => Math.max(rupees, Math.min(wallet, RESTORE_TO));
/** 0.11.9: one hit of child Varek takes at most a quarter of Link's life (at least 4 to fall); no life read: 1 heart. */
export const rebelHitCap = (maxLife: number): number => (maxLife > 0 ? Math.max(1, Math.floor(maxLife / 4)) : 4);
export const REBEL_LINE = "Rhasgar and his minions bar the road to the Temple of Time!";
export const REBEL_TALK = ["Rhasgar: \"Three stones, little thief? The Temple won't take them. We will. Minions, to me!\""];
/** 0.11: Shadow Link only after Link has fought him in the Water Temple (its medallion held). */
/** 0.11.1: now and then (20%) one of the three leaders joins a regional raid: a child meets only Rhasgar. */
export const COMPANION = 0.12;   // 0.11.21: "a dual raid being rarer than that" (was 0.2)
export const companion = (lt: string, adult: boolean, roll: number, pick: number): string | null => {
  const pool = (adult ? LEADERS.filter((id) => id !== "Captain") : ["Rhasgar"]).filter((id) => id !== lt);   // 0.11.28: the Captain only at the end
  return roll < COMPANION && pool.length ? pool[Math.min(pool.length - 1, Math.floor(pick * pool.length))] : null;
};
export const shadowOk = (p: Progress): boolean => p.temples.includes("Water");
export const regionOf = (map: string): (typeof REGIONS)[number] | undefined => REGIONS.find((r) => r.maps.test(map));
export const kind = (id: string): Kind => KINDS.find((k) => k.id === id) ?? KINDS[0];
/** Actors spawned at once, at most (a whole gang is 5). */
export const MAX_ACTORS = 5;
/** 0.11.13: the user: "too many enemies fix that": at most 3 on the field at once against the child, 4 against the
 *  adult, every Nemesis and minion counted. */
export const fieldCap = (adult: boolean): number => (adult ? 4 : 3);
/** 0.11.16: Link's hits on a nemesis: never below the game's own (the level and kind toughness made every Master
 *  Sword hit 1, so Varek took ~34 hits). Their toughness is now only in their hits on Link. Varek x1.25: his 33 life
 *  falls in ~13 Master Sword hits. */
// 0.11.28: Grumm, a Dodongo underneath, has 6 life (run-231805): x0.5 (min 1 a hit) is ~6 Master Sword hits, not 3
export const linkHitScale = (id: string): number => (id === "Captain" ? 1.25 : id === "Grumm" ? 0.5 : 1);
/** 0.11.16: room left for minions: the cap, less the members up, the minions up and any Shadow Link not of this fight. */
export const roomLeft = (adult: boolean, members: number, minions: number, shadows: number): number => Math.max(0, fieldCap(adult) - members - minions - shadows);
/** 0.11.16: a roaming nemesis (no story meeting) waits out a Shadow Link already on the map: one boss at a time. */
export const roamBlocked = (meeting: string | null | undefined, shadows: number): boolean => !meeting && shadows > 0;
/** 0.11.14: Link's life at a fight's start: his max (null: already full, or not read). */
export const fullHearts = (life: number | null | undefined, max: number | null | undefined): number | null =>
  life != null && max != null && max > 0 && life < max ? max : null;

/** All nemeses' records, by kind id. An older save's single record is Rhasgar's. */
export type Pack = Record<string, Nemesis>;
export const fromStoredPack = (v: unknown, old: unknown): Pack => {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  return Object.fromEntries(KINDS.map((k) => [k.id, fromStored(o[k.id] ?? (k.id === "Rhasgar" ? old : null))]));
};

/** Where the story stands: Vessa's meetings beaten (0, 1, 2), the Iron Knuckle seen beaten, the boss fight and the
 *  castle gang beaten. */
export type Story = { vessa: number; knuckle: boolean; boss: boolean; gang: boolean; met: string[]; debt: number;
  /** 0.8: maps seen as a child and as an adult (a first visit brings one), and whether tracking has begun (a save
   *  from before starts it at its next map, which counts as seen: no flood of "first" visits). */
  child: string[]; adult: string[]; tracking: boolean; zora: boolean; zora2: boolean; ambush: boolean; refunded: boolean; hunting: string[]; back93: boolean; regions: string[]; shadowCastle: boolean; shadowTown: boolean; shadowHylian: boolean; trials: string[]; clawed: boolean; fresh: boolean; gift: boolean; rebel: boolean; awaken: boolean; heard: string[] };
/** 0.11.26: the Side Quest Log's Nemeses page (the user: "all the mini boss fights of the nemesis"): each nemesis,
 *  where it hunts, and how it stands: not met, met (never beaten), hunting Link (he fled), or beaten (with the
 *  number of places Link beat it). Pure: tested. */
export type JournalRow = { id: string; name: string; where: string; status: "not met" | "met" | "hunting you" | "beaten"; level: number; wins: number; pay: number };
const WHERE: Record<string, string> = { Rhasgar: "Roams Hyrule", Gorrak: "Roams Hyrule", Bones: "Roams Hyrule", Vessa: "Gerudo Valley",
  Zorlak: "Zora's lands", Grumm: "Death Mountain", Captain: "Castle Town and Kakariko (adult)", Shadow: "Temple of Time (adult)" };
export const journal = (pack: Pack, story: Story): JournalRow[] => [...KINDS.filter((k) => k.id !== "Captain"), kind("Captain")].map((k) => {   // 0.11.28: the leader last
  const n = pack[k.id] ?? freshNemesis(), wins = n.paid.length;
  const status = story.hunting.includes(k.id) ? "hunting you" : wins > 0 ? "beaten" : story.met.includes(k.id) || n.lost.length > 0 ? "met" : "not met";
  return { id: k.id, name: k.name, where: WHERE[k.id] ?? "Hyrule", status, level: n.level, wins, pay: reward(n.level, 1) };
});
export const fromStoredStory = (v: unknown): Story => {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  return { vessa: int(o.vessa, 2), knuckle: o.knuckle === true, boss: o.boss === true, gang: o.gang === true,
    met: strings(o.met).filter((id) => KINDS.some((k) => k.id === id)), debt: int(o.debt, 99999),
    child: maps(o.child), adult: maps(o.adult), tracking: o.tracking === true, zora: o.zora === true, zora2: o.zora2 === true, ambush: o.ambush === true, refunded: o.refunded === true, back93: o.back93 === true, regions: strings(o.regions).filter((id) => REGIONS.some((r) => r.id === id)), shadowCastle: o.shadowCastle === true, shadowTown: o.shadowTown === true, shadowHylian: o.shadowHylian === true, trials: strings(o.trials).filter((r) => r in TRIAL_ROOMS), clawed: o.clawed === true, rebel: o.rebel === true, awaken: o.awaken === true, heard: strings(o.heard), fresh: o.fresh === true || !(v && typeof v === "object"),
    gift: o.gift === true || !(v && typeof v === "object"),   // 0.11.30: a new save owes nothing: no gift
    hunting: strings(o.hunting).filter((id) => KINDS.some((k) => k.id === id && k.roams)) };
};

/** What Link has: the temple medallions held (Forest, Fire, Water, Shadow, Spirit), the Light one, the Requiem. */
export type Progress = { temples: string[]; light: boolean; requiem: boolean; adult?: boolean; stones?: number; door?: boolean };   // door: the Door of Time opened
export const TEMPLE_MEDALS = ["Forest", "Fire", "Water", "Shadow", "Spirit"];
export const allSix = (p: Progress): boolean => p.light && p.temples.length === 5;
/** 0.9: Rhasgar, the main nemesis, from the start (child and adult); the others only meet the adult; Vessa never roams. */
export const unlocked = (k: Kind, p: Progress): boolean =>
  k.id === "Rhasgar" ? true : k.id === "Vessa" || k.region || k.boss || k.leader ? false : p.adult === true;

/** Maps a nemesis never roams into: boss rooms (their fight is the game's). */
// 0.11.16: and the story's own rooms: the Chamber of Sages (SageRoom: a nemesis rolled there as Link first grew
// up), the boss and mini-boss arenas (*Stage), cutscene maps (Demo_*), the Enemy Museum, the final battle and the
// collapsing castle. Shops, houses and fairy fountains have no map of their own here (they are inside the towns).
export const quiet = (map: string): boolean => /Boss|^SageRoom|Stage$|^Demo_|^EnemyMuseum|^FinalBattleField|^CrumblingGanonCastle/i.test(map);
/** Seconds between roaming appearances: a doorway hop back and forth does not chain them. */
export const COOLDOWN_S = 300;   // 0.11: was 90; Rhasgar came too often

/** A roaming pick on a map change: an unlocked kind that has not beaten Link here and whose base enemy the map
 *  does not already have (its damage rules match by type, so they would buff the map's own too). `roll` 0..1. */
export const pickKind = (pack: Pack, map: string, p: Progress, has: (base: string) => boolean, roll: number, allow?: string[]): Kind | null => {
  if (quiet(map)) return null;
  const ok = KINDS.filter((k) => k.roams && unlocked(k, p) && !pack[k.id].lost.includes(map) && !has(k.base) && (!allow || allow.includes(k.id)));
  return ok.length ? ok[Math.min(ok.length - 1, Math.floor(roll * ok.length))] : null;
};

/** A story meeting due on entering `map`, or null. */
export type Meeting = { id: "vessa1" | "vessa2" | "boss" | "gang" | "intro" | "ambush" | "terror" | "shadow" | "trial" | "rebel" | "awaken"; kinds: Kind[] };
/** A team fight needs every roaming member met alone first: until then the first one not met comes alone
 *  ("intro"). Vessa only ever shows herself at the Spirit Temple: never met there, she joins the team with no intro. */
const team = (id: "boss" | "gang", s: Story): Meeting => {
  const unmet = KINDS.find((k) => k.roams && !s.met.includes(k.id));
  return unmet ? { id: "intro", kinds: [unmet] } : { id, kinds: KINDS.filter((k) => !k.region && !k.boss && !k.leader) };
};
export const storyMeeting = (map: string, adult: boolean, p: Progress, s: Story): Meeting | null => {
  // 0.11: in Ganon's Castle the three mercenaries bar the way; beaten, they summon Shadow Link
  if (map.startsWith("InsideGanonCastle"))
    return !s.gang ? { id: "gang", kinds: LEADERS.map(kind) } : adult && !s.shadowCastle && shadowOk(p) ? { id: "shadow", kinds: [kind("Shadow")] } : null;
  // 0.9.1: the three spiritual stones held, Rhasgar ambushes the child in Hyrule Field with his minions, until beaten
  if (map === "HyruleField_Child" && !adult && (p.stones ?? 0) >= 3 && !s.ambush) return { id: "ambush", kinds: [kind("Rhasgar")] };
  // 0.11.8: the rebel captain is no map-entry meeting: see rebelDue (Link at the Temple of Time)
  // 0.10: the first time in a lieutenant's region, Rhasgar's gang terrorizes it (every entry there until beaten)
  const r = regionOf(map);
  // 0.11: Varek beaten in the Hylian lands, after the Water Temple: Shadow Link, a mini-boss fight there (until beaten)
  if (adult && r?.id === "hylian" && !/^Market/.test(map) && s.regions.includes("hylian") && shadowOk(p) && !s.shadowHylian && !quiet(map)) return { id: "shadow", kinds: [kind("Shadow")] };
  if (r && adult && !(r.id === "hylian" && /^Market/.test(map)) && (r.id !== "hylian" || (varekDue(p) && s.boss && s.shadowTown)) && !s.regions.includes(r.id) && !quiet(map)) return { id: "terror", kinds: [kind(r.lt)] };   // 0.11.1: the lieutenant alone (Rhasgar along every time was too much)
  if (map.startsWith("DesertColossus") && !adult && p.requiem && s.vessa === 0) return { id: "vessa1", kinds: [kind("Vessa")] };
  if (map.startsWith("SpiritTemple") && adult && (s.knuckle || p.temples.includes("Spirit")) && s.vessa < 2)
    return { id: "vessa2", kinds: [kind("Vessa")] };
  // 0.11: after the six medallions, the whole gang in Castle Town, then Shadow Link there
  if (allSix(p) && /^Market/.test(map)) return !s.boss ? team("boss", s) : adult && !s.shadowTown && shadowOk(p) ? { id: "shadow", kinds: [kind("Shadow")] } : null;
  return null;
};

/** The actors to spawn for some kinds: each kind's count, at most MAX_ACTORS in all (the first kinds first). */
export const actorsFor = (kinds: Kind[], max = MAX_ACTORS): string[] => kinds.flatMap((k) => Array<string>(k.count).fill(k.id)).slice(0, max);

/** A story meeting beaten: what changes. */
export const storyWon = (s: Story, id: Meeting["id"]): Story =>
  id === "vessa1" ? { ...s, vessa: Math.max(s.vessa, 1) } : id === "vessa2" ? { ...s, vessa: 2 } :
  id === "boss" ? { ...s, boss: true } : id === "gang" ? { ...s, gang: true } : id === "ambush" ? { ...s, ambush: true } : id === "rebel" ? { ...s, rebel: true } : id === "awaken" ? { ...s, awaken: true } : s;
/** 0.11: Shadow Link beaten: in the castle or in Castle Town. */
export const shadowWon = (s: Story, map: string): Story => (map.startsWith("InsideGanonCastle") ? { ...s, shadowCastle: true }
  : /^Market/.test(map) && s.boss ? { ...s, shadowTown: true, shadowHylian: s.shadowHylian || regionOf(map)?.id === "hylian" }
  : !s.shadowHylian && regionOf(map)?.id === "hylian" ? { ...s, shadowHylian: true } : { ...s, shadowTown: true });
/** Shadow Link's phantoms: copies of him that vanish at their first hit (2 waves of 2). */
export const PHANTOM_WAVES: readonly (readonly string[])[] = [["fdelaesp/nemesis:Shadow", "fdelaesp/nemesis:Shadow"], ["fdelaesp/nemesis:Shadow", "fdelaesp/nemesis:Shadow"]];
export const SHADOW_LINE = "Shadow Link rises from the shadows, as in the Water Temple! Some of him are only phantoms.";

/** 0.9.1: Rhasgar's minions in the ambush, wave by wave (the game's own enemies; not a Lizalfos: his rules match that type).
 *  With him, at most MAX_ACTORS at once. The fight counts as a team of 4 for the stakes. */
export const MINION_WAVES: readonly (readonly string[])[] = [["Enemy_Wolfos", "Enemy_Wolfos"], ["Enemy_Moblin_Club"]];   // 0.11.13: the child's fights (Temple of Time, the ambush): 2 Wolfos, then a Moblin alone (was 3, then 4: "too many enemies")

/** 0.11.6: Link's hits on a minion are held to its max life / this many: never a one-shot (the Moblin died to one
 *  kid-sword hit), whatever the sword; more hits as Rhasgar grows. */
export const minionHits = (level: number): number => Math.min(6, 3 + Math.floor(Math.max(0, level) / 3));
export const minionCap = (maxLife: number, level: number): number => Math.max(1, Math.floor(maxLife / minionHits(level)));

/** 0.11.6: ground more than 1 m over an actor's feet: it is inside the ground (a slope above where it was put). */
export const underground = (actorY: number, groundY: number): boolean => groundY - actorY > 1;

/** 0.11.6: attack turns. At most ATTACKERS of the gang (nemeses and minions) go at Link at once; one keeps its turn
 *  TURN_F frames, then the next closest takes it; the rest hold a ring round him. `held`: key -> frame its turn began. */
export const ATTACKERS = 2, TURN_F = 480, NEAR = 3.5, FOLLOW = 8, CLOSE = 2.5;   // 0.11.9: FOLLOW 12 -> 8 (the user: "the other enemies are not focusing on me")
export const attackers = (fs: readonly { key: string; dist: number }[], held: Readonly<Record<string, number>>, frame: number, n = ATTACKERS): Record<string, number> => {
  // 0.11.9: `held` keeps every member's last turn start (it kept only the two now: the closest, Rhasgar, went every time)
  const out: Record<string, number> = { ...held };
  let count = fs.filter((f) => engaged(out, f.key, frame)).length;
  const queue = fs.filter((f) => !engaged(out, f.key, frame)).sort((a, b) => (out[a.key] ?? -Infinity) - (out[b.key] ?? -Infinity) || a.dist - b.dist);
  const fresh = count === 0;
  for (const f of queue) if (count < n) { out[f.key] = fresh && count > 0 ? frame - TURN_F / 2 : frame; count++; }   // the one waiting longest, then the closest
  // (two at once from none: the second's turn half as long, so the turns end one at a time and rotate)
  return out;
};
/** 0.11.9: a member swings now (its turn began under TURN_F frames ago). */
export const engaged = (turns: Readonly<Record<string, number>>, key: string, frame: number): boolean => key in turns && frame - turns[key] < TURN_F;
/** A velocity for one without a turn: out of the ring when too close, after Link when too far; null: its own. */
/** 0.11.9 (in game: members marked swinging sat 13..20 m off, their AI beating the velocity): the position step
 *  toward Link each 2 frames: 0.4 m beyond 6 m (any member), 0.12 m on a turn beyond NEAR, else none. A turn's
 *  clock waits until its member is within TURN_REACH; one beyond FAR for FAR_F frames is put by Link (place.ts). */
export const TURN_REACH = 4, FAR = 12, FAR_F = 180;
/** 0.11.12: a turn's clock start, held back while its member is still beyond TURN_REACH, but never later than one
 *  turn after it was given (`began`): a turn lasts TURN_F, stretched at most TURN_F more (in game a pair 4..5.7 m
 *  off held their turn 20 s+, the old wait restarting each time one dipped inside 4 m). Pure: tested. */
export const holdTurn = (start: number, began: number, frame: number, far: boolean): number => (far ? Math.max(start, Math.min(frame, began + TURN_F)) : start);
export const stepToward = (dist: number, turn: boolean): number => (dist > 6 ? 0.4 : turn && dist > NEAR ? 0.12 : 0);
/** 0.11.9: the yaw (degrees, 0 = +z, 90 = +x) from m that faces l. */
export const yawTo = (m: { x: number; z: number }, l: { x: number; z: number }): number => (Math.atan2(l.x - m.x, l.z - m.z) * 180) / Math.PI;
/** 0.11.9: one with a turn: pulled in until CLOSE (his own swing does the rest), never held off. */
export const closeIn = (m: { x: number; z: number }, l: { x: number; z: number }, speed = 5): { x: number; y: number; z: number } | null => {
  const dx = l.x - m.x, dz = l.z - m.z, d = Math.hypot(dx, dz);
  return d > CLOSE ? { x: (dx / d) * speed, y: 0, z: (dz / d) * speed } : null;
};
export const ringPush = (m: { x: number; z: number }, l: { x: number; z: number }, speed = 4): { x: number; y: number; z: number } | null => {
  const dx = m.x - l.x, dz = m.z - l.z, d = Math.hypot(dx, dz);
  if (d < 0.01) return { x: speed, y: 0, z: 0 };
  if (d < NEAR) return { x: (dx / d) * speed, y: 0, z: (dz / d) * speed };
  if (d > FOLLOW) return { x: (-dx / d) * speed, y: 0, z: (-dz / d) * speed };
  return null;
};
export const AMBUSH_TEAM = 4;
export const AMBUSH_LINE = "Rhasgar: \"Three stones, little thief? They're mine. Minions, to me!\"";

/** A roaming team, once every unlocked roaming kind has been met: 2 of them, on a 25% roll (`roll` 0..1, `pick`
 *  0..1 chooses the pair). Else null: one alone (pickKind). */
/** 0.9: after three temple medallions they gang up, the ones Link has met alone: 2 at 3 medallions, 3 at 5, all
 *  at 6. `pick` 0..1 picks where the team starts in the list. (`_roll`: kept for the call site.) */
export const teamSize = (p: Progress): number => (p.temples.length >= 3 ? 3 : p.temples.length >= 1 ? 2 : 0);   // 0.9.2: pairs from the Forest Medallion, all three from the third
export const roamingTeam = (s: Story, p: Progress, _roll: number, pick: number): Kind[] | null => {
  const ok = KINDS.filter((k) => k.roams && unlocked(k, p) && s.met.includes(k.id));
  const n = Math.min(teamSize(p), ok.length);
  if (n < 2) return null;
  const i = Math.floor(pick * ok.length) % ok.length;
  return Array.from({ length: n }, (_, j) => ok[(i + j) % ok.length]);
};

// --- rupee stakes ---
/** What a win pays (0.11.30, asked by the player): alone 50 to 100 by level; a team 30 and 10 a member on top. */
export const reward = (level: number, members: number): number =>
  50 + 5 * Math.min(10, Math.max(0, level)) + (members > 1 ? 30 + 10 * members : 0);
/** 0.11, asked by the player: rupees taken back once from a save paid at the old rates (never below 0, no debt). */
export const CLAWBACK = 125;
/** What a loss takes: alone 40 and 10 a level, a team 150. */
export const stake = (level: number, members: number, child = false): number =>   // 0.11.11: a team against the child 40 (the user: 150 too harsh)
  members > 1 ? (child ? 40 : 150) : 40 + 10 * Math.min(10, Math.max(0, level));
/** Rupees in, debt first: a gain pays the debt before it reaches the wallet (held to its size). */
export const gain = (rupees: number, debt: number, amount: number, wallet: number): { rupees: number; debt: number } => {
  const toDebt = Math.min(debt, amount);
  return { rupees: Math.min(wallet, rupees + amount - toDebt), debt: debt - toDebt };
};
/** Rupees out: what the wallet cannot pay becomes debt (the game shows no wallet below 0). */
export const take = (rupees: number, debt: number, amount: number): { rupees: number; debt: number } =>
  ({ rupees: Math.max(0, rupees - amount), debt: debt + Math.max(0, amount - rupees) });

/** 0.11.6: a beaten Link's stake, waiting for play: at the game over the wallet reads 0 and cannot be written, and
 *  the continue reloads the save's data (the debt with it). Taken once play is back, from that save slot only. */
export type Stake = { slot: number; amount: number; by: string };
export const dueStake = (s: Stake | null, slot: number | null, playing: boolean, rupees: number | null | undefined, debt: number): { rupees: number; debt: number } | null =>
  s && playing && rupees != null && slot === s.slot ? take(rupees, debt, s.amount) : null;

/** Team talk: what one says when it comes (`first`: its first time), or when they come together. */
export const LINES: Record<string, { first: string; again: string }> = {
  Rhasgar: { first: "Rhasgar: \"So you are the one the others whisper about.\"", again: "Rhasgar: \"Gorrak said you were slow. He lied.\"" },
  Gorrak: { first: "Gorrak howls. The pack falls silent.", again: "Gorrak circles you, white fur bristling." },
  Bones: { first: "The Bone Brothers: \"Two of us. One of you. Clack clack.\"", again: "The Bone Brothers: \"We told the others where you sleep.\"" },
  Vessa: { first: "Vessa: \"Lord Ganondorf sends his regards.\"", again: "Vessa: \"The fools could not finish you. I will.\"" },
  Zorlak: { first: "Zorlak: \"The river is ours now, little hero.\"", again: "Zorlak: \"The water remembers you. So do I.\"" },
  Captain: { first: "Captain Varek: \"I swore an oath to Hyrule once. Ganondorf pays better.\"", again: "Captain Varek: \"Kneel, boy.\"" },
  Shadow: { first: "Shadow Link: \"...\"", again: "Shadow Link: \"...\"" },
  Grumm: { first: "Grumm: \"I was hatched in the crater's fire, boy. Your blade will not bite.\"", again: "Grumm: \"Back again? My flames remember you.\"" },
};
export const TEAM_LINE = "\"Together, then!\" The nemeses have joined forces.";

// --- 0.8.0: random encounters and first visits ---
/** Each roaming kind's chance (0..1) to come when Link enters a place: the settings' defaults. */
export const CHANCE: Record<string, number> = { Bones: 0.25, Rhasgar: 0.15, Gorrak: 0.2 };   // 0.11: rarer (the player found Rhasgar too frequent)   // 0.9: Rhasgar the main one

/** On entering `map`: which kinds may come. A first visit at this age (once tracking has begun) brings one for sure
 *  (any unlocked roaming kind, no cooldown); else each unlocked roaming kind rolls its own chance, and only after
 *  the 90 s cooldown. `rolls[id]` 0..1. Also returns the story with the map marked seen (tracking begun). */
/** The map counted as seen at this age (0.11.5: every entry, a story meeting's too: before, a raid's map stayed
 *  "first visit" for ever, so beating Zorlak at Zora's Domain was followed by a doubled first-visit roll there). */
export const visit = (s: Story, map: string, adult: boolean): Story => {
  const seen = adult ? s.adult : s.child;
  return { ...s, tracking: true, ...(seen.includes(map) ? {} : adult ? { adult: [...s.adult, map] } : { child: [...s.child, map] }) };
};
export const onEnter =(s: Story, map: string, adult: boolean, p: Progress, chance: Record<string, number>,
  rolls: Record<string, number>, cooled: boolean): { story: Story; first: boolean; kinds: string[] } => {
  const first = s.tracking && !(adult ? s.adult : s.child).includes(map);
  const story = visit(s, map, adult);
  if (quiet(map)) return { story, first, kinds: [] };
  const open = KINDS.filter((k) => k.roams && unlocked(k, p));
  if (!cooled) return { story, first, kinds: [] };   // 0.11: a first visit no longer brings one for sure, only twice the chance
  return { story, first, kinds: open.filter((k) => (rolls[k.id] ?? 1) < (chance[k.id] ?? 0) * (first ? 2 : 1)).map((k) => k.id) };
};

/** 0.9.1: after the game says Link died, what it was: his life back in play = a fairy revived him; still down after
 *  `waitS` seconds = beaten (a game over); else wait. */
export const afterFall = (life: number, playing: boolean, seconds: number, waitS = 15): "revived" | "beaten" | "wait" =>
  life > 0 && playing ? "revived" : seconds > waitS ? "beaten" : "wait";

/** 0.9.2: the 50 rupees a fairy revive wrongly took at Zora's River (0.9.0) given back once. Rupees and this story
 *  are saved together, so a save that kept that visit (`zora`) kept the loss too; one that did not, lost nothing. */
export const REFUND = 50;
export const owesRefund = (s: Story): boolean => s.zora && !s.refunded;

// --- 0.9.2: pursuit ---
/** A roaming nemesis Link walked away from (not beaten, Link not fallen) hunts him: it comes at every entry, no chance
 *  roll, no cooldown, until he beats it. */
export const hunt = (s: Story, ids: string[]): Story =>
  ({ ...s, hunting: [...new Set([...s.hunting, ...ids.filter((id) => kind(id).roams)])] });
export const unhunt = (s: Story, ids: string[]): Story => ({ ...s, hunting: s.hunting.filter((id) => !ids.includes(id)) });
/** 0.11.21: "if i get out then the 100% translate to the respective boss from the area": the nemesis of an area
 *  (the one a pursuit brings back, whoever was fled). The child meets only his own gang (Rhasgar, Gorrak, the Bone
 *  Brothers); Zorlak, Grumm, Vessa and Varek are the adult's. */
export const areaBoss = (map: string, adult: boolean, p: Progress): string =>
  /^(Graveyard|BottomOfTheWell)/.test(map) ? "Bones"
  : /^(KokiriForest|LostWood|SacredForestMeadow)/.test(map) ? "Gorrak"
  : adult && /^(ZoraDomain|ZoraRiver|ZoraFountain|LakeHylia|IceCavern)/.test(map) ? "Zorlak"
  : adult && /^(GoronCity|DeathMountain)/.test(map) ? "Grumm"
  : adult && /^(Gerudo|DesertColossus|HountedWasteland)/.test(map) ? "Vessa"
  : adult && /^(KakarikoVillage|Market)/.test(map) && varekDue(p) ? "Captain"
  : "Rhasgar";
/** 0.11.21: two nemeses at once (a dual raid): rarer than a single one: 12 % of the rolls that brought two or more. */
export const DUAL = 0.12;
/** 0.11.22: a team's members spawn this far from the first (round it, each at its own angle). */
export const TEAM_GAP = 3.2;
/** 0.11.23: the life a re-made member gets: as it was when the game took it (never over its max), or null (untouched). */
export const keptLife = (was: number | undefined, max: number | null | undefined): number | null =>
  was != null && was > 0 ? (max != null && max > 0 ? Math.min(was, max) : was) : null;
export const soloOrDual = (ids: readonly string[], roll: number): string[] => ids.slice(0, ids.length > 1 && roll < DUAL ? 2 : 1);
/** Which hunters come into `map` (never a boss room; a locked one waits). */
export const pursuers = (s: Story, p: Progress, map: string): Kind[] =>
  quiet(map) ? [] : KINDS.filter((k) => s.hunting.includes(k.id) && unlocked(k, p));

// --- 0.11: the story told in lines (shown one after another; the game's own NPC texts are never changed) ---
export const SCRIPT: Record<string, string[]> = {
  castle: [
    "Captain Varek: \"So the forest boy made it this far. Rhasgar, you said he was nothing.\"",
    "Rhasgar: \"He... got lucky, Captain.\"",
    "Vessa: \"Lucky twice is a pattern. I told you.\"",
    "Captain Varek: \"Every raid, every rupee, every village burned: my orders. Now you meet the one who gave them.\"",
  ],
  shadow: ["Captain Varek: \"Then take the last gift of our master. Rise, shadow!\""],
  ganonBeaten: ["Captain Varek: \"The Guard... will remember my name...\"", "Vessa: \"Run, Rhasgar! Tell the master!\""],
  terrorFled: ["Rhasgar: \"The Captain will hear of this, boy.\""],
  zoraFear: ["A Zora whispers: \"A lizard warrior and his gang took the river. They said a captain sent them.\""],
  zoraFreed: ["The Zoras cheer: the river is free of Rhasgar's gang."],
  goronFear: ["A Goron grumbles: \"Strange brutes on the mountain, brother. They work for some human captain.\""],
  goronFreed: ["The Gorons cheer: the mountain is free of Rhasgar's gang!"],
  hylianFear: ["A guard whispers: \"The Captain? He left the Guard the night the castle fell. Now he hunts for Ganondorf.\""],
  hylianFreed: ["Captain Varek: \"Fall back! This is not over, boy. The shadow you fought in the lake answers to me now.\""],
  townFear: ["Townsfolk whisper: \"A captain of the Guard was seen with lizard men at night...\""],
};

// --- 0.11: Ganon's Castle trial rooms, by position (one map). Room centres read from the game's own placements of
// InsideGanonCastle (Land_InsideGanonCastle_RoomNN and the EftLoc_..._SageRoom_* locators; x, z in metres). ---
export const TRIAL_ROOMS: Record<string, [number, number][]> = {
  Forest: [[22.9, 19.5], [38.9, 47.3], [45.2, 58.1], [52.7, 71.2]],
  Water: [[50.3, -21], [79.4, -21], [93.3, -21], [108.4, -21]],
  Shadow: [[39.3, -90], [62.3, -129.8], [69.9, -142.9]],
  Fire: [[-30.7, -75.2], [-49.5, -98.7], [-57, -111.7]],
  Light: [[-40.5, -21], [-48, -21], [-56.4, -21], [-100, -21], [-115.2, -21]],
  Spirit: [[-22.3, 18.6], [-41.4, 28.6], [-34.6, 45.5], [-42.2, 58.5]],
};
/** 0.11.8: the Temple of Time grounds inside Market_Child (dump Banc/Market/Market_Child_Static: the gossip stones'
 *  garden at x 39, the building x 81..138 along z -34, the Door of Time at x 118): the garden, the steps and inside.
 *  ponytail: a box from the dump, not the game's own area; widen it if Link stands at the temple and nothing comes. */
export const atTemple = (x: number, z: number): boolean => x >= 32 && x <= 150 && z >= -80 && z <= 10;
/** 0.11.17: Captain Varek's Hylian (Kakariko) raid: "no he is before the shadow temple": once the Forest, Fire and
 *  Water medallions are held (Kakariko is the Shadow Temple's village, so he comes before it); every entry until beaten,
 *  even past the Shadow medallion. He also leads the final gang in Ganon's Castle and guards the Light trial. */
/** 0.11.28: Varek, the gang's true leader, is the finale: after the six medallions (his raid also waits for the
 *  Castle Town gang and Shadow Link there: storyMeeting). Was: three medallions, before the Shadow Temple. */
export const varekDue = (p: Progress): boolean => allSix(p);
/** 0.11.17: "when I just become an adult only shadow link at the light temple that first time": the first adult
 *  fight is Shadow Link in the Temple of Time (Market_Adult, the temple box), every entry there until beaten. */
export const awakenDue = (map: string, adult: boolean, s: Story, x: number, z: number): boolean =>
  map === "Market_Adult" && adult && !s.awaken && atTemple(x, z);
/** 0.11.17: until that Shadow Link is beaten, no other nemesis comes to the adult (roamers, raids, hunters, meetings). */
export const awakenHolds = (adult: boolean, s: Story): boolean => adult && !s.awaken;
/** 0.11.17: "i cannot get out until i beat him": the temple floor Link is put back on (the Door of Time hall). */
/** 0.11.17: Shadow Link (and his phantoms) is never stepped, pulled or turned: he mirrors Link and closes in himself;
 *  the steps and pulls lost him his footing in the temple (he fell through the floor again and again). */
export const movesAlone = (type: string | undefined): boolean => type === "Enemy_MiddleBoss_DarkLink";
/** 0.11.19: "the townsfolk message always appears": a rumour line once a save (by its key). */
export const heardOnce = (s: Story, key: string): Story | null => (s.heard.includes(key) ? null : { ...s, heard: [...s.heard, key] });
/** 0.11.19: "the messages to also appear as dialogue options from npcs ... for each one of the nemesis": the
 *  townspeople's lore, told when Link stands by one of them (the game's own text hook, game.textShown, is a preview
 *  not in this build). Each line once a save; where it is told: the map prefixes. */
export const LORE: readonly { id: string; maps: readonly string[]; lines: readonly string[] }[] = [
  { id: "Rhasgar", maps: ["Market_", "KakarikoVillage_"], lines: [
    "\"A lizard man in a red sash leads the gang. Rhasgar, they call him. He robs travellers on the field.\"",
    "\"Rhasgar lunges, then guards. Strike him right after his lunge, while his shield is down.\"",
    "\"They say Rhasgar was a gate guard once, until Ganondorf's gold bought his blade.\""] },
  { id: "Gorrak", maps: ["Market_", "KokiriForest_", "LostWood_"], lines: [
    "\"A white wolf leads the forest's Wolfos now. Gorrak, the hunters call him. He runs with the Captain's gang.\"",
    "\"Gorrak blocks with his claws. Wait for him to leap, then strike. Fire burns his white coat badly.\"",
    "\"They say Gorrak came down from the frozen peaks the winter the Deku Tree fell ill.\""] },
  { id: "Bones", maps: ["Graveyard_", "KakarikoVillage_"], lines: [
    "\"Two skeleton swordsmen rise from the graves at night. The Bone Brothers, Dampe calls them.\"",
    "\"Bombs break old bones. The Bone Brothers hate them.\"",
    "\"The brothers were Hylian soldiers, long dead. Someone woke them for a captain's war.\""] },
  { id: "Zorlak", maps: ["ZoraDomain_", "ZoraFountain_", "ZoraRiver_"], lines: [
    "\"Zorlak the Drowned fouls our river. He serves the lizard warrior.\"",
    "\"Zorlak is strongest in the water. Fight him on dry stone.\""] },
  { id: "Grumm", maps: ["GoronCity_", "DeathMountainTrail_"], lines: [
    "\"A great fire lizard took the mountain path, brother! Grumm, the gang calls it. The Captain's beast.\"",
    "\"Grumm breathes fire, brother. Step aside when it rears, then strike its tail.\"",
    "\"Grumm hatched in the crater the day Volvagia woke. A bomb in its mouth would hurt it, brother.\""] },
  { id: "Vessa", maps: ["GerudoFortress_", "GerudoValley_", "DesertColossus_"], lines: [
    "\"Vessa was one of us, until she swore her blades to Ganondorf alone.\"",
    "\"Vessa's twin blades are fast. Keep your shield up and wait for her to tire.\""] },
  { id: "Captain", maps: ["Market_", "KakarikoVillage_"], lines: [
    "\"Captain Varek of the Hylian Guard left the night the castle fell. Now he hunts for Ganondorf.\"",
    "\"Varek wears iron, heavy and slow. Make him swing, then strike his back.\"",
    "\"Every raid, every burned barn: Varek gave the orders. Rhasgar only carries them out.\""] },
  { id: "Shadow", maps: ["KakarikoVillage_", "Market_Adult"], lines: [
    "\"A dark copy of a boy in green was seen in the Temple of Time. It moves as you move.\"",
    "\"The shadow copies your moves. Change your rhythm and catch it off guard.\""] },
];
/** 0.11.19: the next lore line to tell on this map: the first not heard this save (key "lore.<id>.<n>"), or null. */
export const nextLore = (map: string, s: Story): { key: string; text: string } | null => {
  for (const l of LORE) if (l.maps.some((m) => map.startsWith(m)))
    for (let i = 0; i < l.lines.length; i++) { const key = `lore.${l.id}.${i}`; if (!s.heard.includes(key)) return { key, text: l.lines[i] }; }
  return null;
};
export const TEMPLE_FLOOR = { x: 100, y: 104.3, z: -34 } as const;
/** 0.11.27: inside the temple, for the Shadow Link fight's lock (the user: "i still can leave the temple against
 *  shadow link ... block all entries to the sword chamber and the out"): atTemple also holds the garden and the
 *  steps, so walking out the door never counted. The hall only, from the dump's placements along z -34: the yard
 *  (music at x 65.8) out, the floor (x 100) in, the Door of Time (x 118.4) and the Master Sword (x 137.6) out.
 *  ponytail: the hall's width (|z + 34| <= 18) and its door (x 80) are estimates; the fight's position log
 *  ("awaken pos") gives the real walls. Pure: tested. */
export const insideTemple = (x: number, z: number): boolean => x >= 80 && x <= 115 && Math.abs(z + 34) <= 18;
/** 0.11.8: the user's rule: the rebel captain, Varek, is the last nemesis before Link first grows up: the child with the
 *  three stones meets him AT the Temple of Time (in front of Link) before the Door of Time opens, every entry until beaten. */
export const rebelDue = (map: string, adult: boolean, p: Progress, s: Story, x: number, z: number): boolean =>
  map === "Market_Child" && !adult && (p.stones ?? 0) >= 3 && !p.door && !s.rebel && atTemple(x, z);
/** Which trial room Link is in (null: the central hall, the entrance, the tower above, or too far from any). */
export const roomAt = (x: number, y: number, z: number): string | null => {
  if (y > 120 || Math.hypot(x, z) < 16) return null;
  let best: string | null = null, d = 22;
  for (const [room, pts] of Object.entries(TRIAL_ROOMS)) for (const [px, pz] of pts) {
    const e = Math.hypot(x - px, z - pz);
    if (e < d) { d = e; best = room; }
  }
  return best;
};
/** Each trial room's mini-boss: one nemesis, once a save until beaten. */
export const TRIAL_BOSS: Record<string, string> = { Forest: "Gorrak", Water: "Zorlak", Shadow: "Bones", Fire: "Grumm", Light: "Captain", Spirit: "Vessa" };

// --- 0.11.1: ammo as a reward too (only kinds Link has a container for) ---
export const AMMO: { item: string; bags: string[]; solo: number; team: number; name: string }[] = [
  { item: "Item_Arrow_Normal", bags: ["Item_Quiver_Small", "Item_Quiver_Medium", "Item_Quiver_Large"], solo: 10, team: 20, name: "arrows" },
  { item: "Item_DekuSeed", bags: ["Item_BulletBag_Small", "Item_BulletBag_Medium", "Item_BulletBag_Large"], solo: 10, team: 20, name: "Deku seeds" },
  { item: "Item_Bomb", bags: ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"], solo: 5, team: 10, name: "bombs" },
  { item: "Item_DekuNut", bags: ["Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"], solo: 5, team: 10, name: "Deku nuts" },
  { item: "Item_DekuStick", bags: ["Item_StickBag_Small", "Item_StickBag_Medium", "Item_StickBag_Large"], solo: 3, team: 5, name: "Deku sticks" },
];
/** One ammo kind Link can carry (`held(item)` > 0 for a bag), picked by `pick` 0..1; null when he has none. */
export const ammoReward = (held: (item: string) => number, members: number, pick: number): { item: string; count: number; name: string } | null => {
  const open = AMMO.filter((a) => a.bags.some((b) => held(b) > 0));
  if (!open.length) return null;
  const a = open[Math.min(open.length - 1, Math.floor(pick * open.length))];
  return { item: a.item, count: members > 1 ? a.team : a.solo, name: a.name };
};

// --- 0.11.3: Vessa (a Gerudo thief underneath) never reaches 0: her death runs the game's own Gerudo defeat event ---
/** Frames until the next try after a spawn came back empty, or null: given up (3 tries a map). */
export const respawnIn = (tries: number): number | null => (tries < 3 ? 120 : null);
export const GERUDO ="Enemy_MiddleBoss_GerudoThief", GERUDO_OUT = 8;
/** The per-hit cap on a kind's damage rule: Vessa's, only while the map has no thieves of its own (a rule matches by
 *  type, never by key: d.ts DamageWhere.target; it would cap theirs too). */
export const capFor = (base: string, mapThieves: boolean): number | undefined => (base === GERUDO && !mapThieves ? GERUDO_OUT - 1 : undefined);
/** The tracked fight member a hit takes out early: the hit actor's key must be one of the fight's own (never a map
 *  thief), up, a Gerudo underneath, hit by Link down to 1..GERUDO_OUT (life 0 has already run the game's event). */
export const gerudoOut = <M extends { id: string; key: string; down: boolean }>(members: readonly M[], key: string, life: number, sourceKind: string | null): M | undefined =>
  sourceKind === "player" && life > 0 && life <= GERUDO_OUT ? members.find((x) => x.key === key && !x.down && kind(x.id).base === GERUDO) : undefined;
