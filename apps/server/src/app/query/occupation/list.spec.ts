import { Factory } from '#adapter/factory'
import type { OccupationPort } from '#app/port/occupation'
import { listOccupationViews } from '#app/query/occupation/list'
import type { OccupationView } from '#core/occupation/view'

/** Slice 073: `GET /occupation` reads the occupation port through `app/`. */
describe('listOccupationViews', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the views the occupation port gives for the viewer at that instant', async () => {
    const views = [ { id: 'occupation-1' } ] as OccupationView[]
    const viewsFor = vi.fn(async () => views)
    vi.spyOn(Factory, 'getOccupationPort').mockReturnValue({ viewsFor } as unknown as OccupationPort)

    expect(await listOccupationViews({
      player_id: 'p1',
      at: 1_000
    })).toBe(views)
    expect(viewsFor).toHaveBeenCalledWith({
      player_id: 'p1',
      at: 1_000
    })
  })

  it('answers an empty list with the neutral port', async () => {
    expect(await listOccupationViews({
      player_id: 'p1',
      at: 1_000
    })).toEqual([])
  })
})
