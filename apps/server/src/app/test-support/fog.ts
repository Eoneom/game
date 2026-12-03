import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import type { ViewerKnowledge } from '#app/port/fog'
import type { MapSighting } from '#app/port/repository/map-knowledge'
import type { VisionSource } from '#core/world/fog/constant'
import {
  cellIndexOf,
  MapKnowledge,
} from '#core/world/fog/knowledge'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * A viewer under the fog (slice 064) for query specs: `known` cells Cartographié, `in_view` cells En vue (they must
 * be known too to count), the given sightings returned whatever the bounds.
 */
export const fakeViewer = ({
  player_id,
  known,
  in_view = [],
  sightings = [],
  member_ids = [ player_id ],
  detection_level = 0,
  vision_sources = [],
}: {
  player_id: string
  known: Coordinates[]
  in_view?: Coordinates[]
  sightings?: MapSighting[]
  member_ids?: string[]
  detection_level?: number
  vision_sources?: VisionSource[]
}): ViewerKnowledge => ({
  player_id,
  member_ids,
  knowledge: MapKnowledge.fromIndices(known.map(cellIndexOf)),
  vision: MapKnowledge.fromIndices(in_view.map(cellIndexOf)),
  vision_sources,
  revision_key: `key-${known.length}`,
  mapped_count: known.length,
  detection_level,
  sightings: async () => sightings,
})

/** Binds the viewer to the neutral fog port of the specs. */
export const stubViewer = (viewer: ViewerKnowledge) => vi.spyOn(Factory.getFogPort(), 'viewer').mockResolvedValue(viewer)
