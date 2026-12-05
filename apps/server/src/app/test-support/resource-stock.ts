import { CellEntity } from '#core/world/cell/entity'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { Terrain } from '#core/world/value/terrain'

export function testCityCell({
  cell_id = 'test-cell-id'
}: {
  cell_id?: string
} = {}): CellEntity {
  return CellEntity.create({
    id: cell_id,
    coordinates: {
      x: 1,
      y: 1 },
    terrain: Terrain.PLAIN,
    resource_coefficient: {
      plastic: 1,
      mushroom: 1,
      plasma: 1,
      water: 1
    },
    solar_coefficient: 1
  })
}

export function testResourceStock({
  cell_id,
  plastic,
  mushroom,
  plasma = 0,
  water = 0,
  last_plastic_gather = 0,
  last_mushroom_gather = 0,
  last_plasma_gather = 0,
  last_water_gather = 0,
  id = 'test-stock-id'
}: {
  cell_id: string
  plastic: number
  mushroom: number
  plasma?: number
  water?: number
  last_plastic_gather?: number
  last_mushroom_gather?: number
  last_plasma_gather?: number
  last_water_gather?: number
  id?: string
}): ResourceStockEntity {
  return ResourceStockEntity.create({
    id,
    cell_id,
    plastic,
    mushroom,
    plasma,
    water,
    last_plastic_gather,
    last_mushroom_gather,
    last_plasma_gather,
    last_water_gather
  })
}
