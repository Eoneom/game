import { BattleRoundSummary, BattleStateJson } from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { BaseEntity, BaseEntityProps } from '#core/type/base/entity'

export type BattleStatus = 'in_progress' | 'finished'

/**
 * What the battle is (slice 068 §8.1): a 024 attack, or a field encounter of a post with a movement; slice 070: a revolt
 * of an occupied place, or a liberation attack fought as one.
 */
export type BattleContext = 'attack' | 'interception' | 'ambush' | 'revolt' | 'liberation'

type BattleEntityProps = BaseEntityProps & {
  movement_id: string
  attacker_player_id: string
  defender_player_id: string
  cell_id: string
  target_kind: BattleTargetKind
  target_id: string | null
  attacker_strategy: CombatStrategy
  defender_strategy: CombatStrategy
  current_round: number
  status: BattleStatus
  winner: BattleWinner | null
  state_json: BattleStateJson
  /** Resolved rounds in order (persisted in `battle_round`). */
  round_summaries: BattleRoundSummary[]
  started_at: number
  finished_at: number | null
  /** Horde battle of a world event (slice 053): copied from the movement. */
  world_event_id?: string | null
  /** Slice 068: `attack` (default) or a field encounter. */
  context?: BattleContext
  /** Slice 068: the post of a field encounter (the attacker side). */
  post_id?: string | null
}

export class BattleEntity extends BaseEntity {
  readonly movement_id: string
  readonly attacker_player_id: string
  readonly defender_player_id: string
  readonly cell_id: string
  readonly target_kind: BattleTargetKind
  readonly target_id: string | null
  readonly attacker_strategy: CombatStrategy
  readonly defender_strategy: CombatStrategy
  readonly current_round: number
  readonly status: BattleStatus
  readonly winner: BattleWinner | null
  readonly state_json: BattleStateJson
  readonly round_summaries: BattleRoundSummary[]
  readonly started_at: number
  readonly finished_at: number | null
  readonly world_event_id: string | null
  readonly context: BattleContext
  readonly post_id: string | null

  private constructor(props: BattleEntityProps) {
    super({ id: props.id })
    this.movement_id = props.movement_id
    this.attacker_player_id = props.attacker_player_id
    this.defender_player_id = props.defender_player_id
    this.cell_id = props.cell_id
    this.target_kind = props.target_kind
    this.target_id = props.target_id
    this.attacker_strategy = props.attacker_strategy
    this.defender_strategy = props.defender_strategy
    this.current_round = props.current_round
    this.status = props.status
    this.winner = props.winner
    this.state_json = props.state_json
    this.round_summaries = props.round_summaries
    this.started_at = props.started_at
    this.finished_at = props.finished_at
    this.world_event_id = props.world_event_id ?? null
    this.context = props.context ?? 'attack'
    this.post_id = props.post_id ?? null
  }

  static create(props: BattleEntityProps): BattleEntity {
    return new BattleEntity(props)
  }

  withRoundAdvance({
    round_summary,
    state_json,
  }: {
    round_summary: BattleRoundSummary
    state_json: BattleStateJson
  }): BattleEntity {
    return BattleEntity.create({
      ...this,
      id: this.id,
      current_round: round_summary.round,
      state_json,
      round_summaries: [ ...this.round_summaries, round_summary ],
    })
  }

  finish({
    winner,
    state_json,
    finished_at,
  }: {
    winner: BattleWinner
    state_json: BattleStateJson
    finished_at: number
  }): BattleEntity {
    return BattleEntity.create({
      ...this,
      id: this.id,
      status: 'finished',
      winner,
      state_json,
      finished_at,
      current_round: this.current_round,
    })
  }
}
