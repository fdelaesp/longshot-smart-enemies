// Smart Enemies' tests: `Longshot.exe mod test` runs them headless over a fake game. The learning and what
// the content module reads are pure functions, so they are checked directly; the last test checks the mod starts cleanly.

import type { Tests } from "longshot/testing";
import { coopOn } from "../src/caps.ts";
import { type Arch, type Habits, type Remap, type Window, PER_MAP, TOTAL, addExtras, addTempleExtras, type Extra, addSpots, emptyWindow, extrasText, mapOfFile,
  parseExtras, planExtras, remaps, decodeStyle, encodeStyle, fresh, fromStored, learn, parseSpots, pickAttackButton,
  spotsText, stepArchetype, stepTier, darkRemaps, keepRuns, pickHabits, pickRunId } from "../src/habits.ts";
import { levelOf } from "../src/hud.ts";
import { enqueue, flowWords, runs, sayPicture, talkFrame } from "../src/say.ts";
import { BOONS, BOTTLES, ESCAPE_AFTER, GATES, GANONDORF_GATE, anyOf, escapeStep, lockRows, openGates, pickMap, npcSpeaker, padStep, pickNpc } from "../src/gates.ts";
import { miniRuleCount, startMini, stopMini } from "../src/mini.ts";
import { BURN, stopFx } from "../src/fx.ts";
import { CEILING, NORMAL_MAX, THIRD_MIN, finalHit, globalScale, hitsToDie, perHitMax } from "../src/caps.ts";
import { burstLife, cooldown, levelScale, pickUse } from "../src/items.ts";
import { FROZEN_MS, type Seen, STUCK_MS, hitch, limiter, mayPrint, stuck } from "../src/journal.ts";
import { stopSay } from "../src/say.ts";
import { stopShadow } from "../src/shadow.ts";
import { MEETINGS, fieldDue, rhasgarLine } from "../src/shadow.ts";
import { blocks, fits, misplaced, ring } from "../src/place.ts";
import { ARMS, type Chain, type Move, choose, contextOf, newBandit, observe, predict, reward, vectors } from "../src/live.ts";

