import { Factory } from '#app/factory'
import type { AppLogger } from '#app/port/logger'
import { ProductionWorld } from '#app/test-support/production-world'
import { progressGatherAllCities } from '#command/city/progress-gather-all'
import { progressGatherAllPermanentOutposts } from '#command/outpost/progress-gather-all'
import { BuildingCode } from '#core/building/constant/code'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { TroopCode } from '#core/troop/constant/code'

const PRODUCING = {
  [BuildingCode.RECYCLING_PLANT]: 5,
  [BuildingCode.MUSHROOM_FARM]: 5,
  [BuildingCode.SOLAR_PANEL]: 8,
  [BuildingCode.PLASTIC_WAREHOUSE]: 3,
  [BuildingCode.MUSHROOM_WAREHOUSE]: 3,
}

const isWhole = (value: number) => Number.isInteger(value)

/** The bulk gathering pulse (slice 072 §4.2): what it writes, what it skips and when it takes tribute. */
describe('gathering pulse', () => {
  let world: ProductionWorld
  let warnings: string[]

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    vi.setSystemTime(60_000)
    world = new ProductionWorld()
    world.install()
    warnings = []
    const logger = (): AppLogger => ({
      error: () => undefined,
      warn: (message: string) => {
        warnings.push(message)
      },
      info: () => undefined,
      debug: () => undefined,
      child: logger,
    })
    vi.spyOn(Factory, 'getLogger').mockImplementation(logger)
    vi.spyOn(Factory, 'getTickLogger').mockImplementation(logger)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const at = (x: number) => ({
    x,
    y: x,
  })

  it('writes nothing and emits nothing when no time has passed', async () => {
    const player = world.addPlayer({ name: 'alpha' })
    world.addCity({
      player,
      name: 'fresh',
      at: at(1),
      buildings: PRODUCING,
      gathered_at: 60_000,
    })

    await progressGatherAllCities()

    expect(world.callCount('resource_stock.creditGathered')).toBe(0)
    expect(world.callCount('occupation.listOpenAt')).toBe(0)
    expect(world.callCount('occupation.saveTributes')).toBe(0)
    expect(world.events).toEqual([])
  })

  it('writes every changed stock in one call and reads the occupations only once', async () => {
    const player = world.addPlayer({ name: 'alpha' })
    const cities = [
      1,
      2,
      3,
    ].map(x => world.addCity({
      player,
      name: `city-${x}`,
      at: at(x),
      buildings: PRODUCING,
      gathered_at: 0,
    }))
    // Idle for 30 s only: its clocks lag by less than the refresh delay, so it is not written.
    const idle = world.addCity({
      player,
      name: 'idle',
      at: at(4),
      buildings: {},
      gathered_at: 30_000,
    })

    await progressGatherAllCities()

    expect(world.callCount('resource_stock.creditGathered')).toBe(1)
    expect(world.callCount('resource_stock.updateOne')).toBe(0)
    expect(world.callCount('occupation.listOpenAt')).toBe(1)
    // Nothing was taken, so no tribute is written.
    expect(world.callCount('occupation.saveTributes')).toBe(0)
    for (const city of cities) {
      expect(world.stockOf(city).plastic).toBeGreaterThan(0)
      expect(world.stockOf(city).last_plastic_gather).toBe(60_000)
    }
    expect(world.stockOf(idle).last_plastic_gather).toBe(30_000)
    expect(world.events.map(({ event }) => event)).toEqual(cities.map(() => AppEvent.CityResourcesGathered))
  })

  it('stops at the warehouses', async () => {
    const player = world.addPlayer({ name: 'alpha' })
    const city = world.addCity({
      player,
      name: 'full',
      at: at(1),
      buildings: PRODUCING,
      stock: {
        plastic: 1_000_000,
        mushroom: 1_000_000,
      },
      gathered_at: 0,
    })

    await progressGatherAllCities()

    expect(world.stockOf(city).plastic).toBe(1_000_000)
    expect(world.stockOf(city).mushroom).toBe(1_000_000)
  })

  it('takes tribute only from occupied places and writes whole stocks', async () => {
    const owner = world.addPlayer({ name: 'alpha' })
    const occupier = world.addPlayer({ name: 'delta' })
    const free = world.addCity({
      player: owner,
      name: 'free',
      at: at(1),
      buildings: PRODUCING,
      gathered_at: 0,
    })
    const occupied = world.addCity({
      player: owner,
      name: 'occupied',
      at: at(2),
      buildings: PRODUCING,
      gathered_at: 0,
    })
    const occupation = world.occupy({
      place: occupied,
      occupier,
      policy: 'normal',
      started_at: 0,
    })

    await progressGatherAllCities()

    expect(world.callCount('occupation.saveTributes')).toBe(1)
    const tribute = world.occupations.get(occupation.id)?.tribute
    expect(tribute?.plastic).toBeGreaterThan(0)
    // The occupied city keeps less than the free one, both stored in whole units.
    expect(world.stockOf(occupied).plastic).toBeLessThan(world.stockOf(free).plastic)
    for (const city of [
      free,
      occupied,
    ]) {
      const stock = world.stockOf(city)
      expect([
        stock.plastic,
        stock.mushroom,
        stock.plasma,
        stock.water,
      ].every(isWhole)).toBe(true)
    }
  })

  it('skips a city without a stock with a warning and gathers the others', async () => {
    const player = world.addPlayer({ name: 'alpha' })
    const broken = world.addCity({
      player,
      name: 'broken',
      at: at(1),
      buildings: PRODUCING,
      gathered_at: 0,
    })
    const sound = world.addCity({
      player,
      name: 'sound',
      at: at(2),
      buildings: PRODUCING,
      gathered_at: 0,
    })
    world.stocks.delete(broken.cell_id)

    await progressGatherAllCities()

    expect(warnings).toEqual([ 'city skipped by the gathering pulse: missing owner, cell or stock' ])
    expect(world.stockOf(sound).last_plastic_gather).toBe(60_000)
  })

  it('gathers permanent outposts only', async () => {
    const player = world.addPlayer({ name: 'alpha' })
    const permanent = world.addOutpost({
      player,
      at: at(1),
      troops: {
        [TroopCode.FARMER]: 10,
        [TroopCode.RECYCLER]: 10,
      },
      gathered_at: 0,
    })
    const camp = world.addOutpost({
      player,
      at: at(2),
      type: OutpostType.TEMPORARY,
      troops: {
        [TroopCode.FARMER]: 10,
        [TroopCode.RECYCLER]: 10,
      },
      gathered_at: 0,
    })

    await progressGatherAllPermanentOutposts()

    expect(world.stockOf(permanent).mushroom).toBeGreaterThan(0)
    expect(world.stockOf(camp).last_mushroom_gather).toBe(0)
    expect(world.events).toEqual([
      {
        event: AppEvent.OutpostResourcesGathered,
        payload: {
          outpost_id: permanent.id,
          player_id: player.id,
        },
      },
    ])
  })
  describe('gathering precision (slice 006, fix of 2026-12-06)', () => {
    const FULL = {
      [BuildingCode.RECYCLING_PLANT]: 5,
      [BuildingCode.MUSHROOM_FARM]: 5,
      [BuildingCode.SOLAR_PANEL]: 8,
    }

    it('writes a full warehouse for its moved clock, without tribute and without event', async () => {
      const owner = world.addPlayer({ name: 'alpha' })
      const occupier = world.addPlayer({ name: 'delta' })
      const full = world.addCity({
        player: owner,
        name: 'full',
        at: at(1),
        buildings: FULL,
        stock: {
          plastic: 1_000_000,
          mushroom: 1_000_000,
        },
        gathered_at: 0,
      })
      world.occupy({
        place: full,
        occupier,
        policy: 'normal',
        started_at: 0,
      })

      await progressGatherAllCities()

      expect(world.callCount('resource_stock.creditGathered')).toBe(1)
      expect(world.stockOf(full).last_plastic_gather).toBe(60_000)
      expect(world.stockOf(full).last_mushroom_gather).toBe(60_000)
      expect(world.stockOf(full).plastic).toBe(1_000_000)
      // Nothing grew: no occupation read, no tribute, no event.
      expect(world.callCount('occupation.listOpenAt')).toBe(0)
      expect(world.callCount('occupation.saveTributes')).toBe(0)
      expect(world.events).toEqual([])
    })

    it('takes tribute and emits an event only for the stocks that grew', async () => {
      const owner = world.addPlayer({ name: 'alpha' })
      const occupier = world.addPlayer({ name: 'delta' })
      const full = world.addCity({
        player: owner,
        name: 'full',
        at: at(1),
        buildings: FULL,
        stock: {
          plastic: 1_000_000,
          mushroom: 1_000_000,
        },
        gathered_at: 0,
      })
      const growing = world.addCity({
        player: owner,
        name: 'growing',
        at: at(2),
        buildings: PRODUCING,
        gathered_at: 0,
      })
      for (const place of [
        full,
        growing,
      ]) {
        world.occupy({
          place,
          occupier,
          policy: 'normal',
          started_at: 0,
        })
      }

      await progressGatherAllCities()

      expect(world.callCount('resource_stock.creditGathered')).toBe(1)
      expect(world.callCount('occupation.listOpenAt')).toBe(1)
      const tributes = [ ...world.occupations.values() ].map(occupation => ({
        place: occupation.location_id,
        plastic: occupation.tribute.plastic,
      }))
      expect(tributes).toEqual([
        {
          place: full.id,
          plastic: 0,
        },
        {
          place: growing.id,
          plastic: expect.any(Number),
        },
      ])
      expect(tributes[1].plastic).toBeGreaterThan(0)
      expect(world.events).toEqual([
        {
          event: AppEvent.CityResourcesGathered,
          payload: {
            city_id: growing.id,
            player_id: owner.id,
          },
        },
      ])
    })

    it('rewrites a fully idle settlement once its clocks lag by a minute, without crediting the idle time', async () => {
      const player = world.addPlayer({ name: 'alpha' })
      const recent = world.addCity({
        player,
        name: 'recent',
        at: at(1),
        buildings: {},
        gathered_at: 1,
      })
      const frozen = world.addCity({
        player,
        name: 'frozen',
        at: at(2),
        buildings: {},
        gathered_at: 0,
      })
      const before = world.stockOf(frozen)

      await progressGatherAllCities()

      expect(world.callCount('resource_stock.creditGathered')).toBe(1)
      expect(world.stockOf(recent).last_plasma_gather).toBe(1)
      expect(world.stockOf(frozen).last_plasma_gather).toBe(60_000)
      expect(world.stockOf(frozen).last_water_gather).toBe(60_000)
      expect(world.stockOf(frozen).plasma).toBe(before.plasma)
      expect(world.events).toEqual([])
    })

    it('writes nothing for an idle settlement refreshed less than a minute ago', async () => {
      const player = world.addPlayer({ name: 'alpha' })
      world.addCity({
        player,
        name: 'recent',
        at: at(1),
        buildings: {},
        gathered_at: 1,
      })

      await progressGatherAllCities()

      expect(world.callCount('resource_stock.creditGathered')).toBe(0)
    })

    it('keeps a spend committed between the pulse read and its write', async () => {
      const player = world.addPlayer({ name: 'alpha' })
      const twin = (name: string, x: number) => world.addCity({
        player,
        name,
        at: at(x),
        buildings: PRODUCING,
        stock: {
          plastic: 1_000,
          mushroom: 1_000,
        },
        gathered_at: 0,
      })
      const spender = twin('spender', 1)
      const reference = twin('reference', 2)
      const port = Factory.getOccupationPort()
      const openAtPlaces = port.openAtPlaces.bind(port)
      // A command spends 400 plastic while the pulse is between its read of the stocks and its write.
      vi.spyOn(port, 'openAtPlaces').mockImplementation(async places => {
        world.stocks.set(spender.cell_id, world.stockOf(spender).purchase({
          resource: {
            plastic: 400,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
        }))
        return openAtPlaces(places)
      })

      await progressGatherAllCities()

      expect(world.stockOf(reference).plastic).toBeGreaterThan(1_000)
      expect(world.stockOf(spender).plastic).toBe(world.stockOf(reference).plastic - 400)
      expect(world.stockOf(spender).mushroom).toBe(world.stockOf(reference).mushroom)
    })
  })
})
