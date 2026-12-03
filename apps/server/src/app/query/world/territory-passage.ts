import { Factory } from '#adapter/factory'
import { territoryKey } from '#app/port/territory'
import { GenericQuery } from '#query/generic'
import { isPassageCandidate } from '#app/command/territory/passage'
import { TerritoryError } from '#core/territory/error'
import { TerritoryService } from '#core/territory/service'
import { TroopError } from '#core/troop/error'
import type { MovementEntity } from '#core/troop/movement/entity'
import { decodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'
import { now } from '#shared/time'

interface TerritoryPassagePositionRequest {
  player_id: string
  movement_id: string
  at?: number
}

interface TerritoryPassagePositionResponse {
  coordinates: Coordinates
}

/**
 * `GET /world/territory/passage/:movement_id` (§4 « Voir sur la carte »): the current cell of a movement the viewer
 * got a passage alert for, while it is in flight on the viewer's territory and outside mist. Otherwise
 * `territory:passage-not-visible`. It reveals nothing the viewer's own vision does not already show.
 */
export class TerritoryPassagePositionQuery extends GenericQuery<TerritoryPassagePositionRequest, TerritoryPassagePositionResponse> {
  constructor() {
    super({ name: 'world:territory:passage' })
  }

  protected async get({
    player_id,
    movement_id,
    at = now(),
  }: TerritoryPassagePositionRequest): Promise<TerritoryPassagePositionResponse> {
    const alerted = await this.repository.territory.hasPassageAlert({
      player_id,
      movement_id,
    })
    if (!alerted) {
      throw new Error(TerritoryError.PASSAGE_NOT_VISIBLE)
    }
    const movement = await this.findMovement(movement_id)
    if (!movement || !isPassageCandidate(movement) || movement.arrive_at === null || movement.arrive_at <= at) {
      throw new Error(TerritoryError.PASSAGE_NOT_VISIBLE)
    }
    const path = decodePath(movement.path)
    const cumulative = await Factory.getRoutePort().cumulativeCosts(path)
    const current = path[TerritoryService.indexAt({
      started_at: movement.started_at,
      arrive_at: movement.arrive_at,
      cumulative,
      at,
    })]
    if (!current || Factory.getWorldEventService().isMisted(current, at)) {
      throw new Error(TerritoryError.PASSAGE_NOT_VISIBLE)
    }
    const claims = await Factory.getTerritoryPort().claimsAt([ current ])
    if (claims.get(territoryKey(current))?.player_id !== player_id) {
      throw new Error(TerritoryError.PASSAGE_NOT_VISIBLE)
    }
    return {
      coordinates: {
        x: current.x,
        y: current.y,
      },
    }
  }

  private async findMovement(movement_id: string): Promise<MovementEntity | null> {
    try {
      return await this.repository.movement.getById(movement_id)
    } catch (err) {
      if ((err as Error).message === TroopError.MOVEMENT_NOT_FOUND) {
        return null
      }
      throw err
    }
  }
}
