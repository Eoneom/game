import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import {
  cityUpkeepShare,
  gameHourMs,
  movementUpkeep,
  readUpkeep,
  upkeepStateOf,
} from '#app/service/upkeep'
import { getUpkeepView } from '#app/query/troop/upkeep'
import { BuildingCode } from '#core/building/constant/code'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import {
  TROOP_UPKEEP,
  UPKEEP_FREE_PERIOD_MS,
} from '#core/troop/constant/upkeep'
import { initialUpkeepState } from '#core/troop/upkeep'
import * as time from '#shared/time'

/** Mushroom per real second by city id, as the production loader would compute it. */
const production = vi.hoisted(() => new Map<string, number>())

vi.mock('#app/service/production', async importOriginal => ({
  ...await importOriginal<typeof import('#app/service/production')>(),
  loadCityProductionInputs: vi.fn(async ({ targets }: { targets: { city: { id: string } }[] }) => new Map(targets.map(({ city }) => [
    city.id,
    { input: { city_id: city.id } },
  ]))),
}))
vi.mock('#core/production/city', async importOriginal => ({
  ...await importOriginal<typeof import('#core/production/city')>(),
  cityEarningsPerSecond: vi.fn((input: { city_id: string }) => ({
    plastic: 0,
    mushroom: production.get(input.city_id) ?? 0,
    plasma: 0,
    water: 0,
  })),
}))

