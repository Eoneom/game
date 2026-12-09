import { planMovementRoute } from '#app/command/troop/movement/route'
import { Factory } from '#app/factory'
import { TerrainRoutePort } from '#app/service/route/terrain'
import { MapWorld } from '#app/test-support/map-world'
import { CellEntity } from '#core/world/cell/entity'
import {
  cellIndexOf,
  MapKnowledge,
} from '#core/world/fog/knowledge'
import { decodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  Feature,
  featureFlags,
} from '#core/world/value/feature'
import { Terrain } from '#core/world/value/terrain'

const at = (x: number, y: number): Coordinates => ({
  x,
  y,
})

const row = (y: number, from = 1, to = 40): Coordinates[] => Array.from({ length: to - from + 1 }, (_, index) => at(from + index, y))

const origin = at(2, 10)
const destination = at(30, 10)

/**
 * Slice 064 « Paths under the fog »: a movement plans its path, and so its duration, with what its player knows. A
 * 40 × 40 plain with a marsh row between the two ends and a road two rows below it.
 */
describe('planMovementRoute under the fog (slice 064)', () => {
  let world: MapWorld

  const paint = (coordinates: Coordinates, terrain: Terrain, features: Feature[] = []) => {
    const cell = world.cellAt(coordinates)
    world.cells.set(`${coordinates.x}:${coordinates.y}`, CellEntity.create({
      id: cell.id,
      coordinates,
      terrain,
      features: featureFlags(features),
      resource_coefficient: cell.resource_coefficient,
      solar_coefficient: cell.solar_coefficient,
    }))
  }

  const knows = (player_id: string, cells: Coordinates[]) => {
    world.maps.set(player_id, {
      knowledge: MapKnowledge.fromIndices(cells.map(cellIndexOf)),
      revision: 1,
      mapped_count: cells.length,
    })
  }

  beforeEach(() => {
    world = new MapWorld()
    for (const cell of row(10)) {
      paint(cell, Terrain.MARSH)
    }
    for (const cell of row(12)) {
      paint(cell, Terrain.PLAIN, [ Feature.ROAD ])
    }
    world.addPlayer('scout-owner')
    world.addPlayer('ally')
    world.addPlayer('system', { system_controlled: true })
    world.install()
    Factory.setRoutePort(new TerrainRoutePort())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps off a road on cells the player has never mapped', async () => {
    knows('scout-owner', [
      origin,
      destination,
    ])

    const route = await planMovementRoute({
      origin,
      destination,
      player_id: 'scout-owner',
    })

    expect(route.road_steps).toBe(0)
    expect(decodePath(route.path).some(cell => cell.y === 12)).toBe(false)
  })

  it('follows a road the player has mapped, at its cost', async () => {
    knows('scout-owner', row(12))
    const blind = await planMovementRoute({
      origin,
      destination,
      player_id: 'system',
    })

    const route = await planMovementRoute({
      origin,
      destination,
      player_id: 'scout-owner',
    })

    expect(route.road_steps).toBeGreaterThan(20)
    expect(route.distance).toBe(blind.distance)
  })

  it('follows a road an alliance member has mapped', async () => {
    knows('ally', row(12))
    world.ally('alliance', [
      'scout-owner',
      'ally',
    ])

    const route = await planMovementRoute({
      origin,
      destination,
      player_id: 'scout-owner',
    })

    expect(route.road_steps).toBeGreaterThan(20)
  })

  it('makes a hidden road no shorter than the plain beside it', async () => {
    const hidden = await planMovementRoute({
      origin,
      destination,
      player_id: 'scout-owner',
    })
    knows('scout-owner', row(12))
    const known = await planMovementRoute({
      origin,
      destination,
      player_id: 'scout-owner',
    })

    expect(hidden.distance).toBeGreaterThan(known.distance)
  })

  it('plans with the whole map for system players and movements without a player', async () => {
    const knownCells = vi.spyOn(Factory.getFogPort(), 'knownCells')

    const system = await planMovementRoute({
      origin,
      destination,
      player_id: 'system',
    })
    const nobody = await planMovementRoute({
      origin,
      destination,
      player_id: null,
    })

    expect(system.road_steps).toBeGreaterThan(20)
    expect(nobody).toEqual(system)
    expect(knownCells).toHaveBeenCalledTimes(1)
  })

  it('uses the known cells it is given without reading the fog again', async () => {
    const knownCells = vi.spyOn(Factory.getFogPort(), 'knownCells')

    const route = await planMovementRoute({
      origin,
      destination,
      player_id: 'scout-owner',
      known: MapKnowledge.empty(),
    })

    expect(route.road_steps).toBe(0)
    expect(knownCells).not.toHaveBeenCalled()
  })
})
