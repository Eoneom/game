import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  MAX_TERRITORY_RADIUS,
  TerritoryService,
  territoryRadius,
} from '#core/territory/service'
import type { TerritoryClaimant } from '#core/territory/type'
import { WORLD_SIZE } from '#core/world/constant/size'

const claimant = (overrides: Partial<TerritoryClaimant> & Pick<TerritoryClaimant, 'id' | 'seat'>): TerritoryClaimant => ({
  kind: 'city',
  player_id: `player-${overrides.id}`,
  claimed_since: 1000,
  ...overrides,
})

const keys = (cells: { x: number, y: number }[]): string[] => cells.map(cell => `${cell.x}:${cell.y}`).sort()

describe('TerritoryService', () => {
  describe('shapes', () => {
    it('gives a city a Manhattan disc of 3 (25 cells) and a permanent outpost a disc of 1 (5 cells), seat first', () => {
      const city = TerritoryService.claimCells({
        x: 50,
        y: 50,
      }, 'city')
      expect(city).toHaveLength(25)
      expect(city[0]).toEqual({
        x: 50,
        y: 50,
      })
      expect(city.every(cell => Math.abs(cell.x - 50) + Math.abs(cell.y - 50) <= 3)).toBe(true)

      const outpost = TerritoryService.claimCells({
        x: 50,
        y: 50,
      }, 'outpost')
      expect(keys(outpost)).toEqual(keys([
        {
          x: 50,
          y: 50,
        },
        {
          x: 49,
          y: 50,
        },
        {
          x: 51,
          y: 50,
        },
        {
          x: 50,
          y: 49,
        },
        {
          x: 50,
          y: 51,
        },
      ]))
      expect(territoryRadius('city')).toBe(3)
      expect(territoryRadius('outpost')).toBe(1)
      expect(MAX_TERRITORY_RADIUS).toBe(3)
    })

    it('clips the disc at the world edges', () => {
      // Corner: (1,1) keeps the quarter disc of radius 3 = 10 cells.
      const corner = TerritoryService.claimCells({
        x: 1,
        y: 1,
      }, 'city')
      expect(corner).toHaveLength(10)
      expect(corner.every(cell => cell.x >= 1 && cell.y >= 1)).toBe(true)

      const far = TerritoryService.claimCells({
        x: WORLD_SIZE,
        y: 200,
      }, 'outpost')
      expect(far).toHaveLength(4)
      expect(far.every(cell => cell.x <= WORLD_SIZE)).toBe(true)
    })
  })

  describe('claimantOf', () => {
    it('leaves an uncovered cell free', () => {
      expect(TerritoryService.claimantOf({
        x: 10,
        y: 10,
      }, [
        claimant({
          id: 'a',
          seat: {
            x: 20,
            y: 20,
          },
        }),
      ])).toBeNull()
    })

    it('always gives a seat to the settlement standing on it, even against an older claim', () => {
      const old_city = claimant({
        id: 'old',
        seat: {
          x: 10,
          y: 10,
        },
        claimed_since: 1,
      })
      const outpost = claimant({
        id: 'outpost',
        kind: 'outpost',
        seat: {
          x: 11,
          y: 10,
        },
        claimed_since: 9999,
      })
      expect(TerritoryService.claimantOf({
        x: 11,
        y: 10,
      }, [
        old_city,
        outpost,
      ])).toBe(outpost)
    })

    it('gives an overlap to the earliest claim, then the nearest seat, then a city, then the smallest id', () => {
      const cell = {
        x: 12,
        y: 10,
      }
      const early_far = claimant({
        id: 'z',
        seat: {
          x: 9,
          y: 10,
        },
        claimed_since: 1,
      })
      const late_near = claimant({
        id: 'a',
        seat: {
          x: 13,
          y: 10,
        },
        claimed_since: 2,
      })
      expect(TerritoryService.claimantOf(cell, [
        late_near,
        early_far,
      ])).toBe(early_far)

      const near = claimant({
        id: 'z',
        seat: {
          x: 13,
          y: 10,
        },
      })
      const far = claimant({
        id: 'a',
        seat: {
          x: 10,
          y: 10,
        },
      })
      expect(TerritoryService.claimantOf(cell, [
        far,
        near,
      ])).toBe(near)

      const city = claimant({
        id: 'z',
        seat: {
          x: 12,
          y: 9,
        },
      })
      const outpost = claimant({
        id: 'a',
        kind: 'outpost',
        seat: {
          x: 12,
          y: 11,
        },
      })
      expect(TerritoryService.claimantOf(cell, [
        outpost,
        city,
      ])).toBe(city)

      const left = claimant({
        id: 'b',
        seat: {
          x: 11,
          y: 10,
        },
      })
      const right = claimant({
        id: 'a',
        seat: {
          x: 13,
          y: 10,
        },
      })
      expect(TerritoryService.claimantOf(cell, [
        left,
        right,
      ])).toBe(right)
    })
  })

  describe('claimsOf and rebuild', () => {
    it('gives each cell once, with the claimant and its claim time', () => {
      const city = claimant({
        id: 'c',
        seat: {
          x: 30,
          y: 30,
        },
        claimed_since: 500,
      })
      const rows = TerritoryService.claimsOf([
        {
          x: 30,
          y: 30,
        },
        {
          x: 30,
          y: 30,
        },
        {
          x: 31,
          y: 30,
        },
        {
          x: 40,
          y: 40,
        },
      ], [ city ])
      expect(rows).toEqual([
        {
          x: 30,
          y: 30,
          player_id: 'player-c',
          location_kind: 'city',
          location_id: 'c',
          claimed_at: 500,
        },
        {
          x: 31,
          y: 30,
          player_id: 'player-c',
          location_kind: 'city',
          location_id: 'c',
          claimed_at: 500,
        },
      ])
    })

    it('matches the cell-by-cell rule for every claimed cell (rebuild equals incremental recomputes)', () => {
      const claimants = [
        claimant({
          id: 'c1',
          seat: {
            x: 20,
            y: 20,
          },
          claimed_since: 3,
        }),
        claimant({
          id: 'c2',
          seat: {
            x: 24,
            y: 21,
          },
          claimed_since: 1,
        }),
        claimant({
          id: 'o1',
          kind: 'outpost',
          seat: {
            x: 22,
            y: 22,
          },
          claimed_since: 2,
        }),
        claimant({
          id: 'o2',
          kind: 'outpost',
          seat: {
            x: 18,
            y: 20,
          },
          claimed_since: 4,
        }),
      ]
      const rebuilt = TerritoryService.rebuild(claimants)
      const covered = claimants.flatMap(entry => TerritoryService.claimCells(entry.seat, entry.kind))
      const incremental = TerritoryService.claimsOf(covered, claimants)
      const sort = (rows: typeof rebuilt) => [ ...rows ].sort((left, right) => left.y - right.y || left.x - right.x)
      expect(sort(rebuilt)).toEqual(sort(incremental))
      // Seats always kept by their settlement.
      for (const entry of claimants) {
        expect(rebuilt.find(row => row.x === entry.seat.x && row.y === entry.seat.y)?.location_id).toBe(entry.id)
      }
    })
  })

  describe('firstCrossings', () => {
    const owner_at = (owned: Record<string, string>) => (cell: { x: number, y: number }) => owned[`${cell.x}:${cell.y}`] ?? null

    it('ignores the origin, counts each owner once at its first cell, and a corner graze is not a crossing', () => {
      const path = [
        {
          x: 1,
          y: 1,
        },
        {
          x: 2,
          y: 2,
        },
        {
          x: 3,
          y: 3,
        },
        {
          x: 4,
          y: 3,
        },
        {
          x: 5,
          y: 3,
        },
      ]
      const crossings = TerritoryService.firstCrossings(path, owner_at({
        '1:1': 'origin-owner',
        // (2,1) and (1,2) graze the diagonal step from (1,1) to (2,2): not on the path.
        '2:1': 'grazed',
        '3:3': 'b',
        '4:3': 'b',
        '5:3': 'c',
      }))
      expect([ ...crossings.entries() ]).toEqual([
        [
          'b',
          2,
        ],
        [
          'c',
          4,
        ],
      ])
    })

    it('starts from a later index when asked (current position)', () => {
      const path = [
        {
          x: 1,
          y: 1,
        },
        {
          x: 2,
          y: 1,
        },
        {
          x: 3,
          y: 1,
        },
      ]
      const crossings = TerritoryService.firstCrossings(path, () => 'b', 2)
      expect(crossings.get('b')).toBe(2)
    })
  })

  describe('timeAt and indexAt', () => {
    const cumulative = [
      0,
      10,
      24,
      34,
      40,
    ]

    it('spreads the duration along the summed step costs', () => {
      expect(TerritoryService.timeAt({
        started_at: 1000,
        arrive_at: 1400,
        cumulative,
        index: 0,
      })).toBe(1000)
      expect(TerritoryService.timeAt({
        started_at: 1000,
        arrive_at: 1400,
        cumulative,
        index: 2,
      })).toBe(1240)
      expect(TerritoryService.timeAt({
        started_at: 1000,
        arrive_at: 1400,
        cumulative,
        index: 4,
      })).toBe(1400)
    })

    it('falls back to the arrival when the path has no cost', () => {
      expect(TerritoryService.timeAt({
        started_at: 1000,
        arrive_at: 1400,
        cumulative: [],
        index: 2,
      })).toBe(1400)
    })

    it('gives the last cell reached at a time', () => {
      const at = (time: number) => TerritoryService.indexAt({
        started_at: 1000,
        arrive_at: 1400,
        cumulative,
        at: time,
      })
      expect(at(999)).toBe(0)
      expect(at(1100)).toBe(1)
      expect(at(1239)).toBe(1)
      expect(at(1240)).toBe(2)
      expect(at(5000)).toBe(4)
    })
  })
})
