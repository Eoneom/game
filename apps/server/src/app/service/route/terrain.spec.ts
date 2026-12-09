import { TerrainRoutePort } from '#app/service/route/terrain'
import { WorldCellCache } from '#app/query/world/world-cells'
import {
  MEETING_REACH_CACHE_SIZE,
  MEETING_REACH_CACHE_TTL_MS,
} from '#core/troop/interception/constant'
import { BASE_STEP } from '#core/world/constant/terrain'
import { MapKnowledge } from '#core/world/fog/knowledge'
import type { PathFinder } from '#core/world/path/finder'

/** A path finder that records its calls; each `reach` answers a new map. */
const fakePathFinder = () => ({
  find: vi.fn(() => ({ cells: [], cost: 0 })),
  cumulativeCosts: vi.fn((cells: unknown[]) => cells.map((_, index) => index * BASE_STEP)),
  reach: vi.fn(() => new Map<string, number>()),
  isPassable: vi.fn(() => true),
})

const bindPathFinder = (path_finder: ReturnType<typeof fakePathFinder>) => {
  vi.spyOn(WorldCellCache, 'get').mockResolvedValue({ path_finder: path_finder as unknown as PathFinder } as Awaited<ReturnType<typeof WorldCellCache.get>>)
}

/** Slice 055 §4 and slice 068 §6.2: the terrain route port over the world kept in memory (moved by slice 073). */
describe('TerrainRoutePort', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('plans, sums costs and checks passability with the world path finder', async () => {
    const path_finder = fakePathFinder()
    bindPathFinder(path_finder)
    const port = new TerrainRoutePort()
    const origin = {
      x: 1,
      y: 1
    }
    const destination = {
      x: 4,
      y: 2
    }

    expect(await port.plan({
      origin,
      destination
    })).toEqual({
      cells: [],
      cost: 0
    })
    expect(path_finder.find).toHaveBeenCalledWith({
      origin,
      destination,
      known: null,
    })
    expect(await port.cumulativeCosts([ origin, destination ])).toEqual([ 0, BASE_STEP ])
    expect(await port.isPassable(destination)).toBe(true)
    expect(path_finder.isPassable).toHaveBeenCalledWith(destination)
  })

  it('keeps a reach per origin and bound bucket of 5 plain steps', async () => {
    const path_finder = fakePathFinder()
    bindPathFinder(path_finder)
    const port = new TerrainRoutePort()
    const origin = {
      x: 3,
      y: 3
    }

    const first = await port.reach({
      origin,
      max_distance: BASE_STEP
    })
    const same_bucket = await port.reach({
      origin,
      max_distance: 4 * BASE_STEP
    })
    expect(same_bucket).toBe(first)
    expect(path_finder.reach).toHaveBeenCalledTimes(1)
    expect(path_finder.reach).toHaveBeenCalledWith({
      origin,
      max_distance: 5 * BASE_STEP,
      known: null,
    })

    await port.reach({
      origin,
      max_distance: 6 * BASE_STEP
    })
    await port.reach({
      origin: {
        x: 4,
        y: 3
      },
      max_distance: BASE_STEP
    })
    expect(path_finder.reach).toHaveBeenCalledTimes(3)
  })

  it('computes the reach again once the entry is older than the cache lifetime', async () => {
    const path_finder = fakePathFinder()
    bindPathFinder(path_finder)
    const port = new TerrainRoutePort()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const args = {
      origin: {
        x: 5,
        y: 5
      },
      max_distance: BASE_STEP
    }

    const first = await port.reach(args)
    clock.mockReturnValue(1_000_000 + MEETING_REACH_CACHE_TTL_MS)
    expect(await port.reach(args)).toBe(first)
    clock.mockReturnValue(1_000_000 + MEETING_REACH_CACHE_TTL_MS + 1)
    expect(await port.reach(args)).not.toBe(first)
    expect(path_finder.reach).toHaveBeenCalledTimes(2)
  })

  it('drops the least recently used origin beyond the cache size', async () => {
    const path_finder = fakePathFinder()
    bindPathFinder(path_finder)
    const port = new TerrainRoutePort()
    const at = (x: number) => ({
      origin: {
        x,
        y: 1
      },
      max_distance: BASE_STEP
    })

    for (let x = 1; x <= MEETING_REACH_CACHE_SIZE; x += 1) {
      await port.reach(at(x))
    }
    // Origin 1 is read again, so origin 2 becomes the oldest and goes when one more origin comes in.
    await port.reach(at(1))
    await port.reach(at(MEETING_REACH_CACHE_SIZE + 1))
    expect(path_finder.reach).toHaveBeenCalledTimes(MEETING_REACH_CACHE_SIZE + 1)

    await port.reach(at(1))
    expect(path_finder.reach).toHaveBeenCalledTimes(MEETING_REACH_CACHE_SIZE + 1)
    await port.reach(at(2))
    expect(path_finder.reach).toHaveBeenCalledTimes(MEETING_REACH_CACHE_SIZE + 2)
  })

  it('plans with the traveller\'s known cells (slice 064)', async () => {
    const path_finder = fakePathFinder()
    bindPathFinder(path_finder)
    const known = MapKnowledge.fromIndices([ 0 ])
    const origin = {
      x: 1,
      y: 1
    }
    const destination = {
      x: 2,
      y: 1
    }

    await new TerrainRoutePort().plan({
      origin,
      destination,
      known,
    })
    expect(path_finder.find).toHaveBeenCalledWith({
      origin,
      destination,
      known,
    })
  })

  it('keeps a reach per known map: the same cells share it, other cells do not (slice 064)', async () => {
    const path_finder = fakePathFinder()
    bindPathFinder(path_finder)
    const port = new TerrainRoutePort()
    const args = {
      origin: {
        x: 8,
        y: 8
      },
      max_distance: BASE_STEP
    }

    const everything = await port.reach(args)
    const first = await port.reach({
      ...args,
      known: MapKnowledge.fromIndices([ 1, 2 ]),
    })
    const same_cells = await port.reach({
      ...args,
      known: MapKnowledge.fromIndices([ 2, 1 ]),
    })
    const other_cells = await port.reach({
      ...args,
      known: MapKnowledge.fromIndices([ 3 ]),
    })

    expect(first).not.toBe(everything)
    expect(same_cells).toBe(first)
    expect(other_cells).not.toBe(first)
    expect(path_finder.reach).toHaveBeenCalledTimes(3)
    expect(path_finder.reach).toHaveBeenLastCalledWith({
      origin: args.origin,
      max_distance: 5 * BASE_STEP,
      known: MapKnowledge.fromIndices([ 3 ]),
    })
  })

  it('keeps one cache per path finder', async () => {
    const first_finder = fakePathFinder()
    const second_finder = fakePathFinder()
    const port = new TerrainRoutePort()
    const args = {
      origin: {
        x: 7,
        y: 7
      },
      max_distance: BASE_STEP
    }

    bindPathFinder(first_finder)
    await port.reach(args)
    bindPathFinder(second_finder)
    await port.reach(args)
    expect(first_finder.reach).toHaveBeenCalledTimes(1)
    expect(second_finder.reach).toHaveBeenCalledTimes(1)
  })
})
