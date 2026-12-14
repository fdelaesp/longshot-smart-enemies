// Nemesis 0.11.3 review checks over the fake game: the one-fight test pick, Vessa's cap and her early exit.
import type { Tests } from "longshot/testing";
import { GERUDO, GERUDO_OUT, capFor, gerudoOut } from "../src/logic.ts";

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
} satisfies Tests;
