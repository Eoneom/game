import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import { WorldWreckageDataResponse } from '@eoneom/api-client/src/endpoints/world/wreckage'

interface WorldWreckageQueryRequest {
  player_id: string
}

/**
 * The viewer's wreckage knowledge (slice 048): every record (a snapshot, « vu il y a … »), plus the visible event
 * wreckage (slice 053) on cells the viewer explored, with live amounts. A visible entry replaces a record on its cell.
 */
export class WorldWreckageQuery extends GenericQuery<WorldWreckageQueryRequest, WorldWreckageDataResponse> {
  constructor() {
    super({ name: 'world:wreckage:get' })
  }

  protected async get({ player_id }: WorldWreckageQueryRequest): Promise<WorldWreckageDataResponse> {
    // The Ombres see every wreckage on the cells they explored, with live amounts (slice 056).
    const { hidden_wreckage_visible } = await Factory.getGuildPort().bonuses({ player_id })
    const [
      records,
      visible,
    ] = await Promise.all([
      this.repository.wreckage_knowledge.listByPlayer({ player_id }),
      this.repository.cell_wreckage.listVisibleOnExplored(hidden_wreckage_visible
        ? {
          player_id,
          include_hidden: true,
        }
        : { player_id }),
    ])
    const visible_cells = new Set(visible.map(row => row.cell_id))

    return {
      cells: [
        ...visible.map(row => ({
          x: row.coordinates.x,
          y: row.coordinates.y,
          wreckage: {
            plastic: row.plastic,
            mushroom: row.mushroom,
            plasma: row.plasma,
          },
          seen_at: null,
          source: null,
          visible: true,
          world_event_id: row.world_event_id,
        })),
        ...records
          .filter(record => !visible_cells.has(record.cell_id))
          .map(record => ({
            x: record.coordinates.x,
            y: record.coordinates.y,
            wreckage: {
              plastic: record.plastic,
              mushroom: record.mushroom,
              plasma: record.plasma,
            },
            seen_at: record.seen_at,
            source: record.source,
            visible: false,
            world_event_id: null,
          })),
      ],
    }
  }
}
