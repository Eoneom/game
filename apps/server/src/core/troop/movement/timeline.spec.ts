import { MovementTimeline } from '#core/troop/movement/timeline'

const cells = [
  {
    x: 0,
    y: 0,
  },
  {
    x: 1,
    y: 0,
  },
  {
    x: 2,
    y: 0,
  },
  {
    x: 3,
    y: 0,
  },
  {
    x: 4,
    y: 0,
  },
]

/** Path costs 0, 10, 24, 34, 40: started at 1000, arrives at 1400 (10 ms per cost). */
const timeline = (overrides: Partial<{ leg_started_at: number, leg_start_cost: number, arrive_at: number }> = {}) => new MovementTimeline({
  cells,
  cumulative: [
    0,
    10,
    24,
    34,
    40,
  ],
  leg_started_at: 1_000,
  arrive_at: 1_400,
  ...overrides,
})

describe('MovementTimeline (slice 068 §2)', () => {
  it('spreads the leg duration along the path in proportion to the step costs (065 entry times)', () => {
    const line = timeline()
    expect(line.entryAt(0)).toBe(1_000)
    expect(line.entryAt(1)).toBe(1_100)
    expect(line.entryAt(2)).toBe(1_240)
    expect(line.entryAt(3)).toBe(1_340)
    expect(line.entryAt(4)).toBe(1_400)
  })

  it('answers the last cell entered and the next entry time', () => {
    const line = timeline()
    expect(line.positionAt(1_000)).toEqual({
      index: 0,
      cell: cells[0],
      entered_at: 1_000,
      next_entry_at: 1_100,
    })
    expect(line.positionAt(1_239).index).toBe(1)
    expect(line.positionAt(1_240).index).toBe(2)
    expect(line.positionAt(5_000)).toMatchObject({
      index: 4,
      next_entry_at: null,
    })
  })

  it('lists the remaining cells and finds a cell still ahead', () => {
    const line = timeline()
    expect(line.remaining(1_250).map(entry => entry.index)).toEqual([
      3,
      4,
    ])
    expect(line.indexAhead(cells[3], 1_250)).toBe(3)
    expect(line.indexAhead(cells[1], 1_250)).toBeNull()
  })

  it('waits on the anchor cell while regrouping (a redirection: new path, cost 0)', () => {
    const line = timeline({
      leg_started_at: 2_000,
      arrive_at: 2_400,
    })
    expect(line.costAt(1_500)).toBe(0)
    expect(line.positionAt(1_500)).toMatchObject({
      index: 0,
      next_entry_at: 2_100,
    })
    expect(line.entryAt(2)).toBe(2_240)
  })

  it('restarts after a battle on cell k from C_k and keeps the remaining duration', () => {
    const line = timeline()
    const delayed = line.delayedAt({
      index: 2,
      ended_at: 1_240,
      delay_ms: 300,
    })
    expect(delayed).toEqual({
      leg_started_at: 1_540,
      leg_start_cost: 24,
      arrive_at: 1_700,
    })
    const after = new MovementTimeline({
      cells,
      cumulative: [
        0,
        10,
        24,
        34,
        40,
      ],
      ...delayed,
    })
    expect(after.anchor_index).toBe(2)
    expect(after.positionAt(1_500)).toMatchObject({
      index: 2,
      next_entry_at: 1_640,
    })
    expect(after.entryAt(3)).toBe(1_640)
    expect(after.entryAt(4)).toBe(1_700)
  })

  it('reads the stored leg of a movement, `started_at` when it never moved its anchor', () => {
    const line = MovementTimeline.of({
      cells,
      cumulative: [
        0,
        10,
        24,
        34,
        40,
      ],
      movement: {
        started_at: 1_000,
        arrive_at: 1_400,
        leg_started_at: null,
        leg_start_cost: 0,
      },
    })
    expect(line.leg_started_at).toBe(1_000)
    expect(line.entryAt(2)).toBe(1_240)
  })
})
