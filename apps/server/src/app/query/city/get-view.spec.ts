import { Factory } from '#app/factory'
import type { OccupationPort } from '#app/port/occupation'
import {
  CityGetQuery,
  getCityView,
} from '#app/query/city/get'
import type { PlaceOccupationView } from '#core/occupation/view'
import * as time from '#shared/time'

// Slice 077: the upkeep reads are stubbed here (their own specs cover them).
vi.mock('#app/service/upkeep', async importOriginal => ({
  ...await importOriginal<typeof import('#app/service/upkeep')>(),
  cityUpkeepShare: vi.fn(async () => ({
    mushroom_per_second: 0.5,
    charged: true,
  })),
  movementUpkeep: vi.fn(async () => ({
    upkeep_per_hour: 25,
    upkeep_per_hour_en_ville: 20,
  })),
}))

/** Slice 073: the city screen read gets the occupation view and the relic names through `app/`. */
describe('getCityView', () => {
  const place_occupation: PlaceOccupationView = {
    militia: {
      current: 12,
      full: 20,
      full_at: 5_000,
    },
    occupation: null,
    occupation_immune_until: 9_000,
  }
  const placeView = vi.fn()

  beforeEach(() => {
    placeView.mockReset().mockResolvedValue(place_occupation)
    vi.spyOn(time, 'now').mockReturnValue(1_000)
    vi.spyOn(Factory, 'getOccupationPort').mockReturnValue({ placeView } as unknown as OccupationPort)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('adds the occupation view of the city as the viewer sees it', async () => {
    const run = vi.spyOn(CityGetQuery.prototype, 'run').mockResolvedValue({ energy: 15 } as never)

    const result = await getCityView({
      city_id: 'c1',
      player_id: 'p1'
    })

    expect(run).toHaveBeenCalledWith({
      player_id: 'p1',
      city_id: 'c1'
    })
    expect(placeView).toHaveBeenCalledWith({
      place: {
        kind: 'city',
        id: 'c1'
      },
      viewer_id: 'p1',
      at: 1_000,
    })
    expect(result).toEqual({
      energy: 15,
      relic_production_lines: undefined,
      place_occupation,
      upkeep: {
        mushroom_per_second: 0.5,
        charged: true,
      },
    })
  })

  it('names the relic of each revealed « Relique » line, null while unrevealed', async () => {
    const relic = Factory.getRelicContent().by_code.get('mother_compass')
    vi.spyOn(CityGetQuery.prototype, 'run').mockResolvedValue({
      relic_production_lines: [
        {
          relic_code: 'mother_compass',
          power_id: 'power-1',
          resource: 'plastic',
          multiplier: 1.25,
          revealed: true,
        },
        {
          relic_code: 'mother_compass',
          power_id: 'power-2',
          resource: 'mushroom',
          multiplier: 1.1,
          revealed: false,
        },
      ],
    } as never)

    const result = await getCityView({
      city_id: 'c1',
      player_id: 'p1'
    })

    expect(relic?.name).toBeTruthy()
    expect(result.relic_production_lines?.map(line => line.name)).toEqual([
      relic?.name,
      null,
    ])
  })
})
