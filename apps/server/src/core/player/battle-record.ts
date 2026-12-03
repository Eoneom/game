import { BattleEntity } from '#core/combat/entity/battle'
import {
  BattleStack,
  isMilitiaStack,
  isTroopStack
} from '#core/combat/type/battle-stack'
import { combatRoleFor } from '#core/combat/troop-combat'
import { BattleWinner } from '#core/combat/value/battle-winner'
import {
  defenderAttackByOwner,
  lostValue,
  splitDefenderCredit
} from '#core/ranking/military'
import { CombatRole } from '#core/troop/constant/combat-role'
import { Resource } from '#shared/resource'

/** Battle counters of a Player (slice 054, FR *palmarès*). They only ever grow. */
export type BattleRecordCounters = {
  attacks_won: number
  attacks_lost: number
  attacks_drawn: number
  defenses_held: number
  defenses_lost: number
  /** Stored for slice 052, never shown on the profile. */
  occupations: number
  units_destroyed: number
  units_lost: number
  /** Resources looted and delivered; stored for slice 052, never shown on the profile. */
  loot_taken: number
}

/** Every counter of a Player's record plus the biggest battle (zeros and `null` when nothing is recorded). */
export type BattleRecordCounts = BattleRecordCounters & {
  biggest_battle_id: string | null
  biggest_battle_value: number
}

/** What one battle adds to one participant's record; `biggest_*` replaces the record's only when strictly larger. */
export type BattleRecordDelta = BattleRecordCounts & {
  player_id: string
}

export type BattleRecordBattle = Pick<BattleEntity, 'id' | 'attacker_player_id' | 'defender_player_id' | 'state_json' | 'winner'>

export const EMPTY_BATTLE_RECORD: BattleRecordCounts = {
  attacks_won: 0,
  attacks_lost: 0,
  attacks_drawn: 0,
  defenses_held: 0,
  defenses_lost: 0,
  occupations: 0,
  units_destroyed: 0,
  units_lost: 0,
  loot_taken: 0,
  biggest_battle_id: null,
  biggest_battle_value: 0,
}

const COUNTER_KEYS = [
  'attacks_won',
  'attacks_lost',
  'attacks_drawn',
  'defenses_held',
  'defenses_lost',
  'occupations',
  'units_destroyed',
  'units_lost',
  'loot_taken',
] as const satisfies readonly (keyof BattleRecordCounters)[]

/** Units of the lines; the militia is never counted in the battle record (slice 070 §1.4). */
const unitCount = (lines: BattleStack[]): number => lines.reduce((sum, line) => sum + (isMilitiaStack(line) ? 0 : Math.max(0, line.count)), 0)

/** Owner of a defender-side line: reinforcement troop stacks carry `player_id`, the rest is the host's. */
const defenderLineOwner = (line: BattleStack, host_player_id: string): string => isTroopStack(line) && line.player_id ? line.player_id : host_player_id

/**
 * The attacker won the battle: `winner = attacker` and at least one surviving `combat`-role troop (the test
 * `applyBattleOutcomes` uses). `winner = attacker` without combat survivors is a draw.
 */
export function isAttackerWin({
  winner,
  attacker_stacks,
}: {
  winner: BattleWinner | null
  attacker_stacks: BattleStack[]
}): boolean {
  return winner === BattleWinner.ATTACKER
    && attacker_stacks.some(stack => isTroopStack(stack) && stack.count > 0 && combatRoleFor(stack.code) === CombatRole.COMBAT)
}

/**
 * Size of a battle (slice 054): resource value destroyed on both sides, as in the military credit (slice 034):
 * the attacker's losses, the defender's losses and the stacks destroyed with a capture.
 */
export function battleValue({
  state_json,
  destroyed_defender_stacks,
}: {
  state_json: BattleRecordBattle['state_json']
  destroyed_defender_stacks: BattleStack[]
}): number {
  return lostValue(state_json.cumulative_attacker_losses)
    + lostValue([
      ...state_json.cumulative_defender_losses,
      ...destroyed_defender_stacks
    ])
}

/** Units destroyed on both sides of a battle (biggest battle card). */
export function battleUnitsDestroyed({
  state_json,
  destroyed_defender_stacks,
}: {
  state_json: BattleRecordBattle['state_json']
  destroyed_defender_stacks: BattleStack[]
}): number {
  return unitCount(state_json.cumulative_attacker_losses)
    + unitCount(state_json.cumulative_defender_losses)
    + unitCount(destroyed_defender_stacks)
}

