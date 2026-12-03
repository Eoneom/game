import { resolveOwnedDepositTarget } from '#app/command/troop/movement/shared'
import { AppService } from '#app/service'
import { GenericQuery } from '#query/generic'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopCount } from '#core/troop/type'
import { TroopService } from '#core/troop/service'
import { CellEntity } from '#core/world/cell/entity'
import { Coordinates } from '#core/world/value/coordinates'
import { planMovementRoute } from '#app/command/troop/movement/route'
import {
  decodePath,
  pathWaypoints,
} from '#core/world/path/encoding'
import { Resource } from '#shared/resource'
import { Factory } from '#adapter/factory'
import type { SiteKind } from '#core/site/constant/type'
import { SiteService } from '#core/site/service'
import { now } from '#shared/time'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { FIELD_POST_LOCAL_EXPLORE_MS } from '#core/troop/post/constant'
import { visibleTerritoryAt } from '#app/query/world/territory'

export interface TroopMovementEstimateQueryRequest {
  origin: Coordinates
  destination: Coordinates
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

export interface TroopMovementEstimateQueryResponse {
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
}

export class TroopMovementEstimateQuery extends GenericQuery<TroopMovementEstimateQueryRequest, TroopMovementEstimateQueryResponse> {
  constructor() {
    super({ name: 'troop:movement:estimate' })
  }

  protected async get({
    origin,
    destination,
    troop_codes,
    troops = [],
    player_id,
    resources,
    action,
  }: TroopMovementEstimateQueryRequest): Promise<TroopMovementEstimateQueryResponse> {
    await this.repository.cell.getCell({ coordinates: origin })
    const destination_cell = await this.repository.cell.getCell({ coordinates: destination })

    // The fastest path the movement would follow (slice 055 §4); throws `movement:unreachable`.
    const route = await planMovementRoute({
      origin,
      destination,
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
    const duration = action === MovementAction.COLLECT && distance === 0
      ? TroopService.getLocalCollectDuration()
      : local_explore ? scaleGameDurationMs(FIELD_POST_LOCAL_EXPLORE_MS) : TroopService.getMovementDuration({
        distance,
        troop_codes,
        propulsion_level,
        non_combat_speed_multiplier: logistics.non_combat_speed,
        relic_speed_multiplier,
        // Storm and mist regions (slice 053), as the movement will get them.
        duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(origin, destination, Date.now()),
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

    return {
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
      duration: duration / 1000,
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
