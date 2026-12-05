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
 * the fog (slice 064): live on En vue cells, the latest sighting on other known cells, nothing on Inconnu cells. Foreign
 * markers under the mist lose their names (slice 053; moved from the handler in slice 073).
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
    const marked = await markOccupations({
      repository: this.repository,
      described,
      at: now(),
    })
    return hideInMist(marked, now())
  }
}

/** Mist (slice 053): markers inside a mist region that are neither the viewer's nor an ally's lose name, owner and tag. */
const UNKNOWN = 'Inconnu'
const hideInMist = (result: DescribedSettlements, at: number): DescribedSettlements => {
  const world_events = Factory.getWorldEventService()
  const hidden = (relation: string, coordinates: { x: number, y: number }) => relation !== 'mine' && relation !== 'ally' && world_events.isMisted(coordinates, at)
  return {
    ...result,
    cities: result.cities.map(city => hidden(city.relation, city.coordinates)
      ? {
        ...city,
        name: UNKNOWN,
        owner_name: UNKNOWN,
        alliance_tag: null,
        occupation: city.occupation ? { ...city.occupation, occupier_name: UNKNOWN } : city.occupation,
      }
      : city),
    outposts: result.outposts.map(outpost => hidden(outpost.relation, outpost.coordinates)
      ? {
        ...outpost,
        owner_name: UNKNOWN,
        alliance_tag: null,
        occupation: outpost.occupation ? { ...outpost.occupation, occupier_name: UNKNOWN } : outpost.occupation,
      }
      : outpost),
  }
}
