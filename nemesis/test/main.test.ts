// Nemesis 0.11.3 review checks over the fake game: the one-fight test pick, Vessa's cap and her early exit.
import type { Tests } from "longshot/testing";
import { GERUDO, GERUDO_OUT, capFor, gerudoOut, fromStoredStory, onEnter, storyMeeting, storyWon, TEMPLE_GANG, kind, keptLife, TEAM_GAP, areaBoss, soloOrDual, DUAL, heardOnce, nextLore, LORE, movesAlone, varekDue, awakenDue, awakenHolds, quiet, fieldCap, linkHitScale, roomLeft, roamBlocked, fullHearts, actorsFor, KINDS, TEMPLE_TOUGH, MINION_HIT, restored, stake, rebelDue, atTemple, rebelHitCap, visit, respawnIn, dueStake, minionCap, underground, attackers, engaged, holdTurn, stepToward, ringPush, closeIn, yawTo, TURN_F, MINION_WAVES, MAX_ACTORS, journal, companion, fromStoredPack, insideTemple } from "../src/logic.ts";

const nem = (game: { logs: { text: string }[] }) => game.logs.map((l) => l.text).filter((t) => t.startsWith("nemesis:"));

export default {
  "Vessa's cap: 7 a hit with no thief of the map's, none with one (the rule would reach them); other kinds none": (_g, assert) => {
    assert.equal(capFor(GERUDO, false), GERUDO_OUT - 1);
    assert.equal(capFor(GERUDO, true), undefined);
    assert.equal(capFor("Enemy_IronKnuckle_Silver", false), undefined);
  },

  "Vessa's early exit: only the tracked member, up, hit by Link to 1..8; never a map thief, never at 0": (_g, assert) => {
    const members = [{ id: "Vessa", key: "v1", down: false }, { id: "Captain", key: "c1", down: false }];
    assert.equal(gerudoOut(members, "v1", 5, "player")?.id, "Vessa");
    assert.equal(gerudoOut(members, "thief", 5, "player"), undefined, "a thief of the map's own (not a member)");
    assert.equal(gerudoOut(members, "v1", 9, "player"), undefined, "above the line");
    assert.equal(gerudoOut(members, "v1", 0, "player"), undefined, "at 0 the game's event already ran");
    assert.equal(gerudoOut(members, "v1", 5, "other"), undefined, "not Link's hit");
    assert.equal(gerudoOut(members, "c1", 5, "player"), undefined, "not a Gerudo underneath");
    assert.equal(gerudoOut([{ id: "Vessa", key: "v1", down: true }], "v1", 5, "player"), undefined, "already down");
  },

  "0.11.5: a regional raid (a new nemesis) comes only to the adult; a child meets none": (_g, assert) => {
    const s = fromStoredStory(undefined);
    const p = { temples: ["Forest", "Fire", "Water"], light: false, requiem: false, adult: false, stones: 3 };
    assert.equal(storyMeeting("ZoraDomain_Child", false, p, s), null, "child Link at Zora's Domain: no Zorlak");
    assert.equal(storyMeeting("ZoraDomain_Adult", true, { ...p, adult: true }, s)?.id, "terror", "adult Link: Zorlak's raid");
  },

  "0.11.5: a visit counts once per age, from any entry (a raid's map is no longer 'first visit' for ever)": (_g, assert) => {
    const s = visit(fromStoredStory(undefined), "ZoraDomain_Child", false);
    assert.ok(s.child.includes("ZoraDomain_Child") && s.tracking);
    assert.equal(visit(s, "ZoraDomain_Child", false).child.length, s.child.length, "a second entry adds nothing");
    assert.ok(!visit(s, "ZoraDomain_Child", false).adult.includes("ZoraDomain_Child"), "per age");
    const e = onEnter(s, "ZoraDomain_Child", false, { temples: [], light: false, requiem: false }, { Rhasgar: 0.1 }, { Rhasgar: 0.15 }, true);
    assert.equal(e.first, false, "after the raid there, a later entry is no first visit");
  },

  "0.11.5: an empty spawn is tried again 2 s on, 3 times a map, then given up": (_g, assert) => {
    assert.deepEqual([0, 1, 2, 3].map(respawnIn), [120, 120, 120, null]);
  },

  "0.11.6: a minion takes 3+ hits from Link whatever the sword, more as Rhasgar grows": (_g, assert) => {
    for (const max of [8, 12, 24, 48]) for (const lv of [0, 3, 9, 20]) {
      const cap = minionCap(max, lv);
      assert.ok(cap >= 1 && Math.ceil(max / cap) >= 3, `max ${max} level ${lv}: cap ${cap}`);
    }
    assert.ok(minionCap(24, 9) < minionCap(24, 0), "a stronger Rhasgar: more hits");
    assert.deepEqual(MINION_WAVES.map((w) => w.length), [2, 1], "0.11.13: 2 Wolfos, then a Moblin alone (too many enemies)");
    assert.ok(MINION_WAVES.every((w) => w.length + 1 <= fieldCap(false)), "each wave fits beside Rhasgar in the child's 3");
    for (const m of ["SageRoom", "LizalfosStage", "DarkLinkStage", "GanonStage", "BossRushIntervalRoom", "Demo_ShootingLocation_Tapestry_ED", "EnemyMuseum", "FinalBattleField", "CrumblingGanonCastle"]) assert.ok(quiet(m), `0.11.16: no nemesis in ${m}`);
    for (const m of ["Market_Child", "HyruleField_Adult", "KakarikoVillage_Adult", "InsideGanonCastle", "ForestTemple"]) assert.ok(!quiet(m), `${m}: nemeses may come`);
    assert.ok(roamBlocked(null, 1) && !roamBlocked(null, 0) && !roamBlocked("shadow", 1), "0.11.16: no roamer beside SE's Shadow Link; story meetings go on");
    assert.equal(roomLeft(true, 1, 0, 1), 2, "Shadow Link counts in the adult's 4"); assert.equal(roomLeft(false, 1, 2, 0), 0); assert.equal(roomLeft(true, 3, 1, 1), 0, "never below 0");
    assert.ok(["Rhasgar", "Gorrak", "Bones", "Vessa", "Captain"].every((id) => linkHitScale(id) >= 1), "0.11.16: Link's hits never cut below the game's");
    assert.ok(Math.ceil(33 / (2 * linkHitScale("Captain"))) >= 12 && Math.ceil(33 / (2 * linkHitScale("Captain"))) <= 16, "Varek (33) in 12-16 Master Sword hits");
    const s0 = fromStoredStory({}), five = { temples: ["Forest", "Fire", "Water", "Shadow", "Spirit"], light: false, requiem: false } as never;
    assert.ok(awakenDue("Market_Adult", true, s0, 100, -34) && !awakenDue("Market_Adult", true, s0, 0, -34) && !awakenDue("Market_Child", false, s0, 100, -34), "0.11.17: first adult fight: Shadow Link in the temple");
    assert.ok(!awakenDue("Market_Adult", true, storyWon(s0, "awaken"), 100, -34) && awakenHolds(true, s0) && !awakenHolds(true, storyWon(s0, "awaken")) && !awakenHolds(false, s0), "beaten: never again; until then nothing else");
    const six = { temples: ["Forest", "Fire", "Water", "Shadow", "Spirit"], light: true, requiem: false } as never;
    assert.ok(!varekDue({ temples: ["Forest", "Fire", "Water"], light: false, requiem: false } as never) && !varekDue(five) && varekDue(six), "0.11.28: Varek, the final nemesis: the six medallions");
    assert.equal(storyMeeting("KakarikoVillage_Adult", true, { temples: ["Forest"], light: false, requiem: false } as never, storyWon(s0, "awaken"))?.id ?? null, null, "no early Kakariko raid");
    assert.equal(storyMeeting("KakarikoVillage_Adult", true, five, storyWon(s0, "awaken"))?.id ?? null, null, "0.11.28: no raid at five medallions");
    assert.equal(storyMeeting("KakarikoVillage_Adult", true, six, { ...storyWon(s0, "awaken"), boss: true, shadowTown: true })?.id, "terror", "the finale");
    assert.ok(movesAlone("Enemy_MiddleBoss_DarkLink") && !movesAlone("Enemy_Lizalfos") && !movesAlone(undefined), "0.11.17: Shadow Link never stepped or pulled");
    const h1 = heardOnce(fromStoredStory({}), "townFear"); assert.ok(h1 && heardOnce(h1, "townFear") === null, "0.11.19: the townsfolk line once a save");
    assert.deepEqual(fromStoredStory(JSON.parse(JSON.stringify(h1))).heard, ["townFear"], "kept in the save");
    for (const id of ["Rhasgar", "Gorrak", "Bones", "Zorlak", "Grumm", "Vessa", "Captain", "Shadow"]) assert.ok(LORE.some((l) => l.id === id && l.lines.length >= 2), `lore for ${id}`);
    const l0 = nextLore("ZoraDomain_Adult", fromStoredStory({})); assert.equal(l0?.key, "lore.Zorlak.0");
    assert.equal(nextLore("ZoraDomain_Adult", { ...fromStoredStory({}), heard: ["lore.Zorlak.0", "lore.Zorlak.1"] }), null, "each line once"); assert.equal(nextLore("HyruleField_Adult", fromStoredStory({})), null);
    const np = { temples: [], light: false, requiem: false } as never, fw = { temples: ["Forest", "Fire", "Water"], light: false, requiem: false } as never;
    assert.deepEqual(["ZoraDomain_Adult", "GoronCity_Adult", "GerudoValley_Adult", "Graveyard_Adult", "LostWood_Child", "KakarikoVillage_Adult", "HyruleField_Child", "ZoraDomain_Child"].map((m) => areaBoss(m, m.endsWith("Adult"), np)),
      ["Zorlak", "Grumm", "Vessa", "Bones", "Gorrak", "Rhasgar", "Rhasgar", "Rhasgar"], "0.11.21: the area's own nemesis (the child: his gang)");
    assert.equal(areaBoss("KakarikoVillage_Adult", true, { temples: ["Forest", "Fire", "Water", "Shadow", "Spirit"], light: true, requiem: false } as never), "Captain", "0.11.28: Varek once his gate is met (six medallions)"); assert.notEqual(areaBoss("KakarikoVillage_Adult", true, fw), "Captain", "not at three");
    assert.ok(DUAL <= 0.15 && soloOrDual(["Gorrak", "Bones"], 0.5).length === 1 && soloOrDual(["Gorrak", "Bones"], 0.05).length === 2 && soloOrDual(["Gorrak"], 0).length === 1, "a dual raid rarer: 12 %");
    assert.ok(TEAM_GAP >= 3 && 2 * TEAM_GAP * Math.sin(Math.PI / 4) >= 3, "0.11.22: team members at least 3 m apart (a team of 4: neighbours at 90 degrees)");
    assert.ok(keptLife(4, 16) === 4 && keptLife(20, 16) === 16 && keptLife(undefined, 16) === null && keptLife(0, 16) === null && keptLife(4, null) === 4, "0.11.23: a re-made member keeps its life");
    assert.equal(kind("Gorrak").base, "Enemy_Wolfos_White", "0.11.24: no Moblin nemesis"); assert.equal(kind("Grumm").base, "Enemy_Dodongo", "0.11.28: the Iron Knuckle is Varek's alone"); assert.equal(KINDS.filter((k) => k.base.startsWith("Enemy_IronKnuckle")).length, 1, "one Iron Knuckle nemesis");
    assert.ok(new Set(KINDS.map((k) => k.base)).size === KINDS.length && !KINDS.some((k) => k.base.includes("Moblin")), "every nemesis its own body, none a Moblin");
    assert.equal(fieldCap(false), 3); assert.equal(fieldCap(true), 4);
    assert.equal(fullHearts(5, 12), 12, "0.11.14: full hearts before the fight"); assert.equal(fullHearts(12, 12), null, "already full"); assert.equal(fullHearts(null, 12), null, "not read: untouched"); assert.equal(fullHearts(5, 0), null);
    assert.equal(actorsFor(KINDS, fieldCap(false)).length, 3, "a child's team: 3 at most");
  },

  "0.11.6: under the ground only with ground over 1 m above the feet": (_g, assert) => {
    assert.ok(underground(10, 12) && !underground(10, 10.5) && !underground(10, 8));
  },

  "0.11.6: attack turns: two at a time, closest first, a turn ends, the rest held off or pulled in": (_g, assert) => {
    const fs = [{ key: "a", dist: 9 }, { key: "b", dist: 2 }, { key: "c", dist: 4 }, { key: "d", dist: 6 }];
    const on = (t: Record<string, number>, f: number): string[] => fs.filter((x) => engaged(t, x.key, f)).map((x) => x.key).sort();
    const t0 = attackers(fs, {}, 0);
    assert.deepEqual(on(t0, 0), ["b", "c"], "the two closest");
    assert.deepEqual(on(attackers(fs, t0, 100), 100), ["b", "c"], "a turn not over is kept");
    const t1 = attackers(fs, t0, TURN_F / 2);
    assert.deepEqual(on(t1, TURN_F / 2), ["b", "d"], "0.11.9: the second turn ends first: a waiting one goes (the closer, d)");
    const t2 = attackers(fs, t1, TURN_F);
    assert.deepEqual(on(t2, TURN_F), ["a", "d"], "then the closest's turn ends too");
    const r = [{ key: "R", dist: 1 }, { key: "B1", dist: 8 }, { key: "B2", dist: 8.5 }];
    let t: Record<string, number> = {}, swungR = 0;
    const seen = new Set<string>();
    for (let f = 0; f < 12 * TURN_F; f += 30) { t = attackers(r, t, f); if (engaged(t, "R", f)) swungR++; for (const x of r) if (engaged(t, x.key, f)) seen.add(x.key); }
    assert.ok(swungR < 0.8 * (12 * TURN_F / 30), "0.11.9: Rhasgar (closest) does not hold a turn all the time");
    assert.equal(seen.size, 3, "all three swing in turn");
    assert.ok(on(attackers(fs, {}, 0, 2), 0).length <= 2 && Object.keys(attackers([fs[0]], {}, 0)).length === 1);
    const L = { x: 0, z: 0 };
    assert.ok((ringPush({ x: 1, z: 0 }, L)?.x ?? 0) > 0, "too close: pushed out");
    assert.ok((ringPush({ x: 20, z: 0 }, L)?.x ?? 0) < 0, "too far: pulled to Link");
    assert.equal(ringPush({ x: 6, z: 0 }, L), null, "on the ring: its own");
    assert.ok((ringPush({ x: 10, z: 0 }, L)?.x ?? 0) < 0, "0.11.9: 10 m off is pulled in too (waiting ones held 3.5..8 m)");
    assert.ok((closeIn({ x: 6, z: 0 }, L)?.x ?? 0) < 0 && closeIn({ x: 2, z: 0 }, L) === null, "0.11.9: one with a turn closes to 2.5 m");
    {   // 0.11.12: the live bug: a pair hovering 4..5.7 m off held its turn 20 s+; now it ends by 2 turns' length at most
      let t: Record<string, number> = { p: 0 }, f = 0, last = 0;
      for (; f < 5 * TURN_F; f += 2) { const far = f % 60 < 30; t = { p: holdTurn(t.p, 0, f, far) }; if (engaged(t, "p", f)) last = f; }
      assert.ok(last < 2 * TURN_F, `turn over by ${2 * TURN_F} frames whatever the distance (last swinging at ${last})`);
      assert.equal(holdTurn(100, 100, 150, false), 100, "near: its clock runs");
      assert.equal(holdTurn(100, 100, 150, true), 150, "far: held back");
      assert.equal(holdTurn(100, 100, 100 + 3 * TURN_F, true), 100 + TURN_F, "held back one turn at most");
    }
    assert.ok(stepToward(20, false) > stepToward(5, true) && stepToward(5, true) > 0 && stepToward(5, false) === 0 && stepToward(3, true) === 0, "0.11.9: far ones stepped in hard, one on a turn gently, the rest left to their AI");
    assert.ok(Math.abs(yawTo({ x: 0, z: 0 }, { x: 0, z: 5 })) < 1e-9 && Math.abs(yawTo({ x: 0, z: 0 }, { x: 5, z: 0 }) - 90) < 1e-9, "0.11.9: faces Link (0 = +z, 90 = +x)");
  },

  "0.11.6: a beaten Link's stake waits for play, then takes the wallet first (217, 150 owed: 67 left, no debt)": (_g, assert) => {
    const s = { slot: 1, amount: 150, by: "Rhasgar" };
    assert.equal(dueStake(s, 1, false, 0, 0), null, "game over: the wallet reads 0 and is not written: wait");
    assert.equal(dueStake(s, 1, true, null, 0), null, "wallet not readable: wait");
    assert.deepEqual(dueStake(s, 1, true, 217, 0), { rupees: 67, debt: 0 }, "play back: 217 - 150");
    assert.deepEqual(dueStake(s, 1, true, 100, 20), { rupees: 0, debt: 70 }, "short: the rest owed, on the old debt");
    assert.equal(dueStake(s, 2, true, 217, 0), null, "another save slot: not this one's");
    assert.equal(dueStake(null, 1, true, 217, 0), null);
  },

  "0.11.8: the child's last fight (Rhasgar and the Bone Brothers): at the Temple of Time, 3 stones, before the Door of Time, until beaten": (_g, assert) => {
    const s = fromStoredStory(undefined), kid = { temples: [], light: false, requiem: false, adult: false, stones: 3 };
    assert.ok(rebelDue("Market_Child", false, kid, s, 118, -34), "inside, at the Door of Time");
    assert.ok(rebelDue("Market_Child", false, kid, s, 60, -34) && rebelDue("Market_Child", false, kid, s, 39, -8), "the steps, the gossip stones' garden");
    assert.ok(!rebelDue("Market_Child", false, kid, s, 0, 58) && !rebelDue("Market_Child", false, kid, s, -20, 10), "not in the Market square or at its entrance");
    // placements from the dump (Market_Child_Static): every temple one inside, every Market shop door outside
    for (const [n, x, z] of [["gossip stone", 39.4, -5.1], ["gossip stone", 39.4, -11.9], ["temple yard music", 65.8, -33.7], ["temple ground", 45.2, -34], ["Door of Time", 118.4, -34], ["spiritual stones", 117.9, -36.8], ["Master Sword", 137.6, -34]] as const)
      assert.ok(atTemple(x, z), n);
    for (const [n, x, z] of [["mask shop", 9.7, -11.9], ["potion shop", 15, 6.6], ["bazaar", 13, 17.4], ["bombchu shop", -23.1, 25.7], ["shooting gallery", -14.2, -7.9], ["house", -51.1, 23.9]] as const)
      assert.ok(!atTemple(x, z), n);
    assert.equal(storyMeeting("Market_Child", false, kid, s), null, "no map-entry meeting any more");
    assert.ok(!rebelDue("Market_Child", false, { ...kid, stones: 2 }, s, 118, -34), "not before the third stone");
    assert.ok(!rebelDue("Market_Child", false, { ...kid, door: true }, s, 118, -34), "not once the Door of Time is open");
    assert.ok(!rebelDue("Market_Child", true, kid, s, 118, -34) && !rebelDue("Market_Adult", false, kid, s, 118, -34), "the child only");
    assert.ok(!rebelDue("Market_Child", false, kid, storyWon(s, "rebel"), 118, -34), "beaten: once a save");
    assert.ok(storyWon(s, "rebel").rebel && fromStoredStory({ rebel: true }).rebel && !s.rebel, "kept in the save");
    assert.deepEqual(TEMPLE_GANG, ["Rhasgar"], "0.11.11: Rhasgar and minions, not child Varek nor the Bone Brothers");
    assert.ok(TEMPLE_TOUGH.life > 1 && TEMPLE_TOUGH.damage > 1 && MINION_HIT > 1, "0.11.11: a tougher Rhasgar, harder minions");
    assert.equal(restored(268, 500), 418, "0.11.11: the rupees back"); assert.equal(restored(418, 500), 418, "not doubled"); assert.equal(restored(450, 500), 450, "never lowered"); assert.equal(restored(50, 99), 99, "held to the wallet");
    assert.equal(stake(2, 4, true), 40); assert.equal(stake(2, 4), 150, "0.11.11: a team against the child takes 40");
    // 0.11.9: the live bug: Link at 24 life (6 hearts) fell to one 24 swing; held to a quarter, he takes 4 at least
    assert.equal(rebelHitCap(24), 6);
    for (const life of [12, 24, 40, 80]) assert.ok(rebelHitCap(life) * 3 < life, `${life}: 3 hits never kill`);
    assert.equal(rebelHitCap(0), 4, "no life read: one heart");
  },

  "0.11.7: no Nemesis Shadow Link while Link is a child, on any map, at any progress": (_g, assert) => {
    const all = { ...fromStoredStory(undefined), gang: true, boss: true, regions: ["zora", "goron", "hylian"], met: ["Bones", "Rhasgar", "Gorrak", "Vessa"], vessa: 2 };
    const p = { temples: ["Forest", "Fire", "Water", "Shadow", "Spirit"], light: true, requiem: true, adult: false, stones: 3, door: true };
    for (const m of ["Market_Child", "InsideGanonCastle", "KakarikoVillage_Child", "HyruleField_Child"]) assert.notEqual(storyMeeting(m, false, p, all)?.id, "shadow", m);
  },

  "test pick: no story meeting and no roll besides it, on any map": async (game, assert) => {
    if (game.isReal) return;
    game.setSetting("testMeet", 1).setSetting("every", true).enterMap("KokiriForest_Adult", { age: "adult" }).setPlayer({ life: 12, maxLife: 12 });
    await game.frames(60);
    game.enterMap("HyruleField_Adult", { age: "adult" });
    await game.frames(60);
    game.enterMap("KokiriForest_Adult", { age: "adult" });
    await game.frames(60);
    const lines = nem(game);
    assert.ok(lines.some((t) => t.includes("test Rhasgar comes")), JSON.stringify(lines));
    assert.ok(!lines.some((t) => /one may come|not now|story meeting/.test(t)), JSON.stringify(lines));
  },
  "0.11.26 journal: every nemesis, not met / met / hunting you / beaten": (_g, assert) => {
    const story = { ...fromStoredStory(null), met: ["Rhasgar", "Gorrak"], hunting: ["Gorrak"] };
    const pack = fromStoredPack({ Bones: { level: 2, mapsSince: 0, killsSince: 0, paid: ["KokiriForest"], lost: [] } }, null);
    const j = journal(pack, story);
    assert.equal(j.length, KINDS.length);
    const st = (id: string) => j.find((r) => r.id === id)?.status;
    assert.equal(st("Rhasgar"), "met"); assert.equal(st("Gorrak"), "hunting you"); assert.equal(st("Bones"), "beaten"); assert.equal(st("Shadow"), "not met");
    assert.ok(j.every((r) => r.where.length > 0 && r.name.length > 0));
    assert.equal(j.find((r) => r.id === "Bones")?.pay, 60, "0.11.30: what the page says it pays");
    assert.deepEqual([fromStoredStory(null).gift, fromStoredStory({ debt: 72, fresh: true }).gift, fromStoredStory({ gift: true }).gift], [true, false, true], "the gift: once, only for a save from before");
  },
  "0.11.27: the Shadow Link lock: the garden by the door is outside, the temple floor inside": (_g, assert) => {
    assert.ok(atTemple(32.9, -7.1) && !insideTemple(32.9, -7.1), "where the meeting starts (the garden edge) is outside");
    assert.ok(insideTemple(100, -34), "the temple floor");
    assert.ok(!insideTemple(65.8, -33.7) && !insideTemple(118.4, -34) && !insideTemple(137.6, -34), "the yard, the Door of Time and the Master Sword are out");
  },
  "0.11.28: the Captain is the gang's leader and the last nemesis": (_g, assert) => {
    for (let i = 0; i < 10; i++) assert.notEqual(companion("Zorlak", true, 0, i / 10), "Captain", "never joins an early raid");
    const rows = journal({} as never, fromStoredStory({}));
    assert.equal(rows[rows.length - 1].id, "Captain", "last on the Nemeses page");
    assert.equal(linkHitScale("Grumm"), 0.5, "Grumm (6 life) takes ~6 Master Sword hits");
  },
} satisfies Tests;
