import { resolveOwnedDepositTarget } from '#app/command/troop/movement/shared'
import { AppService } from '#app/service'
import { GenericQuery } from '#query/generic'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopCount } from '#core/troop/type'
import { TroopService } from '#core/troop/service'
import { CellEntity } from '#core/world/cell/entity'
import { Coordinates } from '#core/world/value/coordinates'
import {
  loadPathKnowledge,
  planMovementRoute,
} from '#app/command/troop/movement/route'
import {
  decodePath,
  pathWaypoints,
} from '#core/world/path/encoding'
import { Resource } from '#shared/resource'
import { Factory } from '#app/factory'
import type { SiteKind } from '#core/site/constant/type'
import { SiteService } from '#core/site/service'
import { now } from '#shared/time'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { FIELD_POST_LOCAL_EXPLORE_MS, REDIRECT_REGROUP_MS } from '#core/troop/post/constant'
import { visibleTerritoryAt } from '#app/query/world/territory'
import {
  planInterception,
  resolveInterceptTarget,
} from '#app/command/troop/movement/intercept'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import { TroopError } from '#core/troop/error'
import { resolveAttackTarget } from '#app/command/troop/movement/attack-target'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import type { OccupationRefusal } from '#core/occupation/constant'

interface TroopMovementEstimateQueryRequest {
  origin: Coordinates
  /** Not needed for an `intercept`: the meeting cell is computed (slice 068 §6.2). */
  destination?: Coordinates
  /** The target of an `intercept` (slice 068). */
  target_movement_id?: string
  /** A redirection preview (slice 068 §5): the origin becomes the movement's current cell, regrouping included. */
  movement_id?: string
  troop_codes: TroopCode[]
  troops?: TroopCount[]
  player_id: string
  resources?: Resource
  /** `collect` on the origin's own cell: local pickup duration (slice 048). */
  action?: MovementAction
}

/** Bonuses the estimate applied (slice 045 summary « Bonus appliqués »). */
interface TroopMovementEstimateModifiers {
  propulsion_level: number
  non_combat_speed_multiplier: number
  carrier_capacity_multiplier: number
  /** Relic speed multiplier for this origin and composition (slice 050); 1 without relic. */
  relic_speed_multiplier: number
}

interface TroopMovementEstimateQueryResponse {
  /** The world events behind the duration factor (slice 076). */
  world_events?: { code: string, multiplier: number }[]
  distance: number
  /** Turn points of the fastest path, origin and destination included (slice 055 §4). */
  path: [number, number][]
  /** « Itinéraire : 34 cases, dont 12 de route ». */
  route: { steps: number, road_steps: number }
  /** Seconds. */
  duration: number
  speed: number
  transport_capacity: number
  destination_capacity_exceeded: boolean
  modifiers: TroopMovementEstimateModifiers
  /** The site an `explore` would target (slice 049). */
  site: { id: string, name: string, kind: SiteKind, tier: 1 | 2 | 3 | null, visited_by_me: boolean } | null
  /**
   * The path (origin excluded) crosses a visible territory of a player who is neither the sender nor a current ally
   * (slice 065). No owner is named.
   */
  crosses_foreign_territory: boolean
  /** An `intercept`'s meeting (slice 068 §6.2); `null` when too slow or for another action. */
  interception: { coordinates: Coordinates, meet_at: number, arrive_at: number, wait_ms: number } | null
  intercept_error: 'too_slow' | null
  /** Seconds of regrouping before a redirected movement sets off (included in `duration`); 0 otherwise. */
  regroup: number
  /**
   * Slice 070, an `attack` toward a city or a permanent outpost: « Piller » / « Occuper » is offered, « Occuper » may be
   * refused (the répit), and an attack on an occupied place of the player or an ally is a liberation. `null` otherwise.
   */
  attack_target?: AttackTargetPreview | null
}

interface AttackTargetPreview {
  /** The target is a settlement: the wizard offers the two modes. */
  settlement: boolean
  occupation_allowed: boolean
  occupation_refusal: OccupationRefusal | null
  /** The place is occupied: the attack fights its garrison. */
  occupied: boolean
  /** The place is the player's or an ally's, occupied: the attack is a liberation, no mode. */
  liberation: boolean
}

export class TroopMovementEstimateQuery extends GenericQuery<TroopMovementEstimateQueryRequest, TroopMovementEstimateQueryResponse> {
  constructor() {
    super({ name: 'troop:movement:estimate' })
  }