// Seeded random numbers (mulberry32), so a failing tournament seed can be replayed.
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Tournament bots: one fight window (20 s) of counts per play style, each count scaled by +-30% noise.
type Bot = Partial<Window>;
const BOTS: Record<string, Bot> = {
  T: { blocks: 12, presses: 4, whiffs: 1, hits: 3, counters: 1, closeSeconds: 8 },
  M: { presses: 40, whiffs: 28, hits: 6, closeSeconds: 14 },
  S: { spins: 4, presses: 8, whiffs: 3, hits: 5, closeSeconds: 10 },
  J: { jumpslashes: 6, presses: 6, whiffs: 2, hits: 5, closeSeconds: 16 },
  D: { strafeSeconds: 14, dodges: 4, blocks: 5, counters: 4, presses: 8, whiffs: 2, hits: 5, closeSeconds: 6 },
  R: { hits: 6, rangedHits: 5, presses: 2, whiffs: 1, closeSeconds: 1 },
  B: { hits: 5, itemHits: 4, presses: 4, whiffs: 1, closeSeconds: 4 },
  A: { hits: 2, presses: 3, whiffs: 1, closeSeconds: 1 },
};
const windowOf = (b: Bot, r: () => number): Window => {
  const w: Window = { ...emptyWindow(), kills: 0.6, hurts: 1.5 };
  for (const [k, v] of Object.entries(b)) (w as Record<string, number>)[k] = v as number;
  for (const k of Object.keys(w) as (keyof Window)[]) if (k !== "seconds") (w as Record<string, number>)[k] = (w[k] ?? 0) * (0.7 + 0.6 * r());
  w.seconds = 20;
  if ((w.rangedHits ?? 0) > (w.hits ?? 0)) w.rangedHits = w.hits;
  if ((w.itemHits ?? 0) > (w.hits ?? 0)) w.itemHits = w.hits;
  if (w.whiffs > w.presses) w.whiffs = w.presses;
  return w;
};
const play = (bots: Bot[], r: () => number): Habits => {
  let h = fresh();
  for (const b of bots) {
    const w = windowOf(b, r);
    h = stepArchetype(stepTier(learn(h, w)), (w.hits ?? 0) + (w.kills ?? 0) > 0);
  }
  return h;
};
const times = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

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
    assert.equal(encodeStyle(h), "0.70/0.05/1.00/0.00/0.50/0.00/0.00/0.00/0.00/0.00/0.00/0.00/0.00/N0");
    const back = decodeStyle(encodeStyle({ ...h, kill: 0.8, arch: "R", tier: 2 }));
    assert.equal(back.turtle, 0.7);
    assert.equal(back.dodge, 0.5);
    assert.equal(back.kill, 0.8);
    assert.equal(back.arch, "R");
    assert.equal(back.tier, 2);
    assert.ok(encodeStyle({ ...h, arch: "R", tier: 2 }).length <= 96, "fits the setting");
    assert.equal(decodeStyle("0.90/0.29/0.57/0.00/0.00/0.00/0.00/0.00/0.00").turtle, 0.9, "v0.2 text reads");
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
    assert.equal(quiet.dodge, h.dodge, "0.10.1: a window with no fight leaves the rates too");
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

  "hunger games: each play style is labelled right in at least 9 of 10 seeds": (_g, assert) => {
    for (const [label, bot] of Object.entries(BOTS)) {
      let ok = 0;
      const got: string[] = [];
      for (let seed = 1; seed <= 10; seed++) {
        const h = play(times(30, bot), rng(seed * 97 + label.charCodeAt(0)));
        got.push(h.arch);
        if (h.arch === label) ok++;
      }
      assert.ok(ok >= 9, `${label}: ${got.join("")}`);
    }
  },

  "hunger games: a player who changes style is relabelled, and the label does not flicker": (_g, assert) => {
    let ok = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = rng(seed);
      let h = fresh();
      let changes = 0;
      for (const b of [...times(15, BOTS.T), ...times(15, BOTS.R)]) {
        const w = windowOf(b, r);
        const was = h.arch;
        h = stepArchetype(stepTier(learn(h, w)), true);
        if (h.arch !== was) changes++;
      }
      if (h.arch === "R" && changes <= 3) ok++;
    }
    assert.ok(ok >= 9, `${ok}/10`);
  },

  "hunger games: an expert reaches tier 2, a novice stays at 0, nobody moves before 300 s": (_g, assert) => {
    let expert = 0, novice = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = rng(seed);
      let e = fresh(), n = fresh();
      for (let i = 0; i < 30; i++) {
        const we = { ...windowOf(BOTS.D, r), kills: 3 * (0.7 + 0.6 * r()), hurts: 0.25 * (0.7 + 0.6 * r()) };
        e = stepTier(learn(e, we));
        if (i < 14) assert.equal(e.tier, 0, "no tier before 300 s");
        n = stepTier(learn(n, { ...windowOf(BOTS.M, r), kills: 0.3, hurts: 4 }));
      }
      if (e.tier === 2) expert++;
      if (n.tier === 0) novice++;
    }
    assert.ok(expert >= 9 && novice >= 9, `expert ${expert} novice ${novice}`);
  },

  "tier has hysteresis: it drops only 0.10 below where it rose (0.7.24)": (_g, assert) => {
    const at = (kill: number, tier: 0 | 1 | 2) => stepTier({ ...fresh(), seconds: 400, kill, hurt: 0, tier }).tier;
    assert.equal(at(0.66, 0), 2);
    assert.equal(at(0.57, 2), 2);
    assert.equal(at(0.53, 2), 1);
    assert.equal(at(0.42, 1), 1);
    assert.equal(at(0.47, 0), 0);
    assert.equal(at(0.38, 1), 0);
  },

  "0.10.2: the run id survives a death reload before the game saves": (_g, assert) => {
    assert.equal(pickRunId("abc", { 1: "zzz" }, 1, "new"), "abc", "the save's first");
    assert.equal(pickRunId(null, { 1: "zzz" }, 1, "new"), "zzz", "then this slot's last");
    assert.equal(pickRunId(null, { 2: "zzz" }, 1, "new"), "new", "another slot's is not ours");
    assert.equal(pickRunId(undefined, null, null, "new"), "new");
  },

  "0.10.1: a learned label holds through windows with no fight": (_g, assert) => {
    let h: ReturnType<typeof fresh> = { ...fresh(), arch: "A", close: 0, spam: 0, ranged: 0, item: 0, turtle: 0 };
    for (let i = 0; i < 10; i++) h = stepArchetype(h, false);
    assert.equal(h.arch, "A");
    const walked = learn({ ...h, dodge: 0.6 }, { seconds: 30, presses: 0, whiffs: 0, blocks: 0 } as Parameters<typeof learn>[1]);
    assert.equal(walked.dodge, 0.6, "a walk with no fight leaves the habits as they were");
    assert.equal(walked.seconds, h.seconds + 30, "but counts as play time");
  },

  "0.9.1 boons: more damage only (scale over 1), never on Ganon, at most x1.95 on one boss": (_g, assert) => {
    assert.ok(BOONS.every((b) => b.scale > 1 && !(b.targets as readonly string[]).includes("Enemy_DungeonBoss_Ganon")));
    const on = BOONS.filter((b) => (b.targets as readonly string[]).includes("Enemy_DungeonBoss_Ganondorf")).reduce((m, b) => m * b.scale, 1);
    assert.ok(on <= 1.96, String(on));
  },

  "0.9.0 gates: any-of fails open on any unreadable name; Twinrova's three forms; Ganondorf off, never Ganon": (_g, assert) => {
    const r = (m: Record<string, number | null>) => (n: string) => (n in m ? m[n] : 0);
    assert.equal(anyOf(["a", "b"], r({ a: 0, b: 1 })), true);
    assert.equal(anyOf(["a", "b"], r({ a: 0, b: 0 })), false);
    assert.equal(anyOf(["a", "b"], r({ a: 1, b: null })), null, "one unread name: no gate, even with another held");
    assert.equal(anyOf(["a"], () => { throw new Error("x"); }), null);
    assert.equal(BOTTLES.length, 14);
    const ids = GATES.map((g) => g.id);
    for (const id of ["bongo", "nabooru", "dodongo", "barinade", "volvagia", "morpha", "twinrova"]) assert.ok(ids.includes(id as never), id);
    assert.equal((GATES.find((g) => g.id === "twinrova")!.targets as readonly string[]).length, 3);
    assert.ok(!GATES.some((g) => (g.targets as readonly string[]).includes("Enemy_DungeonBoss_Ganon")), "never Ganon");
    assert.equal(ids.includes("ganondorf" as never), GANONDORF_GATE);
  },

  "0.8.1: the learned label brings its counter even under every trait's line": (_g, assert) => {
    const r = remaps({ ...fresh(), arch: "A", dodge: 0.2 });
    assert.ok(r.some((x) => x.command === "StepJump" && x.to === "jump"), JSON.stringify(r));
    assert.equal(remaps({ ...fresh(), arch: "A", dodge: 0.5 }).filter((x) => x.command === "StepJump").length, 1, "never twice");
    assert.ok(!remaps({ ...fresh(), arch: "N" }).some((x) => x.command === "StepJump"), "Wanderer: nothing extra");
  },

  "0.7.24: windows with no fight leave skill alone (walking about does not wear the tier down)": (_g, assert) => {
    const h = { ...fresh(), seconds: 900, kill: 0.6, hurt: 0.1, tier: 1 as const };
    let x: Habits = h;
    for (let i = 0; i < 30; i++) x = stepTier(learn(x, { ...emptyWindow(), seconds: 30, presses: 2 }));
    assert.equal(x.kill, 0.6); assert.equal(x.tier, 1);
    const y = learn(h, { ...emptyWindow(), seconds: 30, presses: 2, hits: 1 });
    assert.ok(y.kill < 0.6, "a fight with no kill does count");
  },

  "0.7.24: a reload keeps the longer-learned habits (save or the playthrough's profile copy)": (_g, assert) => {
    const s = { ...fresh(), seconds: 100, arch: "N" as Arch }, r = { ...fresh(), seconds: 700, arch: "A" as Arch, tier: 1 as const };
    assert.equal(pickHabits(s, r).arch, "A");
    assert.equal(pickHabits(r, s).arch, "A");
    assert.equal(pickHabits(s, null), s);
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`r${i}`, { ...fresh(), seconds: i }]));
    const kept = keepRuns(many);
    assert.equal(Object.keys(kept).length, 16); assert.ok("r19" in kept && !("r0" in kept));
  },

  "the label needs a 0.10 lead two steps in a row": (_g, assert) => {
    const ranged: Habits = { ...fresh(), ranged: 0.9, close: 0, spam: 0.2 };
    const one = stepArchetype(ranged);
    assert.equal(one.arch, "N");
    assert.equal(one.challenger, "R");
    assert.equal(stepArchetype(one).arch, "R");
    const tie: Habits = { ...fresh(), arch: "T", turtle: 0.5, counter: 0, ranged: 0.55, close: 0 } as Habits;
    assert.equal(stepArchetype(stepArchetype(tie)).arch, "T", "a lead under 0.10 changes nothing");
    const other: Arch = "S";
    assert.equal(stepArchetype({ ...one, challenger: other, streak: 1 }).arch, "N", "a different challenger restarts");
  },

  "live: the chain predicts a repeated combo": (_g, assert) => {
    const c: Chain = new Map();
    let p2: Move | null = null, p1: Move | null = null;
    for (let i = 0; i < 20; i++) for (const m of ["G", "A", "D"] as Move[]) { observe(c, p2, p1, m); p2 = p1; p1 = m; }
    assert.equal(predict(c, "G", "A"), "D");
    assert.equal(predict(c, "A", "D"), "G");
    assert.equal(predict(c, "R", "R"), null);
    assert.equal(contextOf("G"), 1);
    assert.equal(contextOf("D"), 2);
    assert.equal(contextOf(null), 3);
  },

  "live: the bandit finds the speed that lands hits, per context, and stays within 0.9..1.5": (_g, assert) => {
    assert.ok(Math.min(...ARMS) >= 0.9 && Math.max(...ARMS) <= 1.5);
    const r = rng(7);
    const b = newBandit();
    const best = [3, 0];                         // context 0 is caught by the fastest, context 1 by the slowest
    for (let i = 0; i < 300; i++) {
      const ctx = i % 2;
      const arm = choose(b, ctx, r);
      reward(b, ctx, arm, r() < (arm === best[ctx] ? 0.7 : 0.2));
    }
    for (const ctx of [0, 1]) {
      let picks = 0;
      for (let i = 0; i < 100; i++) if (choose(b, ctx, r) === best[ctx]) picks++;
      assert.ok(picks > 60, `context ${ctx}: ${picks}/100`);
    }
  },

  "extras: open field only, per-map and total caps, never more than the map's own": (_g, assert) => {
    assert.deepEqual(mapOfFile("Banc/HyruleField/HyruleField_Child_Dynamic.bcett.byml.zs"), { map: "HyruleField", age: "child" });
    assert.equal(mapOfFile("Banc/HyruleField/HyruleField_AlwaysRespawn_Dynamic.bcett.byml.zs"), null);
    const list = parseExtras("HyruleField:child:Enemy_Tektite:1:2:3;bad;X:both:Npc_Man:0:0:0;Y:child:Enemy_Octorok:1:2:3;Z:child:Enemy_Leever:1:nope:3");
    assert.equal(list.length, 1);
    const pl = (map: string, actor: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ file: `Banc/${map}/${map}_Dynamic.bcett.byml.zs`, actor, position: [i, 0, 0] as [number, number, number] }));
    assert.ok(!addExtras(list, pl("DodongoCave", "Enemy_Tektite", 4)), "not a field map");
    assert.ok(!addExtras(list, pl("GerudoValley", "Enemy_MiddleBoss_Lizalfos", 4)), "no minibosses");
    assert.ok(addExtras(list, pl("GerudoValley", "Enemy_Leever", 9)));
    assert.equal(list.filter((e) => e.map === "GerudoValley").length, PER_MAP);
    assert.ok(!addExtras(list, pl("GerudoValley", "Enemy_Leever", 2)), "a map is noted once");
    assert.equal(parseExtras(extrasText(list)).length, list.length, "round-trips");
    assert.equal(planExtras(list, 0).length, 0, "tier 0: none");
    assert.equal(planExtras(list, 1).length, 2, "tier 1: one a map");
    assert.equal(planExtras(list, 2).length, 3, "tier 2: two a map, but HyruleField has only one of its own");
    assert.equal(planExtras(list, 2)[0].pos[0], 3, "2 beside the one it copies");
    for (let i = 0; i < 10; i++) addExtras(list, pl(`ZoraRiver${i}`, "Enemy_Keese", 3));
    assert.equal(planExtras(list, 2).length, TOTAL);
  },

  "temple extras: another kind beside ground enemies, 10 m apart, dungeons only": (_g, assert) => {
    const f = "Banc/ForestTemple/ForestTemple_Dynamic.bcett.byml.zs";
    const list: Extra[] = [];
    const ok = addTempleExtras(list, [
      { file: f, actor: "Enemy_Stalfos_Weak", position: [0, 0, 0] },
      { file: f, actor: "Enemy_Stalfos_Weak", position: [3, 0, 0] },        // same room: skipped
      { file: f, actor: "Enemy_Skulltula", position: [50, 0, 0] },          // not a ground anchor
      { file: f, actor: "Enemy_Wolfos", position: [40, 0, 7] },
      { file: "Banc/HyruleField/HyruleField_Child_Dynamic.bcett.byml.zs", actor: "Enemy_Wolfos", position: [0, 0, 0] },
    ]);
    assert(ok && list.length === 2, `two spots, got ${list.length}`);
    assert(!list[0].actor.startsWith("Enemy_Stalfos") && !list[1].actor.startsWith("Enemy_Wolfos"), "another kind than the room's");
    assert(parseExtras(extrasText(list)).length === 2, "round trip keeps pool kinds");
    assert(list[0].pos[0] === -2 && list[0].pos[2] === 0, "beside it, away from the other Stalfos at +3 m");
    assert(planExtras(list, 0).length === 0 && planExtras(list, 1).length === 1, "tier 0 none, tier 1 one a map");
    assert(!addTempleExtras(list, [{ file: f, actor: "Enemy_Wolfos", position: [90, 0, 0] }]), "a map noted once");
  },
  "vectors: kiting turtle gets faster, harder enemies; a mixed player gets neither; bounds hold": (_g, assert) => {
    const base = { turtle: 0, counter: 0, dodge: 0, strafe: 0, kite: 0, rush: 0, ranged: 0, item: 0, spin: 0, jumpslash: 0, spam: 0 };
    const none = vectors(base);
    assert(none.enemy.rate === 1 && none.enemy.damage === 1, "nothing learned: game's own");
    const turtle = vectors({ ...base, turtle: 0.9, kite: 0.6, spam: 0.3 });
    assert(turtle.enemy.rate > 1.2 && turtle.enemy.damage > 1.2, `defensive one-trick: ${JSON.stringify(turtle.enemy)}`);
    assert(Math.abs(Object.values(turtle.defense).reduce((a, b) => a + b, 0) - 1) < 1e-9, "defense sums to 1");
    const mixed = vectors({ ...base, turtle: 0.3, dodge: 0.3, strafe: 0.3, kite: 0.3, spam: 0.3, ranged: 0.3, item: 0.3, spin: 0.3, jumpslash: 0.3 });
    assert(mixed.enemy.damage < turtle.enemy.damage, "spread play is punished less");
    const all = vectors({ turtle: 1, counter: 1, dodge: 1, strafe: 1, kite: 1, rush: 1, ranged: 1, item: 1, spin: 1, jumpslash: 1, spam: 1 });
    assert(all.enemy.rate <= 1.25 && all.enemy.rate >= 0.9 && all.enemy.damage <= 1.3, "bounded");
    assert(contextOf("K") === 2 && contextOf("F") === 0, "kiting reads as evasive, rushing as attack");
  },
  "hud: level 1 at no skill, 21 at full, part within the level": (_g, assert) => {
    assert(levelOf(0).level === 1 && levelOf(1).level === 21 && levelOf(-1).level === 1, "ends");
    const m = levelOf(0.525);
    assert(m.level === 11 && Math.abs(m.part - 0.5) < 1e-9, JSON.stringify(m));
  },
  "say: [r] marks red runs, accents kept": (_g, assert) => {
    const r = runs("Flechas: [r]Centro de Instrucción[/r] ¡ya!");
    assert(r.length === 3 && r[1][0] === "Centro de Instrucción" && r[1][1] && !r[2][1] && r[2][0] === " ¡ya!", JSON.stringify(r));
  },
  "warnings: a stable NPC per save, named by kind": (_g, assert) => {
    const n = ["Npc_Kakariko_002", "Npc_Kakariko_001", "Npc_Kakariko_005"];
    assert(pickNpc(n, 7, "bongo") === pickNpc([...n].reverse(), 7, "bongo"), "order-independent");
    assert(pickNpc([], 7, "bongo") === null, "nobody");
    assert(npcSpeaker("Npc_Gerudo_008") === "speaker.gerudo" && npcSpeaker("Npc_Zora_001") === "speaker.zora", "kinds");
  },
  "quest log page: up/down move the ring once a push; B closes the page only when pressed afresh": (_g, assert) => {
    let s = { sel: 0, lastY: 0, lastB: true };
    let r = padStep(s, false, false, 0, true, 4);
    assert(!r.close, "the B held from opening does not close it");
    r = padStep(r, false, true, 0, false, 4); assert(r.sel === 1 && r.moved, "down");
    r = padStep(r, false, true, 0, false, 4); assert(r.sel === 1 && !r.moved, "held down moves once");
    r = padStep(r, true, false, 0, false, 4); assert(r.sel === 0, "up");
    r = padStep(r, false, false, 0.9, false, 4); r = padStep(r, false, false, 0, false, 4); r = padStep(r, false, false, 0.9, false, 4);
    assert(r.sel === 3, `the stick (the up still held counts once), wrapping: ${r.sel}`);
    r = padStep(r, false, false, 0, true, 4); assert(r.close, "a fresh B closes");

  },
  "message box: a burst keeps the newest 6 in order; the talk window takes the game picture's shape, plain without it": (_g, assert) => {
    const q: number[] = [];
    for (let i = 1; i <= 9; i++) enqueue(q, i);
    assert(q.join() === "4,5,6,7,8,9", `queue: ${q.join()}`);
    const f = talkFrame({ "talk_base.png": [1467, 400] }, 1100);
    assert(f.art && f.height === 300, `art frame: ${f.height}`);
    assert(!talkFrame({}, 1100).art, "no pictures: the plain panel");
    assert(!talkFrame({ "talk_base.png": [0, 0] }, 1100).art, "a broken size: the plain panel");
    const pics = { "say_en_hint.well.png": [1339, 230] as const };
    assert(sayPicture(pics, "en", "hint.well", true) === "say_en_hint.well.png", "a message drawn in the talk face");
    assert(sayPicture(pics, "en", "hint.well", false) === "", "a message with values: the menu font");
    assert(sayPicture(pics, "es", "hint.well", true) === "", "another language without its pictures: the menu font");
  },
  "0.11.0 locked bosses told: every gate named with its item, an unread item counts as open, how-to on the last met only": (_g, assert) => {
    const rows = lockRows({ volvagia: false, morpha: null, bongo: true }, "volvagia", (k) => k.startsWith("quest.") ? "Win a [r]bigger quiver[/r]." : k);
    assert(rows.length === GATES.length, "one row a gate");
    const v = rows.find((r) => r.name === "boss.volvagia.name")!;
    assert(!v.open && v.last && v.needs === "item.volvagia" && v.how === "Win a bigger quiver.", JSON.stringify(v));
    assert(rows.filter((r) => !r.open).length === 1 && rows.filter((r) => r.how).length === 1, "only the shut one, only the last");
  },
  "shut boss: Navi takes Link out after the reminder and ESCAPE_AFTER seconds by it, never before": (_g, assert) => {
    let r = { seconds: 0, go: false };
    for (let i = 0; i < 100; i++) r = escapeStep(r.seconds, true, false);
    assert(!r.go && r.seconds === 0, "no reminder yet: stays");
    for (let i = 1; i < ESCAPE_AFTER; i++) { r = escapeStep(r.seconds, true, true); assert(!r.go, `not at ${i}`); }
    r = escapeStep(r.seconds, true, true); assert(r.go, "out at ESCAPE_AFTER");
    const told: number[] = [];
    for (let i = 0, s = 0; i < ESCAPE_AFTER; i++) { const x = escapeStep(s, true, true); s = x.seconds; if (x.left) told.push(x.left); }
    assert(told.join() === "10,9,8,7,6,5,4,3,2,1", `counted down before it: ${told.join()}`);
    r = escapeStep(10, false, true); assert(!r.go && r.seconds === 0, "walked away: the count starts again");
    const names = ["DesertColossus_Adult", "Graveyard_Child", "Graveyard_Adult", "SpiritTemple"];
    assert(pickMap(names, "DesertColossus") === "DesertColossus_Adult", "a place by its age's name");
    assert(pickMap(names, "SpiritTemple") === "SpiritTemple", "an exact name first");
    openGates(); stopMini(); openGates(); stopFx(); stopSay(); stopShadow();   // fail open: releasing with nothing set, twice, never throws
    // (the fake game makes no actorLife rule, a Preview call: the count after stopMini is the check)
    startMini(); stopMini(); assert(miniRuleCount() === 0, "fail open: no mini-dungeon rule (life rules included) left after stopMini");
    assert(BURN.floor >= 4 && BURN.minLife >= 8, "fairness: a burn never takes the last heart, never starts at 2 hearts or less");
    // absolute damage: the game's hit x the mod's multiplier x progress x tier, never x Link's hearts
    assert(globalScale(0, 0) === 1.88 && globalScale(3, 0) === 2.72 && Math.abs(globalScale(8, 2) - 4.125) < 0.01, "x1.875 base (0.10.1), progress +15% a dungeon done; the tier no longer scales every enemy (0.10.0)");
    assert(finalHit(2, 1, 0, 0, 12) === 4 && finalHit(2, 1, 8, 0, 80) === 8 && finalHit(2, 1, 4, 2, 52) === 6, "a hit grows with dungeons");
    const die = (b: number, m: number, normal = true) => ([[3, 0], [8, 4], [13, 6], [20, 8]] as const).map(([h, d]) => hitsToDie(h, finalHit(b, m, d, 0, h * 4, normal))).join("/");
    assert(die(2, 1.5) === "2/4/5/7" && die(2, 1) === "3/6/8/10" && die(16, 1, false) === "2/2/3/4" && die(8, 1, false) === "2/2/3/4", "the 0.10.1 table: hits to die at 3/8/13/20 hearts, never under 2 from full");
    assert(finalHit(32, 1, 8, 2, 80, false) === CEILING && finalHit(4, 2.25, 8, 2, 80) === NORMAL_MAX && finalHit(4, 1, 0, 0, 80) === 8, "ceilings after everything (a 2x mod too): 6 hearts any hit");
    assert(perHitMax(12) === 6 && perHitMax(16) === 8 && perHitMax(80) === 24 && perHitMax(4) === THIRD_MIN, "no hit over half of Link's hearts, 1 heart at least, 6 at most");
    for (let L = 12; L <= 80; L += 4) for (const b of [4, 8, 16, 32]) assert(hitsToDie(L / 4, finalHit(b, 2, 8, 2, L)) >= 2, `a full Link lives through 1 hit (${L} life, base ${b})`);
    assert(hitsToDie(3, 4) === 3 && hitsToDie(20, 4) === 20 && hitsToDie(13, 0) === Infinity, "more hearts, more hits to fall: the reason to hunt them");
    const lim = limiter(3000);
    assert(lim("a", 0) && !lim("a", 2999) && lim("a", 3000) && lim("b", 1), "journal: one line per kind per 3 s");
    assert(coopOn(() => true) && !coopOn(() => undefined) && !coopOn(() => { throw new Error("x"); }), "coop: on only when set, off when settings fail");
    assert(hitch(1, 1500) && !hitch(1, 400) && !hitch(90, 5000), "journal: a hitch is one slow game frame, not a pause");
    const fz: Seen = new Map();
    assert(!stuck(fz, "link", "push", 0, 0, 0, FROZEN_MS) && !stuck(fz, "link", "push", 0, 0, 19000, FROZEN_MS) && stuck(fz, "link", "push", 0.1, 0, 21000, FROZEN_MS), "journal: Link frozen after 20 s of pushing in place");
    const lim2 = limiter(3000);
    assert([0, 300, 900].every((t) => mayPrint(lim2, "", "hit Enemy_Lizalfos", t)), "journal: 3 hits within 1 s, all logged");
    assert(mayPrint(lim2, "", "scene", 0) && !mayPrint(lim2, "", "scene", 900) && mayPrint(lim2, "GLITCH ", "hit x", 0) && !mayPrint(lim2, "GLITCH ", "hit x", 900), "journal: other kinds (glitches too) still limited");
    const seen: Seen = new Map();
    assert(!stuck(seen, "k", "Wait", 0, 0, 0) && !stuck(seen, "k", "Wait", 0.1, 0, STUCK_MS - 1) && stuck(seen, "k", "Wait", 0.1, 0, STUCK_MS) && !stuck(seen, "k", "Wait", 0.1, 0, STUCK_MS * 3), "journal: stuck once after 8 s in one behaviour, in place");
    assert(!stuck(seen, "m", "Wait", 0, 0, 0) && !stuck(seen, "m", "Walk", 0, 0, STUCK_MS) && !stuck(seen, "m", "Walk", 1, 0, STUCK_MS * 2), "journal: a new behaviour or a move resets the clock");
    const dk = (o: Partial<Habits>) => darkRemaps({ ...fresh(), ...o }).map((m) => `${m.command}>${m.to}`).join(" ");
    assert(dk({}) === "", "Shadow Link: nothing learned, the game's own tree");
    assert(dk({ jumpslash: 0.5 }) === "SideStep>31 InterruptGuard>32", "Shadow Link vs jump attacks: backflip and parry");
    assert(dk({ ranged: 0.2, item: 0.2 }) === "Walk:Slow>109", "Shadow Link vs shots and items: dash in");
    assert(dk({ spin: 0.5 }) === "InterruptSmallHit>32" && dk({ spam: 0.6, whiff: 0.5 }) === dk({ spin: 0.5 }), "Shadow Link vs spins and mashing: parry");
    assert(levelScale(0) === 1 && levelScale(10) === 2.5 && levelScale(99) === 2.5 && levelScale(-1) === 1, "Rhasgar's burst x(1 + 0.15 a level), as his hits in Nemesis");
    assert(pickUse({ item: 0.5, ranged: 0.2 }) === "bomb" && pickUse({ item: 0.1, ranged: 0.4 }) === "bomb" && pickUse({ sword: 1 }) === "burst", "items: an item or ranged player gets bombs back, a swordsman the burst");
    assert(cooldown(0, 0) === 360 && cooldown(0, 1) === 600 && cooldown(2, 1) === 480, "items: every 6..10 s, 6..8 at tier 2");
    assert(burstLife(32, 4) === 28 && burstLife(6, 4) === 4 && burstLife(4, 4) === 4 && burstLife(3, 4) === 3, "a burst never takes the last heart, never heals");
  assert(burstLife(12, 8, 12) === 9 && burstLife(40, 24, 40) === 30 && burstLife(12, 2, 12) === 10, "0.7.21: a burst takes at most a quarter of max life (in game: 12 -> 4 from one burst)");
    assert(fieldDue(true, [true, true, true, false, true]) && !fieldDue(false, [true, true, true, false, true]), "field: Epona and one sage left");
    assert(rhasgarLine(0) === "rhasgar.meet_1" && rhasgarLine(1) === "rhasgar.meet_2" && rhasgarLine(2) === "rhasgar.meet_3" && rhasgarLine(3) === "rhasgar.meet_2", "Rhasgar: first line once, then the other two in turn");
    assert(JSON.stringify(flowWords("I am [r]Rhasgar[/r]. Remember")) === JSON.stringify([["I", false, true], ["am", false, true], ["Rhasgar", true, false], [".", false, true], ["Remember", false, false]]), "words flow across red runs; punctuation stays glued");
    assert(JSON.stringify(flowWords("a [r]b[/r] c").map((w) => w[2])) === "[true,true,false]", "a space after a red run is kept");
    assert(!fieldDue(true, [true, true, false, true, true]) && !fieldDue(true, [true, true, true, true, true]) && !fieldDue(true, [true, false, true, false, true]), "field: not without the Water Temple, not after all five, not with two left");
    assert(pickMap(names, "Nowhere") === null && pickMap(names, "") === null, "none: null");
  },
  "starts cleanly in play": async (game, assert) => {
    if (!game.isReal) game.enterMap("test-field").setPlayer({ life: 12, maxLife: 12 });
    await game.frames(30);
    assert.ok(game.logs.some((l) => l.text === "smartenemies: on"), JSON.stringify(game.logs.slice(0, 5)));
    assert.ok(!game.logs.some((l) => l.text.includes("failed")), "no guarded failure");
  },

  "0.7.20 place.ts: six spots round Link, ahead first; a spot needs ground, room over it and Link's view": (_g, assert) => {
    const s = ring({ x: 0, z: 0 }, 5, Math.PI / 2);
    assert.equal(s.length, 6);
    assert.ok(Math.abs(s[0].x - 5) < 1e-9 && Math.abs(s[0].z) < 1e-9, "a0 90 degrees: 5 m along +x first");
    assert.ok(s.every((p) => Math.abs(Math.hypot(p.x, p.z) - 5) < 1e-9), "all 5 m off");
    const G = { hit: true, kind: "ground" };
    assert.ok(fits(G, { hit: false }, { hit: false, distance: 0 }, 5), "ground, room, seen");
    assert.ok(fits(G, null, null, 5), "no room or view ray: taken");
    assert.ok(!fits({ hit: true, kind: "water" }, null, null, 5) && !fits({ hit: false }, null, null, 5), "water or nothing under it");
    assert.ok(!fits(G, { hit: true }, null, 5), "inside a wall or under a roof: no room");
    assert.ok(!fits(G, null, { hit: true, distance: 2 }, 5) && fits(G, null, { hit: true, distance: 4.8 }, 5), "a wall between; the spot's own ground at the end is fine");
    assert.ok(fits(G, null, { hit: true, distance: 2, kind: "character" }, 5) && !blocks({ hit: true, kind: "player" }) && blocks({ hit: true, kind: "object" }), "a character in the way (or his own body) hides nothing");
  },
  "0.7.20: no Shadow Link meeting for the child; the first one in Market_Adult (the Temple of Time's way out)": (_g, assert) => {
    assert.ok(!MEETINGS.some((m) => m.map.endsWith("_Child")), "no child map");
    assert.equal(MEETINGS[0].id, "adult"); assert.equal(MEETINGS[0].map, "Market_Adult");
  },
  "0.7.20 place.ts: put back when in the ground, out of the world, 25 m off or not seen": (_g, assert) => {
    assert.ok(misplaced(10, 11.5, 10, 3, true), "in the ground");
    assert.ok(misplaced(-15, null, 10, 3, true), "fallen out of the world");
    assert.ok(misplaced(10, null, 10, 30, true) && misplaced(10, null, 10, 5, false), "far off; not seen");
    assert.ok(!misplaced(10, 10.4, 10, 5, true), "on the ground, near, seen: left alone");
  },
} satisfies Tests;
