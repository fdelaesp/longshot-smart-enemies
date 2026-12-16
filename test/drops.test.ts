// 0.8.0 drops and preparation: the pure picks.
import type { Tests } from "longshot/testing";
import { type Need, isPrepared, pickDrop } from "../src/drops.ts";

const full: Need = { life: 12, maxLife: 12, arrows: { have: 30, max: 30 }, bombs: null, seeds: null };
const rate = (enemy: string, n: Need, prepared = false): Record<string, number> => {
  const out: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) { const d = pickDrop(enemy, n, (i + 0.5) / 1000, prepared) ?? "none"; out[d] = (out[d] ?? 0) + 1; }
  return out;
};

export default {
  "low life: hearts come often; full life: none": (_g, assert) => {
    assert.ok((rate("Enemy_Stalchild", { ...full, life: 3 }).Obj_Heart ?? 0) >= 400);
    assert.equal(rate("Enemy_Stalchild", full).Obj_Heart ?? 0, 0);
  },
  "ammo only when owned and short": (_g, assert) => {
    assert.ok((rate("Enemy_Stalchild", { ...full, arrows: { have: 5, max: 30 } }).Obj_ArrowBundle_Small ?? 0) >= 200);
    assert.equal(rate("Enemy_Stalchild", full).Obj_ArrowBundle_Small ?? 0, 0);
    assert.equal(rate("Enemy_Stalchild", { ...full, bombs: null }).Item_BombBundle_Small ?? 0, 0, "no bomb bag: no bombs");
  },
  "tough enemies: a rare fairy and better rupees; swarms and nemeses: nothing": (_g, assert) => {
    const r = rate("Enemy_IronKnuckle_Silver", full);
    assert.ok((r.Obj_Fairy ?? 0) >= 40 && (r.Obj_Fairy ?? 0) <= 80, `fairy ${r.Obj_Fairy}`);
    assert.ok((r.Obj_Rupee_Red ?? 0) + (r.Obj_Rupee_Purple ?? 0) > 100);
    assert.equal(rate("Enemy_Keese", { ...full, life: 1 }).none, 1000);
    assert.equal(rate("Enemy_M184bc458_Rhasgar", { ...full, life: 1 }).none, 1000);
  },
  "prepared: more drops, never fewer": (_g, assert) => {
    const a = rate("Enemy_Stalfos", { ...full, life: 3 }), b = rate("Enemy_Stalfos", { ...full, life: 3 }, true);
    assert.ok((b.none ?? 0) < (a.none ?? 0), `${b.none} < ${a.none}`);
  },
  "prepared: a filled bottle and every owned ammo at half": (_g, assert) => {
    assert.ok(isPrepared(1, full));
    assert.ok(!isPrepared(0, full));
    assert.ok(!isPrepared(2, { ...full, bombs: { have: 3, max: 20 } }));
  },
} satisfies Tests;