  protected async get({
    origin: requested_origin,
    destination: requested_destination,
    target_movement_id,
    movement_id,
    troop_codes,
    troops = [],
    player_id,
    resources,
    action,
  }: TroopMovementEstimateQueryRequest): Promise<TroopMovementEstimateQueryResponse> {
    const at = now()
    let origin = requested_origin
    let regroup_ms = 0
    if (movement_id) {
      // Redirection preview (slice 068 §5): from the last cell entered, after the regrouping.
      const movement = await this.repository.movement.getById(movement_id)
      if (!movement.isOwnedBy(player_id) || movement.arrive_at === null || movement.arrive_at <= at) {
        throw new Error(TroopError.MOVEMENT_NOT_FOUND)
      }
      origin = (await loadMovementTimeline(movement)).positionAt(at).cell
      regroup_ms = scaleGameDurationMs(REDIRECT_REGROUP_MS)
    }
    // Slice 064: the preview plans with what the player knows, as the movement will (no hidden road in the ETA).
    const known = await loadPathKnowledge(player_id)
    let meeting: { meet_at: number } | null = null
    let destination = requested_destination
    if (action === MovementAction.INTERCEPT) {
      const target = await resolveInterceptTarget({
        player_id,
        target_movement_id,
        at,
      })
      const planned = await planInterception({
        player_id,
        origin,
        troop_codes,
        target,
        at: at + regroup_ms,
        known,
      })
      if (!planned) {
        return this.tooSlow(origin)
      }
      meeting = planned.meeting
      destination = planned.meeting.cell
    }
    if (!destination) {
      throw new Error(TroopError.MOVEMENT_NOT_FOUND)
    }
    await this.repository.cell.getCell({ coordinates: origin })
    const destination_cell = await this.repository.cell.getCell({ coordinates: destination })

    // The fastest path the movement would follow (slice 055 §4); throws `movement:unreachable`.
    const route = await planMovementRoute({
      origin,
      destination,
      player_id,
      known,
    })
    const distance = route.distance

    const [
      propulsion_level,
      logistics,
      relic_only_multiplier,
      guild_speed_multiplier
    ] = await Promise.all([
      AppService.getTacticalPropulsionLevel({ player_id }),
      // The estimate shows the faction logistics bonus (slice 039), as the movement will get it.
      AppService.getLogisticsModifier({ player_id }),
      AppService.getRelicSpeedMultiplier({
        player_id,
        origin,
        troop_codes,
      }),
      // Guild speed (slice 056), folded into the relic multiplier like at creation.
      AppService.getGuildSpeedMultiplier({
        player_id,
        origin,
        destination,
        troop_codes,
      }),
    ])
    const relic_speed_multiplier = relic_only_multiplier * guild_speed_multiplier

    // An expedition from a reconnaissance onto its own cell takes the short local delay (slice 064).
    const local_explore = action === MovementAction.EXPLORE && distance === 0
    const local = (action === MovementAction.COLLECT && distance === 0) || local_explore
    // Storm, mist and wind (slices 053, 076), as the movement will get them.
    const world_events = local ? [] : Factory.getWorldEventService().getMovementWorldEvent(origin, destination, Date.now())
    const duration = action === MovementAction.COLLECT && distance === 0
      ? TroopService.getLocalCollectDuration()
      : local_explore ? scaleGameDurationMs(FIELD_POST_LOCAL_EXPLORE_MS) : TroopService.getMovementDuration({
        distance,
        troop_codes,
        propulsion_level,
        non_combat_speed_multiplier: logistics.non_combat_speed,
        relic_speed_multiplier,
        duration_multiplier: world_events.reduce((product, line) => product * line.multiplier, 1),
      })

    const speed = TroopService.getSlowestSpeed({
      troop_codes,
      propulsion_level,
      non_combat_speed_multiplier: logistics.non_combat_speed,
      relic_speed_multiplier,
    })
    const transport_capacity = TroopService.getTotalTransportCapacity({
      troops: troops.length
        ? troops
        : troop_codes.map(code => ({
          code,
          count: 1
        })),
      carrier_capacity_multiplier: logistics.transport_capacity,
    })

    const destination_capacity_exceeded = await this.isDestinationCapacityExceeded({
      destination_cell,
      player_id,
      resources,
    })

    const site = await this.destinationSite({
      destination_cell,
      player_id,
    })

    const territory = await visibleTerritoryAt({
      viewer_id: player_id,
      cells: decodePath(route.path).slice(1),
    })
    const crosses_foreign_territory = [ ...territory.values() ].some(owner => owner.relation !== 'mine' && owner.relation !== 'ally')

    const arrive_at = at + regroup_ms + duration
    if (meeting && arrive_at >= meeting.meet_at) {
      return this.tooSlow(origin)
    }

    return {
      world_events,
      interception: meeting
        ? {
          coordinates: destination,
          meet_at: meeting.meet_at,
          arrive_at,
          wait_ms: meeting.meet_at - arrive_at,
        }
        : null,
      intercept_error: null,
      regroup: regroup_ms / 1000,
      attack_target: action === MovementAction.ATTACK
        ? await this.attackPreview({
          player_id,
          destination,
          at,
        })
        : null,
      site,
      crosses_foreign_territory,
      distance,
      path: pathWaypoints(decodePath(route.path)).map(cell => [
        cell.x,
        cell.y,
      ]),
      route: {
        steps: route.steps,
        road_steps: route.road_steps,
      },
      speed,
      duration: (regroup_ms + duration) / 1000,
      transport_capacity,
      destination_capacity_exceeded,
      modifiers: {
        propulsion_level,
        non_combat_speed_multiplier: logistics.non_combat_speed,
        carrier_capacity_multiplier: logistics.transport_capacity,
        relic_speed_multiplier,
      },
    }
  }

