import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { WreckageSource } from '#core/wreckage/type'
import { WorldWreckageQuery } from '#query/world/wreckage'
import {
  fakeViewer,
  stubViewer,
} from '#app/test-support/fog'

/** `GET /world/wreckage` (slice 048). */
describe('WorldWreckageQuery', () => {
  let listByPlayer: ReturnType<typeof vi.fn>
  let listVisible: ReturnType<typeof vi.fn>

  beforeEach(() => {
    listByPlayer = vi.fn().mockResolvedValue([
      {
        player_id: 'viewer',
        cell_id: 'c1',
        plastic: 27_500,
        mushroom: 18_750,
        plasma: 0,
        seen_at: 1_000,
        source: WreckageSource.SPY,
        coordinates: {
          x: 3,
          y: 4
        },
      },
      {
        player_id: 'viewer',
        cell_id: 'c2',
        plastic: 10,
        mushroom: 0,
        plasma: 0,
        seen_at: 2_000,
        source: WreckageSource.BATTLE,
        coordinates: {
          x: 7,
          y: 7
        },
      },
    ])
    listVisible = vi.fn().mockResolvedValue([
      {
        cell_id: 'c2',
        plastic: 5_000,
        mushroom: 0,
        plasma: 200,
        visible: true,
        world_event_id: 'event-1',
        coordinates: {
          x: 7,
          y: 7
        },
      } 
    ])
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      wreckage_knowledge: { listByPlayer },
      cell_wreckage: { listVisible },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getLogger').mockReturnValue({ info: vi.fn() } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns only the viewer\'s records with coordinates, a visible entry replacing the record of its cell', async () => {
    const { cells } = await new WorldWreckageQuery().run({ player_id: 'viewer' })

    expect(listByPlayer).toHaveBeenCalledWith({ player_id: 'viewer' })
    expect(listVisible).toHaveBeenCalledWith({})
    expect(cells).toEqual([
      {
        x: 7,
        y: 7,
        wreckage: {
          plastic: 5_000,
          mushroom: 0,
          plasma: 200
        },
        seen_at: null,
        source: null,
        visible: true,
        world_event_id: 'event-1',
      },
      {
        x: 3,
        y: 4,
        wreckage: {
          plastic: 27_500,
          mushroom: 18_750,
          plasma: 0
        },
        seen_at: 1_000,
        source: 'spy',
        visible: false,
        world_event_id: null,
      },
    ])
  })

  it('keeps event wreckage on known cells only (slice 064)', async () => {
    stubViewer(fakeViewer({
      player_id: 'viewer',
      known: [],
    }))
    const { cells } = await new WorldWreckageQuery().run({ player_id: 'viewer' })

    expect(cells.filter(cell => cell.visible)).toEqual([])
    expect(cells.map(cell => [
      cell.x,
      cell.y,
    ])).toEqual([
      [
        3,
        4,
      ],
      [
        7,
        7,
      ],
    ])
  })
})
