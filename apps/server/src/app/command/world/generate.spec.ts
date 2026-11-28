import type { MockInstance } from 'vitest'
import {
  generateWorld,
  resolveWorldSeed,
  worldCells,
} from './generate'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { WorldError } from '#core/world/error'
import { WorldGenerator } from '#core/world/generation/generator'
import { WORLD_SIZE } from '#core/world/constant/size'
import { Terrain } from '#core/world/value/terrain'

const tinyWorld = () => WorldGenerator.generate({
  seed: 7,
  size: 24,
})

describe('generateWorld', () => {
  let isInitialized: MockInstance
  let cellCreateMany: MockInstance
  let stockCreateMany: MockInstance
  let worldCreate: MockInstance

  beforeEach(() => {
    isInitialized = vi.fn()
    cellCreateMany = vi.fn().mockResolvedValue(undefined)
    stockCreateMany = vi.fn().mockResolvedValue(undefined)
    worldCreate = vi.fn().mockResolvedValue(undefined)
    const repository = {
      cell: {
        isInitialized,
        createMany: cellCreateMany,
      },
      resource_stock: { createMany: stockCreateMany },
      world: { create: worldCreate },
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(WorldGenerator, 'generate').mockReturnValue(tinyWorld())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('throws when the world is already initialized', async () => {
    isInitialized.mockResolvedValue(true)

    await expect(generateWorld()).rejects.toThrow(WorldError.ALREADY_EXISTS)
    expect(cellCreateMany).not.toHaveBeenCalled()
    expect(worldCreate).not.toHaveBeenCalled()
  })

  it('stores the world row, every cell and one stock per cell', async () => {
    isInitialized.mockResolvedValue(false)

    await generateWorld({ seed: 7 })

    expect(WorldGenerator.generate).toHaveBeenCalledWith({
      seed: 7,
      size: WORLD_SIZE,
    })
    expect(worldCreate).toHaveBeenCalledWith(expect.objectContaining({
      seed: 7,
      size: 24,
      generator_version: 1,
    }))
    const cells = cellCreateMany.mock.calls[0][0]
    expect(cells).toHaveLength(24 * 24)
    const stocks = stockCreateMany.mock.calls[0][0]
    expect(stocks).toHaveLength(24 * 24)
    expect(stocks[0].cell_id).toBe(cells[0].id)
  })
})

describe('resolveWorldSeed', () => {
  it('uses WORLD_SEED when it is an integer', () => {
    expect(resolveWorldSeed('12345')).toBe(12345)
  })

  it('draws a random seed when unset or invalid', () => {
    expect(resolveWorldSeed(undefined, () => 0.5)).toBe(2 ** 30)
    expect(resolveWorldSeed('abc', () => 0)).toBe(0)
  })
})

describe('worldCells', () => {
  it('maps the arrays to cells, row-major from (1, 1)', () => {
    const world = tinyWorld()
    const cells = worldCells(world)

    expect(cells[0].coordinates).toEqual({
      x: 1,
      y: 1,
    })
    expect(cells[25].coordinates).toEqual({
      x: 2,
      y: 2,
    })
    expect(cells[0].terrain).toBe(Terrain.SEA)
    expect(cells[25].resource_coefficient.water).toBe(world.water[25])
    expect(cells[25].altitude).toBe(world.altitude[25])
  })
})
