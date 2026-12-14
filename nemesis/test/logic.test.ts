// Nemesis tests: `Longshot.exe mod test` runs them headless over a fake game.
import type { Tests } from "longshot/testing";
import { KINDS, MAX_ACTORS, TEMPLE_MEDALS, actorsFor, freshNemesis, fromStored, fromStoredPack, fromStoredStory, isField, loss, pickKind, shouldAppear, gain, reward, roamingTeam, stake, onEnter, CHANCE, MINION_WAVES, afterFall, owesRefund, hunt, unhunt, pursuers, storyMeeting, storyWon, take, toughness, unlocked, win } from "../src/logic.ts";

export default {
  "0.7.0: unlocks by medallion, Vessa only in her two meetings, the boss after six, the gang in the castle": (_g, assert) => {
    const pack = fromStoredPack(undefined, { level: 4, mapsSince: 0, killsSince: 0, paid: [], lost: [] });
    assert.equal(Object.keys(pack).length, 4);
    assert.equal(pack.Rhasgar.level, 4, "an old save's record is Rhasgar's");
    const none = () => false;
    const p0 = { temples: [], light: true, requiem: false, adult: true };
    const kid = { temples: [], light: false, requiem: false };
    const p1 = { ...p0, temples: ["Forest"] };
    const p3 = { ...p0, temples: ["Forest", "Fire", "Water"] };
    const p6 = { ...p0, temples: TEMPLE_MEDALS };
    assert.equal(pickKind(pack, "HyruleField_Child", kid, none, 0.99)?.id, "Rhasgar", "0.9: a child meets Rhasgar alone, from the start");
    assert.ok(["Rhasgar", "Gorrak", "Bones"].includes(pickKind(pack, "HyruleField_Adult", p0, none, 0.99)?.id ?? ""), "0.9: the others meet the adult");
    assert.ok(["Rhasgar", "Gorrak", "Bones"].includes(pickKind(pack, "HyruleField_Adult", p3, none, 0.5)?.id ?? ""));
    assert.ok(KINDS.every((k) => k.id !== "Vessa" || !unlocked(k, p6)), "Vessa never roams");
    assert.equal(pickKind(pack, "DodongoCavernBoss", p3, none, 0), null, "never in a boss room");
    assert.ok(pickKind(pack, "Field", p0, (b) => b === "Enemy_Stalfos", 0)?.id !== "Bones", "not a Stalfos where Stalfos live");
    const s0 = fromStoredStory(null);
    assert.equal(storyMeeting("DesertColossus_Child", false, { ...p3, requiem: true }, s0)?.id, "vessa1");
    assert.equal(storyMeeting("DesertColossus_Child", false, p3, s0), null, "not before the Requiem");
    assert.equal(storyMeeting("SpiritTemple", true, p3, { ...s0, vessa: 1 }), null, "not before the Iron Knuckle");
    assert.equal(storyMeeting("SpiritTemple", true, p3, { ...s0, vessa: 1, knuckle: true })?.id, "vessa2");
    const met = { ...s0, met: KINDS.map((k) => k.id) };
    // 0.8: intro, then the team: an intro marks its kind met (main.ts spawnAll), so the next entry moves on
    const sI = { ...s0, met: ["Rhasgar", "Gorrak"] };
    assert.equal(storyMeeting("Graveyard_Adult", true, p6, sI)?.id, "intro");
    const sI2 = storyWon({ ...sI, met: [...sI.met, "Bones"] }, "intro");
    assert.equal(storyMeeting("Kakariko_Adult", true, p6, sI2)?.id, "boss", "after the intro, the team fight");
    // 0.8: random and first-visit encounters
    const r0 = { Bones: 0, Rhasgar: 0, Gorrak: 0 }, r1 = { Bones: 0.99, Rhasgar: 0.99, Gorrak: 0.99 };
    const old = onEnter(s0, "Kakariko_Child", false, p3, CHANCE, r1, true);
    assert.ok(!old.first && old.kinds.length === 0 && old.story.tracking && old.story.child.includes("Kakariko_Child"), "an old save: tracking starts, no first-visit flood");
    const fv = onEnter(old.story, "HyruleField_Child", false, p3, CHANCE, r1, false);
    assert.ok(fv.first && fv.kinds.length === 3, "a first visit brings one, cooldown or not");
    assert.deepEqual(onEnter(old.story, "LakeHylia_Child", false, kid, CHANCE, r1, false).kinds, ["Rhasgar"], "0.9: a child's first visit: Rhasgar");
    assert.ok(onEnter(fv.story, "HyruleField_Adult", true, p3, CHANCE, r1, false).first, "adult counts again");
    assert.equal(onEnter(fv.story, "HyruleField_Child", false, p3, CHANCE, r1, true).kinds.length, 0, "seen: a high roll, none");
    assert.deepEqual(onEnter(fv.story, "HyruleField_Child", false, p1, CHANCE, { ...r1, Bones: 0.3 }, true).kinds, ["Bones"], "each its own chance");
    assert.deepEqual(onEnter(fv.story, "HyruleField_Child", false, kid, CHANCE, r0, true).kinds, ["Rhasgar"], "a child: only Rhasgar rolls");
    assert.equal(onEnter(fv.story, "HyruleField_Child", false, p3, CHANCE, r0, false).kinds.length, 0, "seen and not cooled: none");
    assert.equal(onEnter(fv.story, "ShadowTemple_Boss", true, p3, CHANCE, r0, true).kinds.length, 0, "never in a boss room");

    assert.ok(!onEnter(s0, "X", true, p6, CHANCE, r0, true).kinds.includes("Vessa"), "Vessa never roams");
    assert.equal(fromStoredStory(JSON.parse(JSON.stringify(fv.story))).child.length, 2, "maps saved");
    const noVessa = storyMeeting("Graveyard_Adult", true, p6, { ...s0, met: ["Rhasgar", "Gorrak", "Bones"] });
    assert.ok(noVessa?.id === "boss" && noVessa.kinds.some((k) => k.id === "Vessa"), "Vessa never met: no intro away from the Spirit Temple, she joins the team");
    assert.equal(storyMeeting("Graveyard_Adult", true, p6, { ...s0, met: ["Rhasgar", "Gorrak"] })?.kinds[0].id, "Bones", "a roaming one not met comes alone first");
    assert.equal(storyMeeting("Graveyard_Adult", true, p6, { ...met, vessa: 2 })?.id, "boss", "all six and all met: the team, the first place after");
    assert.equal(storyMeeting("GanonCastle", true, p6, met), null, "Dark Link's place");
    assert.equal(storyMeeting("InsideGanonCastle", true, p6, { ...met, boss: true })?.id, "gang");
    assert.equal(roamingTeam(s0, p3, 0, 0), null, "no team with none met alone");
    assert.equal(roamingTeam({ ...s0, met: ["Rhasgar"] }, p3, 0, 0), null, "one met: still alone");
    assert.equal(roamingTeam(met, p0, 0, 0), null, "0.9.2: no pair before the Forest Medallion");
    assert.equal(roamingTeam(met, p1, 0.9, 0)?.length, 2, "0.9.2: two at a time from the Forest Medallion");
    assert.equal(roamingTeam(met, p3, 0, 0)?.length, 3, "three medallions: all three roaming kinds");
    assert.equal(roamingTeam(met, p6, 0, 0)?.length, 3, "all six: every roaming one (three kinds)");
    const h = hunt(s0, ["Gorrak", "Vessa"]);
    assert.deepEqual(h.hunting, ["Gorrak"], "0.9.2: left standing, it hunts (Vessa never roams)");
    assert.deepEqual(pursuers(h, p0, "LonLonRanch").map((k) => k.id), ["Gorrak"], "next entry: it comes, 100%");
    assert.equal(pursuers(h, p0, "DekuTreeBoss").length, 0, "not into a boss room");
    assert.equal(pursuers(h, kid, "LonLonRanch_Child").length, 0, "a child: an adult-only hunter waits");
    assert.equal(pursuers(unhunt(h, ["Gorrak"]), p0, "LonLonRanch").length, 0, "beaten: back to its chance");
    assert.deepEqual(fromStoredStory(JSON.parse(JSON.stringify(h))).hunting, ["Gorrak"], "the hunt is saved");
    assert.equal(storyMeeting("InsideGanonCastle", true, p6, { ...s0, boss: true, gang: true }), null, "beaten: gone");
    assert.equal(storyWon(storyWon(s0, "vessa1"), "vessa2").vessa, 2);
    assert.equal(afterFall(0, true, 2), "wait", "0.9.1: died, life 0: wait (a fairy may come)");
    assert.equal(afterFall(16, true, 4), "revived", "a fairy gave his life back: the fight goes on");
    assert.equal(afterFall(16, false, 4), "wait", "not in play yet");
    assert.equal(afterFall(0, false, 16), "beaten", "still down after 15 s: a game over");
    assert.ok(owesRefund({ ...s0, zora: true }) && !owesRefund({ ...s0, zora: true, refunded: true }) && !owesRefund(s0), "0.9.2: the 50 back once, only to a save that met him at Zora's River before");
    const st3 = { ...kid, stones: 3 };
    assert.equal(storyMeeting("HyruleField_Child", false, st3, s0)?.id, "ambush", "0.9.1: three stones, the ambush in Hyrule Field");
    assert.equal(storyMeeting("HyruleField_Child", false, { ...kid, stones: 2 }, s0), null, "not before the third stone");
    assert.equal(storyMeeting("KakarikoVillage_Child", false, st3, s0), null, "only Hyrule Field");
    assert.equal(storyMeeting("HyruleField_Child", false, st3, storyWon(s0, "ambush")), null, "beaten: once a save");
    assert.equal(fromStoredStory(JSON.parse(JSON.stringify(storyWon(s0, "ambush")))).ambush, true, "kept in the save");
    assert.ok(MINION_WAVES.every((w) => w.length + 1 <= MAX_ACTORS && !w.includes("Enemy_Lizalfos")), "waves fit beside him, no Lizalfos (his rules)");
    const gang = actorsFor(KINDS);
    assert.equal(gang.length, MAX_ACTORS, "capped");
    assert.equal(gang.filter((x) => x === "Bones").length, 2, "two Stalfos");
    assert.ok(reward(0, 1) === 50 && reward(10, 1) === 100 && reward(0, 4) >= 200, "rewards: 50-100 alone, 200+ a team");
    assert.deepEqual(take(30, 0, 70), { rupees: 0, debt: 40 }, "what the wallet cannot pay is debt");
    assert.deepEqual(gain(0, 40, 100, 99), { rupees: 60, debt: 0 }, "a gain pays the debt first");
    assert.deepEqual(gain(90, 0, 100, 99), { rupees: 99, debt: 0 }, "held to the wallet");
    assert.ok(stake(0, 1) === 40 && stake(3, 4) === 150);
  },

  "he only comes to open fields, after 3 maps and 5 kills, on a 35% roll; never where he won": (_g, assert) => {
    const ready = { ...freshNemesis(), mapsSince: 3, killsSince: 5 };
    assert.ok(isField("HyruleField_Child") && !isField("KokiriForest_Child") && !isField("DodongoCavern"));
    assert.ok(shouldAppear(ready, "HyruleField_Child", 0.2));
    assert.ok(!shouldAppear(ready, "HyruleField_Child", 0.5), "roll failed");
    assert.ok(!shouldAppear(ready, "DodongoCavern", 0), "a dungeon");
    assert.ok(!shouldAppear({ ...ready, mapsSince: 2 }, "HyruleField_Child", 0), "too soon");
    assert.ok(!shouldAppear({ ...ready, killsSince: 4 }, "HyruleField_Child", 0), "not enough kills");
    assert.ok(!shouldAppear({ ...ready, lost: ["HyruleField_Child"] }, "HyruleField_Child", 0, true), "he won here");
    assert.ok(shouldAppear(freshNemesis(), "GerudoValley", 0.99, true), "force");
  },

  "the first win in a map pays, held to the wallet; later wins there only heal": (_g, assert) => {
    const a = win(freshNemesis(), "HyruleField_Child", 90, 99);
    assert.equal(a.rupees, 99, "held to the wallet");
    assert.ok(a.paid);
    assert.equal(a.next.level, 1);
    const b = win(a.next, "HyruleField_Child", 10, 500);
    assert.equal(b.rupees, 10, "no second payout");
    assert.ok(!b.paid);
    assert.equal(win(freshNemesis(), "ZoraRiver_Child", -5, 200).rupees, 50, "never below 0 before paying");
  },

  "levels: up on wins, down on losses, he gets tougher with level": (_g, assert) => {
    let n = freshNemesis();
    for (let i = 0; i < 20; i++) n = win(n, `M${i}`, 0, 999).next;
    assert.equal(n.level, 10, "capped");
    n = loss(n, "HyruleField_Child");
    assert.equal(n.level, 9);
    assert.deepEqual(n.lost, ["HyruleField_Child"]);
    assert.equal(loss(freshNemesis(), "X").level, 0);
    assert.ok(toughness(4).taken < toughness(0).taken && toughness(4).dealt > toughness(0).dealt);
    assert.equal(toughness(0).taken, 1);
  },

  "damaged stored data falls back safely": (_g, assert) => {
    assert.deepEqual(fromStored("x"), freshNemesis());
    const n = fromStored({ level: 99, mapsSince: -3, paid: ["ok", 5, "../bad"], lost: "no" });
    assert.equal(n.level, 10);
    assert.equal(n.mapsSince, 0);
    assert.deepEqual(n.paid, ["ok"]);
    assert.deepEqual(n.lost, []);
  },

  "starts cleanly": async (game, assert) => {
    if (!game.isReal) game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.frames(30);
    assert.ok(game.logs.some((l) => l.text.startsWith("nemesis: on")), JSON.stringify(game.logs.slice(0, 5)));
  },
} satisfies Tests;
