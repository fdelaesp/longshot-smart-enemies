// `Longshot.exe mod test .` runs these headless.
import type { Tests } from "longshot/testing";
import { ITEMS, news, padStep, view , locksView, nemesisLines } from "../src/quests.ts";

export default {
  "nothing held: no quest found": (_g, assert) => {
    assert.equal(view(new Set(), {}).length, 0);
    assert.equal(view(new Set(), { skulltulas: 0, heartPieces: null }).length, 0);
  },
  "a trade item given away still counts: chain fills the earlier steps": (_g, assert) => {
    const [q] = view(new Set(["Item_OddMushroom"]), {});
    assert.equal(q.id, "biggoron");
    assert.deepEqual(q.steps.slice(0, 5).map((s) => s.done), [true, true, true, true, false]);
    assert.ok(q.next?.startsWith("Odd Potion"));
    assert.ok(!q.done);
  },
  "the broken sword alone (Medigoron's knife) finds no trade quest": (_g, assert) => {
    assert.equal(view(new Set(["Item_Sword_BrokenGiant"]), {}).length, 0);
  },
  "counters: skulltulas found at 1, steps by count": (_g, assert) => {
    const [q] = view(new Set(), { skulltulas: 23 });
    assert.equal(q.id, "skulltulas");
    assert.deepEqual(q.steps.map((s) => s.done), [true, true, false, false, false, false]);
  },
  "not a chain: a bigger bag implies the smaller step, not the others": (_g, assert) => {
    const [q] = view(new Set(["Item_Quiver_Large"]), {});
    assert.equal(q.id, "games");
    assert.deepEqual(q.steps.map((s) => s.done), [false, false, true, true, false, false, false, false]);
  },
  "news: a new quest, then a step": (_g, assert) => {
    const a = view(new Set(["Item_DinFire"]), {});
    assert.deepEqual(news([], a), ["New side quest: The Great Fairies"]);
    const b = view(new Set(["Item_DinFire", "Item_NayruLove"]), {});
    assert.deepEqual(news(a, b), ["The Great Fairies: Nayru's Love done"]);
    assert.deepEqual(news(b, b), []);
  },
  "every item name is one of the game's (Item_ prefix, no typo'd duplicates)": (_g, assert) => {
    assert.ok(ITEMS.every((i) => /^(Item|Armor)_[A-Za-z_]+$/.test(i)));
  },
  "pad: wraps, one move per push, B closes once": (_g, assert) => {
    let s = { sel: 0, lastY: 0, lastB: true };
    let r = padStep(s, true, false, 0, false, 3); assert.equal(r.sel, 2); assert.ok(r.moved);
    r = padStep(r, true, false, 0, false, 3); assert.equal(r.sel, 2); assert.ok(!r.moved);
    r = padStep(r, false, false, 0, true, 3); assert.ok(r.close);
    s = { sel: 0, lastY: 0, lastB: false };
    assert.equal(padStep(s, false, true, 0, false, 0).sel, 0, "empty log: no move");
  },
  "all: found quests first, then every other one not started, its first step the hint": (_g, assert) => {
    const v = view(new Set(["Item_DinFire"]), {}, true);
    assert.equal(v[0].id, "fairies"); assert.ok(v[0].started);
    assert.equal(v.length, new Set(v.map((q) => q.id)).size, "no quest twice");
    const b = v.find((q) => q.id === "bottles");
    assert.ok(b && !b.started && b.next === b.steps[0].label);
    assert.equal(view(new Set(), {}, true).filter((q) => q.started).length, 0);
  },
  "a big poe sold is still seen: the poe quest stays, its manual step next": (_g, assert) => {
    const q = view(new Set(["Item_Bottle_BigPoe"]), {}).find((x) => x.id === "poes");
    assert.ok(q && q.next?.startsWith("Sell 10"));
  },
  "0.3.0: gate quests say what they open, found or not": (_g, assert) => {
    const v = view(new Set(), {}, true);
    assert.ok(v.find((q) => q.id === "bottles")?.needed?.includes("King Dodongo"));
    assert.ok(v.find((q) => q.id === "games")?.needed?.includes("Barinade"));
  },
  "0.4.0: the Nemeses entry, from Nemesis's journal; none without it": (_g, assert) => {
    const v = nemesisLines([{ name: "Rhasgar the Scaled", where: "Roams Hyrule", status: "beaten", level: 3, wins: 2, pay: 65 },
      { name: "Shadow Link", where: "Temple of Time (adult)", status: "not met", level: 0, wins: 0 },
      { name: "the Bone Brothers", where: "Death Mountain", status: "hunting you", level: 10, wins: 1 }]);
    assert.equal(v[2].name, "The Bone Brothers");
    assert.deepEqual(v.map((x) => x.level), [4, 1, 11], "every nemesis has a level, met or not");
    assert.deepEqual(v.map((x) => [x.met, x.hunting]), [[true, false], [false, false], [true, true]]);
    assert.equal(v[0].about, "Beaten (2 wins)  ·  Roams Hyrule"); assert.equal(v[0].pay, "Pays 65 rupees");
    assert.equal(v[1].about, "Not met yet  ·  Temple of Time (adult)"); assert.equal(v[1].pay, "");
    assert.equal(v[2].about, "Hunting you now (1 win)  ·  Death Mountain");
  },
  "0.5.0: the Locked Bosses entry, from Smart Enemies' gates: plain, with the item and where to find it": (_g, assert) => {
    assert.equal(locksView(null), null); assert.equal(locksView([]), null);
    const row = (name: string, open: boolean, last: boolean) => ({ name, place: "Fire Temple", needs: "A bigger quiver", open, last, how: last ? "Win it in Kakariko." : "" });
    const v = locksView([row("Volvagia", false, true), row("Morpha", true, false)])!;
    assert.ok(v.plain && !v.done && v.started);
    assert.equal(v.steps[0].label, "Volvagia (Fire Temple): LOCKED. Needs: A bigger quiver");
    assert.deepEqual(v.steps.map((x) => x.done), [false, true]);
    assert.ok(v.note?.includes("Win it in Kakariko."), v.note);
    const all = locksView([row("Volvagia", true, true)])!;
    assert.ok(all.done && all.note === undefined, "opened: nothing left to find");
  },
  "0.6.1: the title screen and the pause menu say how to open the log; play does not": async (game, assert) => {
    const told = () => game.ui.text().includes("hold ZL and press minus (keyboard: Z + M)");
    const at = async (mode: "title" | "play" | "paused") => { game.setState({ mode }); await game.frames(30); return told(); };
    game.toTitle(); assert.ok(await at("title"), "on the title screen");
    game.enterMap("HyruleField_Child"); assert.ok(!(await at("play")), "gone in play");
    assert.ok(await at("paused"), "back in the pause menu");
    assert.ok(!(await at("play")), "gone once it closes");
  },
} satisfies Tests;
