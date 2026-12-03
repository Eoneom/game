import { BASE_STEP } from '#core/world/constant/terrain'
import { MovementTimeline } from '#core/troop/movement/timeline'
import {
  findMeetingCell,
  lowerBoundCost,
} from '#core/troop/interception/meeting'

/** A target walking east along y = 0 from x = 0 to x = 10, one cell per 1 000 ms from t = 0. */
const target = new MovementTimeline({
  cells: Array.from({ length: 11 }, (_, x) => ({
    x,
    y: 0,
  })),
  cumulative: Array.from({ length: 11 }, (_, x) => x * BASE_STEP),
  leg_started_at: 0,
  arrive_at: 10_000,
})

/** Plain terrain: octile distance in path cost. */
const plainReach = (origin: { x: number, y: number }) => (max_distance: number) => {
  const distances = new Map<string, number>()
  for (let x = -20; x <= 20; x++) {
    for (let y = -20; y <= 20; y++) {
      const dx = Math.abs(x - origin.x)
      const dy = Math.abs(y - origin.y)
      const cost = (Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)) * BASE_STEP
      if (cost <= max_distance) {
        distances.set(`${x},${y}`, cost)
      }
    }
  }
  return distances
}

const search = (overrides: Partial<Parameters<typeof findMeetingCell>[0]> = {}) => {
  const origin = overrides.origin ?? {
    x: 6,
    y: 3,
  }
  return findMeetingCell({
    target,
    now: 0,
    origin,
    ms_per_cost: () => 500 / BASE_STEP,
    reach: plainReach(origin),
    isFree: () => true,
    max_distance: 60 * BASE_STEP,
    max_candidates: 400,
    max_wait_ms: 24 * 3_600_000,
    ...overrides,
  })
}

describe('findMeetingCell (slice 068 §6.2)', () => {
  it('picks the earliest cell reached strictly before the target', async () => {
    const meeting = await search()
    // (4, 0) is entered at 4 000; the interceptor needs 3 diagonal-ish steps ≈ 1 914 ms.
    expect(meeting).toMatchObject({
      cell: {
        x: 3,
        y: 0,
      },
      meet_at: 3_000,
    })
    expect(meeting!.arrive_at).toBeLessThan(meeting!.meet_at)
  })

  it('excludes the origin and the destination of the target, and cells that are not free', async () => {
    const at_destination = await search({
      origin: {
        x: 10,
        y: 1,
      },
      now: 8_500,
    })
    expect(at_destination).toBeNull()
    const skipping = await search({ isFree: cell => cell.x !== 3 })
    expect(skipping?.cell).toEqual({
      x: 4,
      y: 0,
    })
  })

  it('answers too slow when nothing is reached in time, and bounds the search', async () => {
    expect(await search({ ms_per_cost: () => 10_000 / BASE_STEP })).toBeNull()
    expect(await search({ max_distance: BASE_STEP })).toBeNull()
  })

  it('applies a storm multiplier per candidate destination', async () => {
    const meeting = await search({ ms_per_cost: cell => (cell.x < 5 ? 5_000 : 500) / BASE_STEP })
    expect(meeting?.cell.x).toBeGreaterThanOrEqual(5)
  })

  it('runs one bounded Dijkstra per search', async () => {
    const reach = vi.fn(plainReach({
      x: 6,
      y: 3,
    }))
    await search({ reach })
    expect(reach).toHaveBeenCalledTimes(1)
  })

  it('never lets the octile pre-filter drop a reachable cell', () => {
    // A road step costs at least MIN_STEP_COST of a plain one: the bound stays below any real path cost.
    expect(lowerBoundCost({
      x: 0,
      y: 0,
    }, {
      x: 3,
      y: 4,
    })).toBeLessThanOrEqual(plainReach({
      x: 0,
      y: 0,
    })(Infinity).get('3,4') as number)
  })
})
