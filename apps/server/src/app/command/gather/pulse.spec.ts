import { Factory } from '#adapter/factory'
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

    expect(world.callCount('resource_stock.updateMany')).toBe(0)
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
    const idle = world.addCity({
      player,
      name: 'idle',
      at: at(4),
      buildings: {},
      gathered_at: 0,
    })

    await progressGatherAllCities()

    expect(world.callCount('resource_stock.updateMany')).toBe(1)
    expect(world.callCount('resource_stock.updateOne')).toBe(0)
    expect(world.callCount('occupation.listOpenAt')).toBe(1)
    // Nothing was taken, so no tribute is written.
    expect(world.callCount('occupation.saveTributes')).toBe(0)
    for (const city of cities) {
      expect(world.stockOf(city).plastic).toBeGreaterThan(0)
      expect(world.stockOf(city).last_plastic_gather).toBe(60_000)
    }
    expect(world.stockOf(idle).last_plastic_gather).toBe(0)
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
})
