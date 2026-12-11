// Smart Enemies' tests: `Longshot.exe mod test` runs them headless over a fake game. The learning and what
// the content module reads are pure functions, so they are checked directly; the last test checks the mod starts cleanly.

import type { Tests } from "longshot/testing";
import { type Remap, addSpots, emptyWindow, remaps, decodeStyle, encodeStyle, fresh, fromStored, learn, parseSpots, pickAttackButton, spotsText } from "../src/habits.ts";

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

  "style text round-trips, old short text still reads, damaged text falls back": (_g, assert) => {
    const h = { ...fresh(), turtle: 0.7, spam: 0.05, whiff: 1, dodge: 0.5 };
    assert.equal(encodeStyle(h), "0.70/0.05/1.00/0.00/0.50/0.00/0.00/0.00/0.00");
    const back = decodeStyle(encodeStyle(h));
    assert.equal(back.turtle, 0.7);
    assert.equal(back.dodge, 0.5);
    const old = decodeStyle("0.90/0.29/0.57");
    assert.equal(old.turtle, 0.9);
    assert.equal(old.ranged, 0);
    assert.deepEqual(decodeStyle("junk"), fresh());
    assert.deepEqual(decodeStyle(null), fresh());
  },

  "combos are learned from their windows, and shares only move with evidence": (_g, assert) => {
    let h = fresh();
    const w = { ...emptyWindow(), seconds: 20, blocks: 10, presses: 10, whiffs: 2, hits: 10, rangedHits: 8, dodges: 6,
      counters: 7, spins: 3, jumpslashes: 5, strafeSeconds: 12 };
    for (let i = 0; i < 30; i++) h = learn(h, w);
    for (const k of ["ranged", "dodge", "counter", "spin", "jumpslash", "strafe"] as const) assert.ok(h[k] > 0.5, `${k} ${h[k]}`);
    const quiet = learn(h, { seconds: 20, blocks: 0, presses: 0, whiffs: 0 });
    assert.equal(quiet.ranged, h.ranged, "no hits: ranged share unchanged");
    assert.equal(quiet.counter, h.counter, "no blocks: counter share unchanged");
    assert.ok(quiet.dodge < h.dodge, "rates decay");
  },

  "counter share stays within 0..1 even when counters outnumber blocks": (_g, assert) => {
    let h = fresh();
    for (let i = 0; i < 30; i++) h = learn(h, { ...emptyWindow(), seconds: 20, blocks: 1, counters: 5 });
    assert.ok(h.counter <= 1 && h.counter > 0.9, `${h.counter}`);
  },

  "the tree is recomposed per learned pattern": (_g, assert) => {
    const pick = (r: Remap[], c: string): string | undefined => r.find((m) => m.command === c)?.to;
    const base = remaps({ ...fresh(), turtle: 0 });
    assert.deepEqual(base.map((m) => `${m.command}>${m.to}`), ["Cower>jump", "Uproar>normal"]);
    assert.equal(pick(remaps({ ...fresh(), turtle: 0.4 }), "Uproar"), "jump");
    assert.equal(pick(remaps({ ...fresh(), turtle: 0.9 }), "BasicAttack"), "jump");
    assert.equal(pick(remaps({ ...fresh(), turtle: 0.9, counter: 0.5 }), "Uproar"), "normal", "counter beats shield");
    assert.equal(pick(remaps({ ...fresh(), dodge: 0.5 }), "StepJump"), "jump");
    assert.equal(pick(remaps({ ...fresh(), spam: 0.7, whiff: 0.6 }), "WalkBackwards"), "jump");
    assert.equal(pick(remaps({ ...fresh(), spin: 0.5 }), "WalkBackwards"), "jump");
    assert.ok(!remaps({ ...fresh(), turtle: 1, counter: 1, spin: 1, dodge: 1 }).some((m) => (m.to as string) === "step"),
      "never the StepJump node: it crashed the game as a taunt's target");
    assert.equal(pick(remaps({ ...fresh(), ranged: 0.5 }), "Strafe"), "run");
    assert.equal(pick(remaps({ ...fresh(), strafe: 0.5 }), "Walk"), "run");
    const all = remaps({ ...fresh(), turtle: 1, spam: 1, whiff: 1, ranged: 1, dodge: 1, counter: 1, spin: 1, jumpslash: 1, strafe: 1 });
    assert.equal(new Set(all.map((m) => m.command)).size, all.length, "one target per command");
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
