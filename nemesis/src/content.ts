// Rhasgar's body: a copy of the Lizalfos whose tree presses its advantage. Only re-points the Lizalfos' own nodes
// that Smart Enemies already crash-tested (BasicAttack 5, BasicAttack:Fast 6 = jump attack, Run 18).
import content from "longshot/content";
import log from "longshot/log";

try {
  const t = content.tree({
    id: "RhasgarTree",
    from: "AI/Enemy_Lizalfos.action.root.ainb",
    patch: [
      { op: "root", command: "Cower", to: 6 },
      { op: "root", command: "Uproar", to: 5 },
      { op: "root", command: "WalkBackwards", to: 6 },
      { op: "root", command: "Walk", to: 18 },
      // 0.9: more attacks, both re-points Smart Enemies crash-tested on the Lizalfos: its hop away becomes the jump
      // attack (it follows sidehops and backflips), circling becomes running in.
      { op: "root", command: "StepJump", to: 6 },
      { op: "root", command: "Strafe", to: 18 },
    ],
  });
  log.info(`nemesis: content: ${content.actor({ id: "Rhasgar", from: "Enemy_Lizalfos", components: { BSA: { ActionSlotMainAin: t } },
    // 0.9: his own colours (crimson scales, blackened armour) over the game's normal maps, so the scales still show
    skin: { Mt_Body_Enemy_Lizalfos_Alb: "skins/rhasgar_body.png", Mt_Armor_Enemy_Lizalfos_Alb: "skins/rhasgar_armor.png" } })}`);
} catch (e) {
  log.warn(`nemesis: content: Rhasgar not made: ${e instanceof Error ? e.message : String(e)}`);
}
// 0.6.0: Gorrak (a club Moblin) and Vessa (a Gerudo thief), 0.7.0: Bones (a Stalfos, spawned two at a time): plain copies, the game's own trees (only their names and
// their damage rules are theirs), so nothing in them is untested.
for (const [id, from] of [["Gorrak", "Enemy_Moblin_Club"], ["Vessa", "Enemy_MiddleBoss_GerudoThief"], ["Bones", "Enemy_Stalfos"]]) {
  try { log.info(`nemesis: content: ${content.actor({ id, from })}`); }
  catch (e) { log.warn(`nemesis: content: ${id} not made: ${e instanceof Error ? e.message : String(e)}`); }
}
