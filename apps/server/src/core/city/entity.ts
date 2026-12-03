import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { id } from '#shared/identification'
import {
  BaseEntity,
  BaseEntityProps
} from '#core/type/base/entity'

type CityEntityProps = BaseEntityProps & {
  player_id: string
  name: string
  cell_id: string
  default_combat_strategy?: CombatStrategy | null
  /** When the city started claiming its territory (slice 065): its founding; unchanged by a capture. */
  claimed_since?: number
}

export class CityEntity extends BaseEntity {
  readonly player_id: string
  readonly name: string
  readonly cell_id: string
  readonly default_combat_strategy: CombatStrategy | null
  readonly claimed_since: number

  private constructor({
    id,
    player_id,
    name,
    cell_id,
    default_combat_strategy = null,
    claimed_since = 0,
  }: CityEntityProps) {
    super({ id })

    this.player_id = player_id
    this.name = name
    this.cell_id = cell_id
    this.default_combat_strategy = default_combat_strategy
    this.claimed_since = claimed_since
  }

  static create(props: CityEntityProps): CityEntity {
    return new CityEntity(props)
  }

  static initCity({
    name,
    player_id,
    cell_id,
    claimed_since = Date.now(),
  }: {
    name: string
    player_id: string
    cell_id: string
    /** The founding time (slice 065). */
    claimed_since?: number
  }): CityEntity {
    return new CityEntity({
      id: id(),
      player_id,
      name,
      cell_id,
      claimed_since,
    })
  }

  isOwnedBy(player_id: string): boolean {
    return this.player_id === player_id
  }

  withDefaultCombatStrategy(default_combat_strategy: CombatStrategy): CityEntity {
    return CityEntity.create({
      ...this,
      default_combat_strategy,
    })
  }
}
