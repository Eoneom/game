import { Factory } from '#adapter/factory'
import type { OccupationPort } from '#app/port/occupation'
import {
  OutpostGetQuery,
  getOutpostView,
} from '#app/query/outpost/get'
import type { PlaceOccupationView } from '#core/occupation/view'
import * as time from '#shared/time'

/** Slice 073: the outpost screen read gets the occupation view through `app/`. */
describe('getOutpostView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('adds the occupation view of the outpost as the viewer sees it', async () => {
    const place_occupation: PlaceOccupationView = {
      militia: {
        current: 10,
        full: 10,
        full_at: null,
      },
      occupation: null,
      occupation_immune_until: null,
    }
    const placeView = vi.fn(async () => place_occupation)
    vi.spyOn(time, 'now').mockReturnValue(2_000)
    vi.spyOn(Factory, 'getOccupationPort').mockReturnValue({ placeView } as unknown as OccupationPort)
    const run = vi.spyOn(OutpostGetQuery.prototype, 'run').mockResolvedValue({ warehouses_capacity: { plastic: 1 } } as never)

    const result = await getOutpostView({
      outpost_id: 'o1',
      player_id: 'p1'
    })

    expect(run).toHaveBeenCalledWith({
      outpost_id: 'o1',
      player_id: 'p1'
    })
    expect(placeView).toHaveBeenCalledWith({
      place: {
        kind: 'outpost',
        id: 'o1'
      },
      viewer_id: 'p1',
      at: 2_000,
    })
    expect(result).toEqual({
      warehouses_capacity: { plastic: 1 },
      place_occupation,
    })
  })
})