/** Slice 077: the upkeep reading shared by the tick, the reads and the Letter. */
describe('upkeep service', () => {
  const AT = 1_000_000_000
  const HOUR = gameHourMs()
  let stored: ReturnType<typeof initialUpkeepState> | null

  beforeEach(() => {
    stored = null
    vi.spyOn(time, 'now').mockReturnValue(AT)
    production.clear()
    // 1 mushroom per real second = 3 600 per real hour.
    production.set('c-home', 1_000 / HOUR * 3_000)
    production.set('c-farm', 1_000 / HOUR * 1_000)
    const cities = [
      {
        id: 'c-home',
        player_id: 'p1',
        name: 'Rouille',
        cell_id: 'cell-home',
      },
      {
        id: 'c-farm',
        player_id: 'p1',
        name: 'Ferme',
        cell_id: 'cell-farm',
      },
      {
        id: 'c-ally',
        player_id: 'ally',
        name: 'Alliée',
        cell_id: 'cell-ally',
      },
      {
        id: 'c-occupied',
        player_id: 'p1',
        name: 'Prise',
        cell_id: 'cell-occupied',
      },
    ]
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player_upkeep: {
        listStacks: vi.fn(async ({ player_id }: { player_id?: string } = {}) => [
          {
            player_id: 'p1',
            code: TroopCode.LEGIONNAIRE,
            cell_id: 'cell-home',
            count: 100,
          },
          {
            player_id: 'p1',
            code: TroopCode.LEGIONNAIRE,
            cell_id: null,
            count: 10,
          },
          {
            player_id: 'p1',
            code: TroopCode.LEGIONNAIRE,
            cell_id: 'cell-ally',
            count: 10,
          },
          {
            player_id: 'p1',
            code: TroopCode.LEGIONNAIRE,
            cell_id: 'cell-occupied',
            count: 10,
          },
          {
            player_id: 'ally',
            code: TroopCode.EXPLORER,
            cell_id: 'cell-ally',
            count: 1,
          },
        ].filter(row => !player_id || row.player_id === player_id)),
        get: vi.fn(async () => stored),
      },
      city: {
        listAll: vi.fn(async () => cities),
        searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => cities.find(city => city.cell_id === cell_id) ?? null),
      },
      occupation: {
        listOpen: vi.fn(async () => [ {
          cell_id: 'cell-occupied',
          occupier_player_id: 'enemy',
        } ]),
      },
      building: {
        listByCityIds: vi.fn(async (ids: string[]) => [
          {
            city_id: 'c-home',
            code: BuildingCode.REFECTORY,
            level: 10,
          },
          {
            city_id: 'c-ally',
            code: BuildingCode.REFECTORY,
            level: 5,
          },
          {
            city_id: 'c-home',
            code: BuildingCode.MUSHROOM_FARM,
            level: 3,
          },
        ].filter(building => ids.includes(building.city_id))),
      },
      technology: {
        listByPlayerIds: vi.fn(async () => [
          {
            player_id: 'p1',
            code: TechnologyCode.RATIONING,
            level: 10,
          },
          {
            player_id: 'p1',
            code: TechnologyCode.FIELD_RATIONS,
            level: 10,
          },
          {
            player_id: 'p1',
            code: TechnologyCode.AGRONOMY,
            level: 2,
          },
        ]),
      },
      resource_stock: {
        listByCellIds: vi.fn(async () => [
          {
            id: 'stock-home',
            cell_id: 'cell-home',
            mushroom: 1_000,
          },
        ]),
      },
      cell: {
        listByIds: vi.fn(async (ids: string[]) => ids.map((id, index) => ({
          id,
          coordinates: {
            x: index,
            y: 1,
          },
        }))),
        getCell: vi.fn(async ({ coordinates }: { coordinates: { x: number } }) => {
          if (coordinates.x < 0) {
            throw new Error('world:cell-not-found')
          }
          return { id: coordinates.x === 1 ? 'cell-home' : 'cell-ally' }
        }),
      },
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('places every stack (§1.1): own city with its Réfectoire, movement, ally host, occupied city', async () => {
    const reading = (await readUpkeep({
      player_id: 'p1',
      at: AT,
    })).get('p1')
    assert.ok(reading)
    // Légionnaire 25/h. Rationnement 10 ÷1.5 for all; Réfectoire 10 ÷1.8 at home, 5 ÷1.4 at the ally; Vivres 10 ÷1.5 on campaign.
    const home = 100 * 25 / 1.5 / 1.8
    const ally = 10 * 25 / 1.5 / 1.4
    const campaign = 20 * 25 / 1.5 / 1.5
    assert.ok(Math.abs(reading.rates.en_ville - (home + ally)) < 1e-6)
    assert.ok(Math.abs(reading.rates.en_campagne - campaign) < 1e-6)
    assert.equal(reading.rates.raw, 130 * 25)
    assert.deepEqual(reading.levels, {
      rationing_level: 10,
      field_rations_level: 10,
    })
    assert.deepEqual(reading.cities.map(city => [
      city.city.id,
      Math.round(city.production_per_hour),
      city.stock?.mushroom ?? null,
      city.refectory_level,
    ]), [
      [
        'c-home',
        3_000,
        1_000,
        10,
      ],
      [
        'c-farm',
        1_000,
        null,
        0,
      ],
      [
        'c-occupied',
        0,
        null,
        0,
      ],
    ])
    assert.equal(Math.round(reading.production_per_hour), 4_000)
  })

  it('reads every Player with troops or cities without a filter', async () => {
    const readings = await readUpkeep({ at: AT })
    assert.deepEqual([ ...readings.keys() ].sort(), [
      'ally',
      'p1',
    ])
    // The ally's own scout, in its own city with Réfectoire 5.
    assert.ok(Math.abs((readings.get('ally')?.rates.total ?? 0) - TROOP_UPKEEP[TroopCode.EXPLORER] / 1.4) < 1e-9)
  })

  it('gives a city its share per real second, charged once past charge_from', async () => {
    stored = {
      ...initialUpkeepState({
        player_id: 'p1',
        at: AT - 1,
        free_period_ms: 0,
      }),
    }
    const share = await cityUpkeepShare({
      city_id: 'c-home',
      player_id: 'p1',
      at: AT,
    })
    assert.equal(share.charged, true)
    assert.ok(share.mushroom_per_second > 0)
    const farm = await cityUpkeepShare({
      city_id: 'c-farm',
      player_id: 'p1',
      at: AT,
    })
    // Fed: shares follow production, 3 to 1.
    assert.ok(Math.abs(share.mushroom_per_second / farm.mushroom_per_second - 3) < 1e-9)

    stored = null
    assert.equal((await cityUpkeepShare({
      city_id: 'c-home',
      player_id: 'p1',
      at: AT,
    })).charged, false)
  })

  it('creates no row on a read: a missing row is charged 72 h from now', async () => {
    const state = await upkeepStateOf({
      player_id: 'p1',
      at: AT,
    })
    assert.equal(state.charge_from, AT + UPKEEP_FREE_PERIOD_MS)
  })

  it('prices the units of a movement on campaign and at home', async () => {
    const from_home = await movementUpkeep({
      player_id: 'p1',
      troops: [ {
        code: TroopCode.LEGIONNAIRE,
        count: 10,
      } ],
      origin: {
        x: 1,
        y: 1,
      },
    })
    assert.ok(Math.abs(from_home.upkeep_per_hour - 10 * 25 / 1.5 / 1.5) < 1e-9)
    assert.ok(Math.abs(from_home.upkeep_per_hour_en_ville - 10 * 25 / 1.5 / 1.8) < 1e-9)

    // From someone else's city or an unknown cell: no Réfectoire.
    const elsewhere = await movementUpkeep({
      player_id: 'p1',
      troops: [ {
        code: TroopCode.LEGIONNAIRE,
        count: 10,
      } ],
      origin: {
        x: 2,
        y: 1,
      },
    })
    assert.ok(Math.abs(elsewhere.upkeep_per_hour_en_ville - 10 * 25 / 1.5) < 1e-9)
    const lost = await movementUpkeep({
      player_id: 'p1',
      troops: [ {
        code: TroopCode.LEGIONNAIRE,
        count: 1,
      } ],
      origin: {
        x: -1,
        y: 1,
      },
    })
    assert.ok(lost.upkeep_per_hour_en_ville > 0)
    assert.deepEqual(await movementUpkeep({
      player_id: 'p1',
      troops: [],
      origin: {
        x: 1,
        y: 1,
      },
    }), {
      upkeep_per_hour: 0,
      upkeep_per_hour_en_ville: 0,
    })
  })

  it('reads the upkeep view live, with the stored Shortage', async () => {
    stored = {
      ...initialUpkeepState({
        player_id: 'p1',
        at: AT - 100 * HOUR,
        free_period_ms: 0,
      }),
      shortage_since: AT - 7 * HOUR,
      desertion_pending: {
        losses: [],
        coverages: [],
        total: 0,
        first_reported: false,
        last_coverage: 0.5,
      },
    }
    const view = await getUpkeepView({ player_id: 'p1' })
    assert.equal(view.status, 'desertion')
    assert.equal(view.desertion_from, AT - HOUR)
    assert.equal(view.desertion_rate_per_hour, 0.02)
    assert.equal(view.raw_rate_per_hour, 130 * 25)
    assert.deepEqual(view.reductions, {
      rationing_level: 10,
      field_rations_level: 10,
    })
    assert.deepEqual(view.cities.map(city => [
      city.city_id,
      city.name,
      city.refectory_level,
    ]), [
      [
        'c-home',
        'Rouille',
        10,
      ],
      [
        'c-farm',
        'Ferme',
        0,
      ],
      [
        'c-occupied',
        'Prise',
        0,
      ],
    ])
    assert.ok(view.share !== null && view.share > 0)
  })

  it('reads a free Player before the first tick', async () => {
    const view = await getUpkeepView({ player_id: 'p1' })
    assert.equal(view.status, 'free')
    assert.equal(view.shortage_since, null)
    assert.equal(view.desertion_from, null)
    assert.equal(view.desertion_rate_per_hour, null)
  })
})
