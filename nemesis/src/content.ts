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
// 0.10: skins (our PNGs over the game's normal maps) so each mercenary and lieutenant looks like nobody else
const SKINS: Record<string, Record<string, string>> = {
  Gorrak: { Mt_Body_Enemy_Moblin_Club_Alb: "skins/gorrak_body.png", Mt_Cloth_Enemy_Moblin_Club_Alb: "skins/gorrak_cloth.png" },
  Bones: { Mt_Body_Enemy_Stalfos_Alb: "skins/bones_body.png", Mt_Armor_Enemy_Stalfos_Alb: "skins/bones_armor.png" },
  Zorlak: { Mt_Body_Enemy_Dinolfos_Alb: "skins/zorlak_body.png", Mt_Armor_Enemy_Dinolfos_Alb: "skins/zorlak_armor.png" },
  Grumm: { Mt_Body_Enemy_Moblin_Alb: "skins/grumm_body.png", Mt_Armor_Enemy_Moblin_Alb: "skins/grumm_armor.png" },
  Captain: { Mt_Body_Enemy_IronKnuckle_Silver_Alb: "skins/captain_body.png", Mt_Inner_Enemy_IronKnuckle_Silver_Alb: "skins/captain_inner.png" },
};
for (const [id, from] of [["Gorrak", "Enemy_Moblin_Club"], ["Vessa", "Enemy_MiddleBoss_GerudoThief"], ["Bones", "Enemy_Stalfos"], ["Zorlak", "Enemy_Dinolfos"], ["Grumm", "Enemy_Moblin"], ["Captain", "Enemy_IronKnuckle_Silver"], ["Shadow", "Enemy_MiddleBoss_DarkLink"]]) {
  try { log.info(`nemesis: content: ${content.actor({ id, from, ...(SKINS[id] ? { skin: SKINS[id] } : {}) })}`); }
  catch (e) {   // a skin refused: the plain copy (fail open)
    log.warn(`nemesis: content: ${id} skin not made: ${e instanceof Error ? e.message : String(e)}`);
    try { log.info(`nemesis: content: ${content.actor({ id, from })}`); } catch (e2) { log.warn(`nemesis: content: ${id} not made: ${e2 instanceof Error ? e2.message : String(e2)}`); }
  }
}
