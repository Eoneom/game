import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementKind } from '#core/troop/constant/movement-kind'
import { BaseEntity } from '#core/type/base/entity'
import type { Stance } from '#core/expedition/constant/stance'
import { Resource } from '#shared/resource'
import { Coordinates } from '#core/world/value/coordinates'
import type { MovementControlBlocker } from '#core/troop/movement/control'
import type { AttackMode } from '#core/occupation/constant'

type MovementEntityProps = BaseEntity & {
  player_id: string
  action: MovementAction
  origin: Coordinates
  destination: Coordinates
  resources?: Resource
  combat_strategy?: CombatStrategy | null
  /** Exchange convoy and its carriers' return trip (slice 035): not counted toward the movement cap. */
  exchange_trade_id?: string | null
  /** Troops going home on their own: return trips, automatic reinforcement return, owner recall (slice 045). */
  is_return?: boolean
  /** Departure time (ms): the `start_at` given to `TroopService.createMovement` (slice 044). Defaults to now. */
  started_at?: number
  /** Arrival time (ms), stored since slice 064 (sightings); `null` on older movements. */
  arrive_at?: number | null
  /** Expedition (slice 049): the site visible to the owner on the destination cell at creation. */
  site_id?: string | null
  /** Expedition default when the site event times out (slice 049). */
  site_stance?: Stance | null
  /** Set while the expedition waits at its site for a choice (slice 049). */
  site_event_id?: string | null
  /** An attack hidden from its target's incoming list (relic « Nuit sans étoiles », slice 050). */
  concealed?: boolean
  /** A horde movement of a world event (slice 053): never counted toward Harrow's cap, never stationed. */
  world_event_id?: string | null
  /** The cells the movement crosses (slice 055 §4), compressed by `encodePath`; `null` on older movements. */
  path?: string | null
  /** A trip of a resource route and its carriers' return trip (slice 061); `null` once the route is deleted. */
  route_id?: string | null
  /** Slice 068 §2: when the current leg sets off (departure, end of a regrouping or a battle delay); null → started_at. */
  leg_started_at?: number | null
  /** Slice 068 §2: cumulative path cost at which the current leg starts (0 for a new path, C_k after a battle). */
  leg_start_cost?: number
  /** Slice 068 §6: the hostile movement an `intercept` waits for. No foreign key: the target may vanish. */
  target_movement_id?: string | null
  /** Slice 070: « Piller » or « Occuper » for an attack on a city or a permanent outpost; null otherwise (and before 070). */
  attack_mode?: AttackMode | null
}

export type { MovementControlBlocker } from '#core/troop/movement/control'

export class MovementEntity extends BaseEntity {
  readonly player_id: string
  readonly action: MovementAction
  readonly origin: Coordinates
  readonly destination: Coordinates
  readonly resources: Resource
  readonly combat_strategy: CombatStrategy | null
  readonly exchange_trade_id: string | null
  readonly is_return: boolean
  readonly started_at: number
  readonly arrive_at: number | null
  readonly site_id: string | null
  readonly site_stance: Stance | null
  readonly site_event_id: string | null
  readonly concealed: boolean
  readonly world_event_id: string | null
  readonly path: string | null
  readonly route_id: string | null
  readonly leg_started_at: number | null
  readonly leg_start_cost: number
  readonly target_movement_id: string | null
  readonly attack_mode: AttackMode | null

  private constructor({
    id,
    player_id,
    action,
    origin,
    destination,
    resources = {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    },
    combat_strategy = null,
    exchange_trade_id = null,
    is_return = false,
    started_at = Date.now(),
    arrive_at = null,
    site_id = null,
    site_stance = null,
    site_event_id = null,
    concealed = false,
    world_event_id = null,
    path = null,
    route_id = null,
    leg_started_at = null,
    leg_start_cost = 0,
    target_movement_id = null,
    attack_mode = null,
  }: MovementEntityProps) {
    super({ id })

    this.player_id = player_id
    this.action = action
    this.origin = origin
    this.destination = destination
    this.resources = resources
    this.combat_strategy = combat_strategy
    this.exchange_trade_id = exchange_trade_id
    this.is_return = is_return
    this.started_at = started_at
    this.arrive_at = arrive_at
    this.site_id = site_id
    this.site_stance = site_stance
    this.site_event_id = site_event_id
    this.concealed = concealed
    this.world_event_id = world_event_id
    this.path = path
    this.route_id = route_id
    this.leg_started_at = leg_started_at
    this.leg_start_cost = leg_start_cost
    this.target_movement_id = target_movement_id
    this.attack_mode = attack_mode
  }

  static create(props: MovementEntityProps): MovementEntity {
    return new MovementEntity(props)
  }

  isOwnedBy(player_id: string): boolean {
    return this.player_id === player_id
  }

  /** Movements page tab (slice 045): exchange convoys first, then return trips; everything else is outgoing. */
  getKind(): MovementKind {
    if (this.exchange_trade_id !== null) {
      return MovementKind.CONVOY
    }
    return this.is_return ? MovementKind.RETURN : MovementKind.OUTGOING
  }

  /** The expedition now waits at its site for a choice (slice 049). */
  withSiteEvent(site_event_id: string): MovementEntity {
    return MovementEntity.create({
      ...this,
      site_event_id,
    })
  }

  /** When the current leg sets off (slice 068 §2). */
  legStartedAt(): number {
    return this.leg_started_at ?? this.started_at
  }

  /**
   * What the movement itself says against « Halte » and « Modifier » (slice 068 §3.1): exchange convoys and their
   * carriers, a waiting expedition, a terraform convoy, a horde. Battles and guild deliveries are checked by the
   * caller, which can see them.
   */
  controlBlocker(): MovementControlBlocker | null {
    if (this.exchange_trade_id !== null || this.action === MovementAction.EXCHANGE) {
      return 'exchange'
    }
    if (this.world_event_id !== null) {
      return 'system'
    }
    if (this.site_event_id !== null) {
      return 'expedition_waiting'
    }
    if (this.action === MovementAction.TERRAFORM) {
      return 'terraform'
    }
    return null
  }

  hasResources(): boolean {
    return this.resources.plastic > 0
      || this.resources.mushroom > 0
      || this.resources.plasma > 0
      || this.resources.water > 0
  }
}
