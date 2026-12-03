import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import {
  assertWorldBounds,
  WorldBounds
} from '#app/query/world/bounds'
import {
  DescribedSettlements,
  describeSettlements,
  filterSettlementsForViewer,
  markOccupations,
} from '#app/query/world/settlements'
import { MAX_MARKER_VIEWPORT_SIDE } from '#core/world/constant/size'
import { now } from '#shared/time'

type WorldMarkersQueryRequest = WorldBounds & {
  player_id: string
}

/**
 * Cities and outposts in bounds with the viewer's relation to each and the city size hint (slice 044), filtered by
 * the fog (slice 064): live on En vue cells, the latest sighting on other known cells, nothing on Inconnu cells.
 */
export class WorldMarkersQuery extends GenericQuery<WorldMarkersQueryRequest, DescribedSettlements> {
  constructor() {
    super({ name: 'world:markers:get' })
  }

  protected async get({
    player_id,
    ...bounds
  }: WorldMarkersQueryRequest): Promise<DescribedSettlements> {
    assertWorldBounds(bounds, MAX_MARKER_VIEWPORT_SIDE)

    const [
      all_cities,
      all_outposts,
      viewer,
    ] = await Promise.all([
      this.repository.city.listInBounds(bounds),
      this.repository.outpost.listInBounds(bounds),
      Factory.getFogPort().viewer(player_id),
    ])
    const {
      cities,
      outposts,
      sightings,
    } = await filterSettlementsForViewer({
      viewer,
      cities: all_cities,
      outposts: all_outposts,
      bounds,
    })

    const described = await describeSettlements({
      repository: this.repository,
      viewer_id: player_id,
      cities,
      outposts,
      sightings,
    })
    // Slice 070: occupier and répit of the live markers.
    return markOccupations({
      repository: this.repository,
      described,
      at: now(),
    })
  }
}
