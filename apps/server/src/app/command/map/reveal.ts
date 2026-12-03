import { Factory } from '#adapter/factory'
import type { RevealedCell } from '#app/event-bus'
import type {
  RevealResult,
  RevealSource,
} from '#app/port/fog'
import type { ReportMapSite } from '#app/port/repository/map-knowledge'
import { listKnowledgeMembers } from '#app/query/world/knowledge'
import { WorldCellCache } from '#app/query/world/world-cells'
import { revealWreckage } from '#app/command/wreckage/reveal'
import {
  listSettlementsOnCells,
  recordContacts,
  refreshPlayerSightings,
} from '#app/command/map/sightings'
import { AppEvent } from '#core/events'
import { SiteService } from '#core/site/service'
import {
  cellIndexOf,
  coordinatesOfIndex,
  isInWorld,
} from '#core/world/fog/knowledge'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WreckageSource } from '#core/wreckage/type'

const round2 = (value: number): number => Math.round(value * 100) / 100

/** Reveals that record no contact report (silent first contacts). */
const SILENT_SOURCES: RevealSource[] = [ 'signup' ]

/**
 * Every source of knowledge goes through here (slice 064 §4), in the caller's transaction: the bits, the sightings of
 * every given cell, first contacts, the public sites on new cells, wreckage, the `cells_mapped` counter, then after
 * commit `world:map-revealed` to the player and their alliance members. A system player only gets the bits, the
 * sightings and the wreckage.
 */
export async function revealCells({
  player_id,
  cells,
  at,
  source,
  wreckage = null,
}: {
  player_id: string
  cells: Coordinates[]
  at: number
  source: RevealSource
  wreckage?: WreckageSource | null
}): Promise<RevealResult> {
  const repository = Factory.getRepository()
  const inside = cells.filter(isInWorld)
  const empty: RevealResult = {
    newly: 0,
    sites_found: [],
    contacts: [],
  }
  if (inside.length === 0) {
    return empty
  }
  const [
    player,
    world,
  ] = await Promise.all([
    repository.player.get(player_id),
    WorldCellCache.get(repository),
  ])
  const indices = [ ...new Set(inside.map(cellIndexOf)) ]
  const unique = indices.map(coordinatesOfIndex)
  const {
    newly,
    revision,
  } = await repository.map_knowledge.reveal({
    player_id,
    indices,
    at,
  })

  const seen = await refreshPlayerSightings({
    player_id,
    cells: unique,
    at,
    settlements: await listSettlementsOnCells(unique),
  })

  if (wreckage) {
    const cell_ids = indices.map(index => world.by_index[index]?.id).filter((cell_id): cell_id is string => Boolean(cell_id))
    await revealWreckage({
      player_ids: [ player_id ],
      cell_ids,
      seen_at: at,
      source: wreckage,
    })
  }

  if (player.system_controlled) {
    return {
      ...empty,
      newly: newly.length,
    }
  }

  const contacts = await recordContacts({
    player_id,
    settlements: seen,
    at,
    silent: SILENT_SOURCES.includes(source),
  })

  const sites_found: ReportMapSite[] = []
  if (newly.length > 0) {
    const new_cells = new Set(newly)
    const content = Factory.getExplorationContent()
    const sites = await repository.site.listActivePublic({ at })
    for (const site of sites) {
      if (new_cells.has(cellIndexOf(site.coordinates))) {
        sites_found.push({
          site_id: site.id,
          type: site.type,
          name: SiteService.displayName(site, content),
          x: site.coordinates.x,
          y: site.coordinates.y,
        })
      }
    }
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'cells_mapped',
      delta: newly.length,
    })
    const revealed: RevealedCell[] = newly.map((index) => {
      const {
        x, y
      } = coordinatesOfIndex(index)
      const cell = world.by_index[index]
      return [
        x,
        y,
        world.terrain[index],
        world.altitude[index],
        world.features[index],
        round2(cell?.base_resource_coefficient.plastic ?? 0),
        round2(cell?.base_resource_coefficient.mushroom ?? 0),
        round2(cell?.base_solar_coefficient ?? 0),
        round2(cell?.base_resource_coefficient.water ?? 0),
      ]
    })
    const member_ids = await listKnowledgeMembers(player_id)
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldMapRevealed, {
      player_ids: member_ids,
      revealer_id: player_id,
      revision,
      cells: revealed,
      sites_found: sites_found.map(site => ({
        name: site.name,
        x: site.x,
        y: site.y,
      })),
    }))
  }

  return {
    newly: newly.length,
    sites_found,
    contacts,
  }
}
