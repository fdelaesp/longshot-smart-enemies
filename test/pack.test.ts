// 0.10.0 pack tactics: the pure parts.
import type { Tests } from "longshot/testing";
import { CLOSE, RING, TURN_F, closeIn, engaged, flank, giveTurns, packKind, turnsFor } from "../src/pack.ts";

export default {
  "pack: ground fighters only, our smart copies in, Nemesis copies out": (_g, assert) => {
    assert.ok(packKind("Enemy_Lizalfos", "Enemy_Lizalfos"));
    assert.ok(packKind("Enemy_Lizalfos", "Enemy_M0ff06b13_LizSmart"));
    assert.ok(!packKind("Enemy_Wolfos_White", "Enemy_M1a2b3c4d_Gorrak"));
    for (const t of ["Enemy_Keese", "Enemy_Peahat", "Enemy_ReDead", "Enemy_Leever", "Enemy_Lizalfos_Dictionary", "Enemy_DungeonBoss_Gohma", "Enemy_Stalfos_Haribote"])
      assert.ok(!packKind(t, t), t);
  },
  "pack: one swings in a small group, two from four; turns rotate": (_g, assert) => {
    assert.equal(turnsFor(1), 1); assert.equal(turnsFor(3), 1); assert.equal(turnsFor(4), 2);
    const fs = [{ key: "a", dist: 3 }, { key: "b", dist: 5 }, { key: "c", dist: 7 }];
    let t = giveTurns(fs, {}, 0);
    assert.deepEqual(Object.keys(t).filter((k) => engaged(t, k, 0)), ["a"]);   // the closest first
    t = giveTurns(fs, t, TURN_F);
    const next = Object.keys(t).filter((k) => engaged(t, k, TURN_F));
    assert.deepEqual(next, ["b"]);   // never had one, closest of those: b (a waited least)
    t = giveTurns(fs.slice(1), t, TURN_F + 1);
    assert.ok(!("a" in t), "the gone are forgotten");
  },
  "pack: the ring spreads members round Link, some behind": (_g, assert) => {
    const link = { x: 0, z: 0 };
    const v = flank([{ key: "a", p: { x: 6, z: 0 } }, { key: "b", p: { x: 6, z: 1 } }, { key: "c", p: { x: 6, z: -1 } }], link);
    // a third of a turn apart: one of b/c must head round to the far side (negative x)
    assert.ok(Object.values(v).some((x) => x !== null && x.x < 0), JSON.stringify(v));
    const settled = flank([{ key: "a", p: { x: RING, z: 0 } }, { key: "b", p: { x: -RING, z: 0.001 } }], link);
    assert.equal(settled.a, null); assert.equal(settled.b, null);
  },
  "pack: a turn pulls in until close, never past": (_g, assert) => {
    const v = closeIn({ x: 8, z: 0 }, { x: 0, z: 0 });
    assert.ok(v !== null && v.x < 0);
    assert.equal(closeIn({ x: CLOSE - 0.1, z: 0 }, { x: 0, z: 0 }), null);
  },
} satisfies Tests;