/** Reinforcement owners of a battle (slice 033): every distinct `player_id` on defender troop stacks, host excluded. */
function reinforcementOwners(battle: Pick<BattleRecordBattle, 'defender_player_id' | 'state_json'>): string[] {
  const owners = new Set<string>()
  for (const stack of [
    ...battle.state_json.defender_stacks,
    ...battle.state_json.cumulative_defender_losses
  ]) {
    if (isTroopStack(stack) && stack.player_id && stack.player_id !== battle.defender_player_id) {
      owners.add(stack.player_id)
    }
  }
  return [ ...owners ]
}

/**
 * What a finished battle adds to each participant's battle record (slice 054): the attacker, the host and every
 * reinforcement owner, system players included.
 * - Outcome: `attacker_wins` → attack won / defenses lost; `winner = defender` → attack lost / defenses held;
 *   anything else is a draw for the attacker and a defense held for the defenders.
 * - Units are counted on the military credit's loss lines (slice 034). The defender side shares the attacker's
 *   losses by raw attack (`splitDefenderCredit`): floored shares for reinforcements, the remainder for the host.
 * - `destroyed_defender_stacks`: the defender stacks destroyed with the defeat of a field stack or a camp (empty for
 *   a city or a permanent outpost, whose survivors stay, slice 070).
 */
export function battleRecordDeltas({
  battle,
  attacker_wins,
  occupied,
  destroyed_defender_stacks,
  loot,
}: {
  battle: BattleRecordBattle
  attacker_wins: boolean
  /** The battle started an occupation (slice 070). */
  occupied: boolean
  destroyed_defender_stacks: BattleStack[]
  /** Loot taken and delivered to the attacker. */
  loot: Resource
}): BattleRecordDelta[] {
  const { state_json } = battle
  const host = battle.defender_player_id
  const value = battleValue({
    state_json,
    destroyed_defender_stacks
  })
  const biggest = value > 0
    ? {
      biggest_battle_id: battle.id,
      biggest_battle_value: value
    }
    : {
      biggest_battle_id: null,
      biggest_battle_value: 0
    }
  const attacker_lost = battle.winner === BattleWinner.DEFENDER && !attacker_wins

  const attacker: BattleRecordDelta = {
    ...EMPTY_BATTLE_RECORD,
    ...biggest,
    player_id: battle.attacker_player_id,
    attacks_won: attacker_wins ? 1 : 0,
    attacks_lost: attacker_lost ? 1 : 0,
    attacks_drawn: !attacker_wins && !attacker_lost ? 1 : 0,
    occupations: occupied ? 1 : 0,
    units_destroyed: unitCount(state_json.cumulative_defender_losses) + unitCount(destroyed_defender_stacks),
    units_lost: unitCount(state_json.cumulative_attacker_losses),
    loot_taken: Math.max(0, loot.plastic) + Math.max(0, loot.mushroom) + Math.max(0, loot.plasma) + Math.max(0, loot.water),
  }

  const shares = new Map(splitDefenderCredit({
    value: unitCount(state_json.cumulative_attacker_losses),
    host_player_id: host,
    attack_by_owner: defenderAttackByOwner({
      state_json,
      host_player_id: host
    }),
  }).map(share => [
    share.player_id,
    share.value
  ]))
  const lost_by_owner = new Map<string, number>()
  for (const line of [
    ...state_json.cumulative_defender_losses,
    ...destroyed_defender_stacks
  ]) {
    const owner = defenderLineOwner(line, host)
    lost_by_owner.set(owner, (lost_by_owner.get(owner) ?? 0) + Math.max(0, line.count))
  }

  const defenders = [
    host,
    ...reinforcementOwners(battle)
  ].map((player_id): BattleRecordDelta => ({
    ...EMPTY_BATTLE_RECORD,
    ...biggest,
    player_id,
    defenses_held: attacker_wins ? 0 : 1,
    defenses_lost: attacker_wins ? 1 : 0,
    units_destroyed: shares.get(player_id) ?? 0,
    units_lost: lost_by_owner.get(player_id) ?? 0,
  }))

  return [
    attacker,
    ...defenders
  ]
}

/**
 * Folds deltas of several battles (in battle order) into one delta per player: counters add up, and the biggest
 * battle is the first strictly larger one, so ties keep the earlier battle.
 */
export function mergeBattleRecordDeltas(deltas: BattleRecordDelta[]): BattleRecordDelta[] {
  const merged = new Map<string, BattleRecordDelta>()
  for (const delta of deltas) {
    const current = merged.get(delta.player_id)
    if (!current) {
      merged.set(delta.player_id, { ...delta })
      continue
    }
    for (const key of COUNTER_KEYS) {
      current[key] += delta[key]
    }
    if (delta.biggest_battle_value > current.biggest_battle_value) {
      current.biggest_battle_id = delta.biggest_battle_id
      current.biggest_battle_value = delta.biggest_battle_value
    }
  }
  return [ ...merged.values() ]
}
