import assert from 'assert'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { Factory } from '#adapter/factory'
import { outpostSetPermanent } from '#app/command/outpost/set-permanent'
import { ensureTerritoryBuilt } from '#app/command/territory/ensure-built'
import { rebuildTerritory } from '#app/command/territory/rebuild'
import { AppService } from '#app/service'
import { TerritoryWorld } from '#app/test-support/territory-world'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { TerritoryError } from '#core/territory/error'
import { TerritoryService } from '#core/territory/service'
import { WorldService } from '#core/world/service'
import type { Coordinates } from '#core/world/value/coordinates'

const at = (x: number, y: number): Coordinates => ({
  x,
  y,
})

describe('territory lifecycle (slice 065)', () => {
  let world: TerritoryWorld
  const port = () => Factory.getTerritoryPort()

  /** A city founded the way the commands do it: written, then announced to the port. */
  const foundCity = async (id: string, player_id: string, seat: Coordinates, claimed_since: number) => {
    world.addCity(id, player_id, seat, claimed_since)
    await port().onSettlementChanged({
      cell: { coordinates: seat },
      kind: 'city',
      at: claimed_since,
    })
  }

  const permanentOutpost = async (id: string, player_id: string, seat: Coordinates, claimed_since: number) => {
    world.addOutpost(id, player_id, seat, {
      type: OutpostType.PERMANENT,
      claimed_since,
    })
    await port().onSettlementChanged({
      cell: { coordinates: seat },
      kind: 'outpost',
      at: claimed_since,
    })
  }

  beforeEach(() => {
    world = new TerritoryWorld().install()
    world.addPlayer('p1')
    world.addPlayer('p2')
    world.addPlayer('p3')
    world.addPlayer('bot', { system_controlled: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('claims', () => {
    it('gives a founded city its 25-cell diamond with its founding time, and broadcasts the change', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)

      expect(world.snapshot()).toHaveLength(25)
      expect(world.snapshot().every(row => row.player_id === 'p1' && row.claimed_at === 1000 && row.location_id === 'c1')).toBe(true)
      expect(world.eventsNamed(AppEvent.WorldTerritoryUpdated)).toEqual([
        {
          min_x: 7,
          max_x: 13,
          min_y: 7,
          max_y: 13,
        },
      ])
      expect(world.counters.get('p1')?.territory_peak).toBe(25)
    })

    it('clips a first city near the world edge', async () => {
      await foundCity('c1', 'p1', at(1, 1), 1000)
      expect(world.snapshot()).toHaveLength(10)
    })

    it('gives camps nothing: a neighbour city claims the cell of a camp', async () => {
      world.addOutpost('camp', 'p2', at(12, 10))
      // A camp set up, emptied or destroyed never calls the territory; a recompute around it changes nothing.
      await port().onSettlementChanged({
        cell: { coordinates: at(12, 10) },
        kind: 'outpost',
        at: 500,
      })
      expect(world.snapshot()).toHaveLength(0)

      await foundCity('c1', 'p1', at(10, 10), 1000)
      expect(world.ownerAt(at(12, 10))).toBe('p1')
    })

    it('keeps the older claim on an overlap and lets each settlement keep its own seat', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      await foundCity('c2', 'p2', at(14, 10), 2000)

      // (11,10) to (13,10): within 3 of c1, claimed first.
      expect(world.ownerAt(at(13, 10))).toBe('p1')
      expect(world.ownerAt(at(12, 11))).toBe('p1')
      expect(world.ownerAt(at(14, 10))).toBe('p2')
      expect(world.ownerAt(at(15, 10))).toBe('p2')
      expect(world.ownerAt(at(14, 12))).toBe('p2')
    })

    it('takes the territory lock before reading the claimants', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      expect(world.calls.slice(0, 3)).toEqual([
        'lock',
        'listClaimants',
        'replaceCells',
      ])
    })
  })

  describe('« Rendre permanent »', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: [ 'Date' ] })
      vi.setSystemTime(5000)
    })

    it('starts the claim with a new claim time and claims only the free cells of its cross', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      world.addOutpost('camp', 'p2', at(14, 10))

      await outpostSetPermanent({
        outpost_id: 'camp',
        player_id: 'p2',
      })

      const outpost = world.outposts.find(entry => entry.id === 'camp')
      expect(outpost?.type).toBe(OutpostType.PERMANENT)
      expect(outpost?.claimed_since).toBe(5000)
      expect(world.rowAt(at(14, 10))).toMatchObject({
        player_id: 'p2',
        location_kind: 'outpost',
        claimed_at: 5000,
      })
      expect(world.ownerAt(at(15, 10))).toBe('p2')
      expect(world.ownerAt(at(14, 9))).toBe('p2')
      expect(world.ownerAt(at(14, 11))).toBe('p2')
      // Already c1's, claimed earlier.
      expect(world.ownerAt(at(13, 10))).toBe('p1')
    })

    it('is refused when the camp cell lies in another player territory; the camp stays', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      world.addOutpost('camp', 'p2', at(12, 10))

      await assert.rejects(() => outpostSetPermanent({
        outpost_id: 'camp',
        player_id: 'p2',
      }), new RegExp(TerritoryError.CELL_CLAIMED))
      expect(world.outposts.find(entry => entry.id === 'camp')?.type).toBe(OutpostType.TEMPORARY)
      expect(world.ownerAt(at(12, 10))).toBe('p1')
    })

    it('is allowed on the player own land', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      world.addOutpost('camp', 'p1', at(12, 10))

      await outpostSetPermanent({
        outpost_id: 'camp',
        player_id: 'p1',
      })

      expect(world.rowAt(at(12, 10))?.location_id).toBe('camp')
      expect(world.rowAt(at(13, 10))?.location_id).toBe('c1')
    })
  })

  describe('releases and captures', () => {
    it('releases the cells of an abandoned permanent outpost to the next covering settlement', async () => {
      await permanentOutpost('o1', 'p1', at(14, 10), 500)
      await foundCity('c2', 'p2', at(10, 10), 1000)
      expect(world.ownerAt(at(13, 10))).toBe('p1')

      world.outposts = world.outposts.filter(outpost => outpost.id !== 'o1')
      await port().onSettlementChanged({
        cell: { coordinates: at(14, 10) },
        kind: 'outpost',
        at: 2000,
      })

      expect(world.ownerAt(at(13, 10))).toBe('p2')
      expect(world.ownerAt(at(14, 10))).toBeNull()
      expect(world.ownerAt(at(15, 10))).toBeNull()
    })

    it('never lowers territory_peak', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      world.cities = []
      await port().onSettlementChanged({
        cell: { coordinates: at(10, 10) },
        kind: 'city',
        at: 2000,
      })
      expect(world.snapshot()).toHaveLength(0)
      expect(world.counters.get('p1')?.territory_peak).toBe(25)
    })

    it('hands the rows of a captured city to the new owner with the claim time unchanged', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      await permanentOutpost('o1', 'p1', at(14, 10), 2000)

      await port().onCaptured({
        kind: 'city',
        location_id: 'c1',
        player_id: 'p2',
        cell: { coordinates: at(10, 10) },
        at: 3000,
      })

      const city_rows = world.snapshot().filter(row => row.location_id === 'c1')
      expect(city_rows).toHaveLength(25)
      expect(city_rows.every(row => row.player_id === 'p2' && row.claimed_at === 1000)).toBe(true)
      // The outpost stays with its owner.
      expect(world.rowAt(at(14, 10))?.player_id).toBe('p1')
      expect(world.counters.get('p2')?.territory_peak).toBe(25)
    })
  })

  describe('rebuild', () => {
    it('equals the result of incremental changes on a sequence of foundings, permanents, abandons and captures', async () => {
      vi.useFakeTimers({ toFake: [ 'Date' ] })
      vi.setSystemTime(10_000)
      await foundCity('c1', 'p1', at(10, 10), 1000)
      await foundCity('c2', 'p2', at(15, 11), 2000)
      await permanentOutpost('o1', 'p3', at(12, 13), 1500)
      world.addOutpost('camp', 'p2', at(18, 11))
      await outpostSetPermanent({
        outpost_id: 'camp',
        player_id: 'p2',
      })
      await foundCity('c3', 'p3', at(20, 20), 3000)
      world.outposts = world.outposts.filter(outpost => outpost.id !== 'o1')
      await port().onSettlementChanged({
        cell: { coordinates: at(12, 13) },
        kind: 'outpost',
        at: 4000,
      })
      world.cities = world.cities.map(city => city.id === 'c2' ? Object.assign(Object.create(Object.getPrototypeOf(city)), city, { player_id: 'p1' }) : city)
      await port().onCaptured({
        kind: 'city',
        location_id: 'c2',
        player_id: 'p1',
        cell: { coordinates: at(15, 11) },
        at: 5000,
      })
      const incremental = world.snapshot()

      const result = await rebuildTerritory()

      expect(world.snapshot()).toEqual(incremental)
      expect(result.cells).toBe(incremental.length)
    })

    it('builds the table once at boot', async () => {
      world.addCity('c1', 'p1', at(10, 10), 1000)
      world.addOutpost('camp', 'p2', at(30, 30))
      world.addOutpost('o1', 'p2', at(20, 20), {
        type: OutpostType.PERMANENT,
        claimed_since: 1000,
      })

      await ensureTerritoryBuilt({ at: 2000 })
      expect(world.snapshot()).toHaveLength(30)
      expect(world.ownerAt(at(30, 30))).toBeNull()
      expect(world.built).toBe(true)

      world.territory.clear()
      await ensureTerritoryBuilt({ at: 3000 })
      expect(world.snapshot()).toHaveLength(0)
    })
  })

  describe('building ban', () => {
    beforeEach(async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      await foundCity('cb', 'bot', at(30, 30), 1000)
    })

    const assertMaySettle = (player_id: string, coordinates: Coordinates, allow_own_settlement = true) => port().assertMaySettle({
      player_id,
      cell: { coordinates },
      allow_own_settlement,
    })

    it('refuses foreign land, allies and system players included', async () => {
      world.ally('a', [
        'p1',
        'p2',
      ])
      await assert.rejects(() => assertMaySettle('p2', at(12, 10)), new RegExp(TerritoryError.CELL_CLAIMED))
      await assert.rejects(() => assertMaySettle('p3', at(12, 10)), new RegExp(TerritoryError.CELL_CLAIMED))
      await assert.rejects(() => assertMaySettle('p1', at(31, 30)), new RegExp(TerritoryError.CELL_CLAIMED))
    })

    it('allows free land and the player own land', async () => {
      await assertMaySettle('p2', at(20, 10))
      await assertMaySettle('p1', at(12, 10))
    })

    it('lets troops join an own camp set up before the land was claimed, but not a camp of another player', async () => {
      world.addOutpost('old-camp', 'p2', at(11, 11))
      await assertMaySettle('p2', at(11, 11))
      await assert.rejects(() => assertMaySettle('p3', at(11, 11)), new RegExp(TerritoryError.CELL_CLAIMED))
      // « Rendre permanent » and settling do not take that exception.
      await assert.rejects(() => assertMaySettle('p2', at(11, 11), false), new RegExp(TerritoryError.CELL_CLAIMED))
    })

    it('takes the lock first when asked (arrival, « Rendre permanent », settling)', async () => {
      world.calls = []
      await port().assertMaySettle({
        player_id: 'p1',
        cell: { cell_id: world.cellAt(at(12, 10)).id },
        lock: true,
      })
      expect(world.calls).toEqual([ 'lock' ])
    })
  })

  describe('first city spawn', () => {
    it('skips cells whose diamond is claimed and returns one with a free diamond', async () => {
      await foundCity('c1', 'p1', at(10, 10), 1000)
      vi.spyOn(WorldService, 'getRandomCoordinates')
        .mockReturnValueOnce(at(10, 10))
        .mockReturnValueOnce(at(12, 10))
        .mockReturnValueOnce(at(15, 10))
        .mockReturnValueOnce(at(20, 20))

      const cell = await AppService.selectCityFirstCell()

      expect(cell.coordinates).toEqual(at(20, 20))
      // (15,10) is free but its diamond meets c1's land.
      expect(TerritoryService.claimCells(at(15, 10), 'city').some(entry => world.ownerAt(entry) !== null)).toBe(true)
    })
  })
})
