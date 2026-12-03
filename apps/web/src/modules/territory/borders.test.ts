import { describe, expect, it } from 'vitest'
import { FactionCode, type WorldTerritoryRow } from '@eoneom/api-client'

import { territoryBorders, territoryIndexByCell, territoryOwnersByCell } from '#territory/borders'

const sides = (rows: Parameters<typeof territoryBorders>[0], x: number, y: number) =>
  territoryBorders(rows).filter(border => border.x === x && border.y === y).map(border => border.side).sort()

describe('territory borders (slice 065)', () => {
  it('expands the run-length rows into owned cells', () => {
    const cells = territoryIndexByCell([ [ 5, 2, 4, 0 ], [ 6, 3, 3, 1 ] ])
    expect([ ...cells ]).toEqual([ [ '2:5', 0 ], [ '3:5', 0 ], [ '4:5', 0 ], [ '3:6', 1 ] ])
    const owners = territoryOwnersByCell({
      owners: [ { player_id: 'p1', name: 'Bob', alliance_tag: null, faction_code: FactionCode.THE_ASH_LITURGY, relation: 'enemy' }, { player_id: 'p2', name: 'Alice', alliance_tag: 'AMI', faction_code: FactionCode.THE_CONFEDERATION, relation: 'ally' } ],
      rows: [ [ 5, 2, 4, 0 ], [ 6, 3, 3, 1 ] ],
    })
    expect(owners.get('3:6')?.name).toBe('Alice')
    expect(owners.get('4:5')?.name).toBe('Bob')
    expect(owners.has('1:5')).toBe(false)
    expect(territoryOwnersByCell(undefined).size).toBe(0)
  })

  it('draws the four sides of a lone cell, none inside a block', () => {
    expect(sides([ [ 5, 5, 5, 0 ] ], 5, 5)).toEqual([ 'east', 'north', 'south', 'west' ])
    const block: WorldTerritoryRow[] = [ [ 4, 4, 6, 0 ], [ 5, 4, 6, 0 ], [ 6, 4, 6, 0 ] ]
    expect(sides(block, 5, 5)).toEqual([])
    // North is y + 1: the top row of the block borders above.
    expect(sides(block, 5, 6)).toEqual([ 'north' ])
    expect(sides(block, 4, 4)).toEqual([ 'south', 'west' ])
    expect(territoryBorders(block)).toHaveLength(12)
  })

  it('draws both sides between two owners, each in its own colour', () => {
    const rows: WorldTerritoryRow[] = [ [ 5, 4, 4, 0 ], [ 5, 5, 5, 1 ] ]
    const between = territoryBorders(rows).filter(border => (border.x === 4 && border.side === 'east') || (border.x === 5 && border.side === 'west'))
    expect(between).toEqual([
      { x: 4, y: 5, side: 'east', owner_index: 0 },
      { x: 5, y: 5, side: 'west', owner_index: 1 },
    ])
  })

  it('draws nothing without territory', () => {
    expect(territoryBorders([])).toEqual([])
  })
})