  /** What an attack on `destination` would do (slice 070 §2.1); `null` when there is no valid target. */
  private async attackPreview({
    player_id,
    destination,
    at,
  }: {
    player_id: string
    destination: Coordinates
    at: number
  }): Promise<AttackTargetPreview | null> {
    try {
      const attacker = await this.repository.player.get(player_id)
      const target = await resolveAttackTarget({
        attacker_player_id: player_id,
        attacker_faction_code: attacker.faction_code,
        destination,
      })
      const liberation = target.occupation?.role === 'liberation'
      const immune = target.settlement && !target.occupation && target.target_id
        ? await Factory.getOccupationPort().isImmune({
          kind: target.target_kind === BattleTargetKind.CITY ? 'city' : 'outpost',
          id: target.target_id,
        }, at)
        : false
      return {
        settlement: target.settlement && !liberation,
        occupation_allowed: target.settlement && !liberation && !immune,
        occupation_refusal: immune ? 'immune' : null,
        occupied: target.occupation !== null,
        liberation,
      }
    } catch {
      return null
    }
  }

  /** An `intercept` that cannot reach any cell of the target's path in time (slice 068 §6.2). */
  private tooSlow(origin: Coordinates): TroopMovementEstimateQueryResponse {
    return {
      distance: 0,
      path: [ [
        origin.x,
        origin.y,
      ] ],
      route: {
        steps: 0,
        road_steps: 0,
      },
      duration: 0,
      speed: 0,
      transport_capacity: 0,
      destination_capacity_exceeded: false,
      modifiers: {
        propulsion_level: 0,
        non_combat_speed_multiplier: 1,
        carrier_capacity_multiplier: 1,
        relic_speed_multiplier: 1,
      },
      site: null,
      crosses_foreign_territory: false,
      interception: null,
      intercept_error: 'too_slow',
      regroup: 0,
    }
  }

  /** The site visible to the player on the destination cell (slice 049). */
  private async destinationSite({
    destination_cell,
    player_id,
  }: {
    destination_cell: CellEntity
    player_id: string
  }): Promise<TroopMovementEstimateQueryResponse['site']> {
    const sites = await this.repository.site.listOnCell({ cell_id: destination_cell.id })
    const site = SiteService.pickVisibleOnCell(sites, player_id, now())
    if (!site) {
      return null
    }
    return {
      id: site.id,
      name: SiteService.displayName(site, Factory.getExplorationContent()),
      kind: site.kind,
      tier: site.tier,
      visited_by_me: site.kind === 'public' && await this.repository.site.hasVisited({
        site_id: site.id,
        player_id,
      }),
    }
  }

  private async isDestinationCapacityExceeded({
    destination_cell,
    player_id,
    resources,
  }: {
    destination_cell: CellEntity
    player_id: string
    resources?: Resource
  }): Promise<boolean> {
    if (!resources || (resources.plastic === 0 && resources.mushroom === 0 && resources.water === 0)) {
      return false
    }

    const deposit_target = await resolveOwnedDepositTarget({
      destination_cell,
      player_id,
    })

    if (!deposit_target) {
      return false
    }

    const stock = await this.repository.resource_stock.getByCellId({ cell_id: deposit_target.cell_id })

    const water_capacity = deposit_target.warehouses_capacity.water

    return resources.plastic + stock.plastic > deposit_target.warehouses_capacity.plastic
      || resources.mushroom + stock.mushroom > deposit_target.warehouses_capacity.mushroom
      // Outposts store no water (slice 035); cities have no water cap.
      || (water_capacity !== undefined && resources.water + stock.water > water_capacity)
  }
}
