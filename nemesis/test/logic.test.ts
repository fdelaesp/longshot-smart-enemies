// Nemesis tests: `Longshot.exe mod test` runs them headless over a fake game.
import type { Tests } from "longshot/testing";
import { KINDS, freshNemesis, fromStored, fromStoredPack, isField, loss, pickKind, quiet, shouldAppear, toughness, win } from "../src/logic.ts";

export default {
  "0.6.0: three kinds, an old save is Rhasgar's, every new place picks one that fits": (_g, assert) => {
    const pack = fromStoredPack(undefined, { level: 4, mapsSince: 0, killsSince: 0, paid: [], lost: [] });
    assert.equal(Object.keys(pack).length, 3);
    assert.equal(pack.Rhasgar.level, 4, "the old record is Rhasgar's");
    assert.equal(pack.Gorrak.level, 0);
    const none = () => false;
    assert.equal(pickKind(pack, "DodongoCavernBoss", none, 0), null, "never in a boss room");
    assert.ok(quiet("Dungeon_Boss_Ganon") && !quiet("HyruleField_Child"));
    assert.ok(["Rhasgar", "Gorrak"].includes(pickKind(pack, "KokiriForest_Child", none, 0.99)?.id ?? ""), "no thief outside the Gerudo lands");
    assert.equal(pickKind(pack, "GerudoValley", none, 0.99)?.id, "Vessa", "the thief at home");
    assert.equal(pickKind(pack, "DodongoCavern", (b) => b === "Enemy_Lizalfos", 0)?.id, "Gorrak", "not a Lizalfos where Lizalfos live");
    const lost = { ...pack, Rhasgar: { ...pack.Rhasgar, lost: ["X"] }, Gorrak: { ...pack.Gorrak, lost: ["X"] } };
    assert.equal(pickKind(lost, "X", none, 0), null, "none returns where it won");
    assert.ok(KINDS.every((k) => k.taken > 0 && k.dealt > 0));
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
    assert.ok(game.logs.some((l) => l.text === "nemesis: on"), JSON.stringify(game.logs.slice(0, 5)));
  },
} satisfies Tests;
