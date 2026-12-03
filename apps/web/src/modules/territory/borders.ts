import type { WorldTerritoryDataResponse, WorldTerritoryOwner, WorldTerritoryRow } from '@eoneom/api-client'

const key = (x: number, y: number): string => `${x}:${y}`

/** Owner index per claimed cell, keyed `x:y`, from the run-length rows of `GET /world/territory`. */
export const territoryIndexByCell = (rows: readonly WorldTerritoryRow[]): Map<string, number> => {
  const cells = new Map<string, number>()
  for (const [ y, x_start, x_end, owner_index ] of rows) {
    for (let x = x_start; x <= x_end; x++) cells.set(key(x, y), owner_index)
  }
  return cells
}

/** The owner of each claimed cell the viewer may see, keyed `x:y` (hover card, drawer, cell menu). */
export const territoryOwnersByCell = (data: WorldTerritoryDataResponse | undefined): Map<string, WorldTerritoryOwner> => {
  const owners = new Map<string, WorldTerritoryOwner>()
  if (!data) return owners
  for (const [ cell, index ] of territoryIndexByCell(data.rows)) {
    const owner = data.owners[index]
    if (owner) owners.set(cell, owner)
  }
  return owners
}

/** North is `y + 1` (the map draws `y` upwards). */
export type BorderSide = 'north' | 'south' | 'west' | 'east'

/** One edge of a claimed cell that meets another owner or free land, drawn in that cell's owner colour. */
export interface TerritoryBorder {
  x: number
  y: number
  side: BorderSide
  owner_index: number
}

const NEIGHBOURS: { side: BorderSide, dx: number, dy: number }[] = [
  { side: 'north', dx: 0, dy: 1 },
  { side: 'south', dx: 0, dy: -1 },
  { side: 'west', dx: -1, dy: 0 },
  { side: 'east', dx: 1, dy: 0 },
]

/**
 * Edges between two different owners, or an owner and free land (slice 065 §6): each claimed cell gives the sides
 * whose neighbour is not its owner's. Between two owners both cells give their side, each drawn inside its own cell.
 */
export const territoryBorders = (rows: readonly WorldTerritoryRow[]): TerritoryBorder[] => {
  const cells = territoryIndexByCell(rows)
  const borders: TerritoryBorder[] = []
  for (const [ cell, owner_index ] of cells) {
    const [ x, y ] = cell.split(':').map(Number)
    for (const { side, dx, dy } of NEIGHBOURS) {
      if (cells.get(key(x + dx, y + dy)) !== owner_index) borders.push({ x, y, side, owner_index })
    }
  }
  return borders
}
