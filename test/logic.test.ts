// Smart Enemies' tests: `Longshot.exe mod test` runs them headless over a fake game. The learning and what
// the content module reads are pure functions, so they are checked directly; the last test checks the mod starts cleanly.

import type { Tests } from "longshot/testing";
import { addSpots, remaps, decodeStyle, encodeStyle, fresh, fromStored, learn, parseSpots, pickAttackButton, spotsText } from "../src/habits.ts";

export default {
  "damaged or foreign stored data falls back to defaults": (_g, assert) => {
    assert.deepEqual(fromStored(null), fresh());
    assert.deepEqual(fromStored("x"), fresh());
    const h = fromStored({ turtle: 7, spam: -1, whiff: Number.NaN, seconds: 5, attackButton: "zl" });
    assert.equal(h.turtle, 1);
    assert.equal(h.spam, 0);
    assert.equal(h.whiff, fresh().whiff);
    assert.equal(h.attackButton, "b");
  },

  "a shield-heavy player raises turtle, a masher raises spam": (_g, assert) => {
    let h = fresh();
    for (let i = 0; i < 30; i++) h = learn(h, { seconds: 20, blocks: 20, presses: 4, whiffs: 1 });
    assert.ok(h.turtle > 0.6, `turtle ${h.turtle}`);
    assert.ok(h.spam < 0.3, `spam ${h.spam}`);
    let m = fresh();
    for (let i = 0; i < 30; i++) m = learn(m, { seconds: 20, blocks: 0, presses: 80, whiffs: 60 });
    assert.ok(m.spam > 0.7 && m.whiff > 0.65 && m.turtle < 0.1, JSON.stringify(m));
  },

  "learning is gradual (one window moves a habit by less than a quarter)": (_g, assert) => {
    const h = learn(fresh(), { seconds: 20, blocks: 50, presses: 0, whiffs: 0 });
    assert.ok(h.turtle - fresh().turtle < 0.25, `${h.turtle}`);
  },

  "the attack button only changes on clear evidence": (_g, assert) => {
    assert.equal(pickAttackButton({ a: 2, b: 0 }, "b"), "b");
    assert.equal(pickAttackButton({ y: 9, b: 1 }, "b"), "y");
  },

  "style text round-trips and damaged text falls back": (_g, assert) => {
    const h = { ...fresh(), turtle: 0.7, spam: 0.05, whiff: 1 };
    assert.equal(encodeStyle(h), "0.70/0.05/1.00");
    const back = decodeStyle(encodeStyle(h));
    assert.equal(back.turtle, 0.7);
    assert.equal(back.whiff, 1);
    assert.deepEqual(decodeStyle("junk"), fresh());
    assert.deepEqual(decodeStyle(null), fresh());
  },

  "remaps follow the shield habit": (_g, assert) => {
    assert.deepEqual(remaps({ ...fresh(), turtle: 0 }), { uproar: "normal", basic: "normal" });
    assert.deepEqual(remaps({ ...fresh(), turtle: 0.4 }), { uproar: "jump", basic: "normal" });
    assert.deepEqual(remaps({ ...fresh(), turtle: 0.9 }), { uproar: "jump", basic: "jump" });
  },

  "spots: parse drops bad pieces, add merges and respects the size cap": (_g, assert) => {
    const f = "Banc/DodongoCave/DodongoCave_Dynamic.bcett.byml.zs";
    const s = parseSpots(`${f}:00000000000000aa+bad;../x y:00000000000000bb;:1`);
    assert.equal(spotsText(s), `${f}:00000000000000aa`);
    assert.ok(addSpots(s, [{ file: f, id: "00000000000000cc" }]));
    assert.ok(!addSpots(s, [{ file: f, id: "00000000000000cc" }]), "nothing new");
    assert.equal(spotsText(s), `${f}:00000000000000aa+00000000000000cc`);
    assert.ok(!addSpots(s, [{ file: f, id: "00000000000000dd" }], 20), "over the cap");
    assert.equal(spotsText(s), `${f}:00000000000000aa+00000000000000cc`);
  },

  "starts cleanly in play": async (game, assert) => {
    if (!game.isReal) game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.frames(30);
    assert.ok(game.logs.some((l) => l.text === "smartenemies: on"), JSON.stringify(game.logs.slice(0, 5)));
    assert.ok(!game.logs.some((l) => l.text.includes("failed")), "no guarded failure");
  },
} satisfies Tests;
