import {
  BattleCasualtyLine,
  BattleStateJson,
  isTroopStack,
} from '#core/combat/type/battle-stack'
import { ReportPerspective } from '#core/combat/value/report-perspective'

/**
 * The reader's own stacks at the battle end (slice 075 §4), for « Vos troupes : engagées · perdues · survivantes ».
 * Attacker: the attacker stacks of the reader (no `player_id` = the attacker). Defender: the defender stacks without
 * `player_id` (own troops, defenses, militia), never the reinforcements. Reinforcement: the defender stacks with the
 * reader's `player_id`. Emptied stacks are left out; `null` when the battle state has no stacks of that side.
 */
export const ownSurvivors = ({
  state,
  perspective,
  attacker_player_id,
  defender_player_id,
  viewer_id,
}: {
  state: Partial<Pick<BattleStateJson, 'attacker_stacks' | 'defender_stacks'>>
  perspective: ReportPerspective
  attacker_player_id: string
  defender_player_id: string
  viewer_id: string
}): BattleCasualtyLine[] | null => {
  const attacker_side = perspective === ReportPerspective.ATTACKER
  const stacks = attacker_side ? state.attacker_stacks : state.defender_stacks
  if (!Array.isArray(stacks)) {
    return null
  }
  const side_owner = attacker_side ? attacker_player_id : defender_player_id
  const owner_of = (stack: BattleCasualtyLine): string => isTroopStack(stack) ? stack.player_id ?? side_owner : side_owner
  return stacks
    .filter(stack => stack.count > 0 && owner_of(stack) === viewer_id)
    .map(stack => ({ ...stack }))
}
