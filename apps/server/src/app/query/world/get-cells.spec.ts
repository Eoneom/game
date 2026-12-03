import { WorldGetCellsQuery } from '#app/query/world/get-cells'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { WorldError } from '#core/world/error'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { PlayerEntity } from '#core/player/entity'
import { CityEntity } from '#core/city/entity'
import { OutpostEntity } from '#core/outpost/entity'
import { id } from '#shared/identification'
import { emptyExplorationRepositories } from '#app/test-support/exploration'
import {
  fakeViewer,
  stubViewer,
} from '#app/test-support/fog'

describe('WorldGetCellsQuery', () => {
  const player_id = id()
  const bounds = {
    min_x: 1,
    max_x: 5,
    min_y: 1,
    max_y: 5
  }
  const cell_id_1 = id()
  const cell_id_2 = id()
  let cells: CellEntity[]
  let repository: Pick<Repository, 'cell' | 'player' | 'city' | 'outpost' | 'alliance'>

  beforeEach(() => {
    cells = [
      CellEntity.create({
        id: cell_id_1,
        coordinates: {
          x: 1,
          y: 1
        },
        terrain: Terrain.FOREST,
        resource_coefficient: {
          plastic: 1,
          mushroom: 1,
          plasma: 0
        },
        solar_coefficient: 1
      })
    ]
    repository = {
      ...emptyExplorationRepositories(),
      cell: { getByBounds: vi.fn().mockResolvedValue(cells) } as unknown as Repository['cell'],
      player: {
        get: vi.fn().mockImplementation(async (requested_id: string) => PlayerEntity.create({
          id: requested_id,
          name: 'player',
          faction_code: requested_id === player_id
            ? FactionCode.THE_CONFEDERATION
            : FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          system_controlled: false
        })),
        listByIds: vi.fn().mockImplementation(async (ids: string[]) => ids.map(requested_id => PlayerEntity.create({
          id: requested_id,
          name: 'player',
          faction_code: requested_id === player_id
            ? FactionCode.THE_CONFEDERATION
            : FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          system_controlled: false
        }))),
      } as unknown as Repository['player'],
      city: {
        listInBounds: vi.fn().mockResolvedValue([
          {
            city: CityEntity.create({
              id: id(),
              player_id: id(),
              name: 'Rome',
              cell_id: cell_id_1
            }),
            coordinates: {
              x: 1,
              y: 1
            }
          }
        ])
      } as unknown as Repository['city'],
      outpost: {
        listInBounds: vi.fn().mockResolvedValue([
          {
            outpost: OutpostEntity.create({
              id: id(),
              player_id,
              cell_id: cell_id_2,
              type: OutpostType.TEMPORARY
            }),
            coordinates: {
              x: 2,
              y: 2
            }
          }
        ])
      } as unknown as Repository['outpost'],
      alliance: { listTagsByPlayerIds: vi.fn().mockResolvedValue([]) } as unknown as Repository['alliance'],
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns cells in bounds, known ids, and settlements', async () => {
    const result = await new WorldGetCellsQuery().run({
      ...bounds,
      player_id
    })

    expect(result.cells).toBe(cells)
    expect(result.known_cell_ids).toEqual([ cell_id_1 ])
    expect(result.viewer_faction_code).toBe(FactionCode.THE_CONFEDERATION)
    expect(result.settlements.cities).toHaveLength(1)
    expect(result.settlements.outposts).toHaveLength(1)
    expect(result.settlements.outposts[0].faction_code).toBe(FactionCode.THE_CONFEDERATION)
    expect(repository.cell.getByBounds).toHaveBeenCalledWith(bounds)
    expect(repository.city.listInBounds).toHaveBeenCalledWith(bounds)
    expect(repository.outpost.listInBounds).toHaveBeenCalledWith(bounds)
  })

  describe('under the fog (slice 064)', () => {
    it('hides unknown cells and the settlements standing on them, keeps own ones', async () => {
      stubViewer(fakeViewer({
        player_id,
        known: [],
      }))
      const result = await new WorldGetCellsQuery().run({
        ...bounds,
        player_id,
      })

      expect(result.known_cell_ids).toEqual([])
      expect(result.settlements.cities).toEqual([])
      expect(result.settlements.outposts).toHaveLength(1)
      expect(result.settlements.outposts[0].player_id).toBe(player_id)
    })

    it('shows a settlement live on an En vue cell', async () => {
      stubViewer(fakeViewer({
        player_id,
        known: [
          {
            x: 1,
            y: 1,
          },
        ],
        in_view: [
          {
            x: 1,
            y: 1,
          },
        ],
      }))
      const result = await new WorldGetCellsQuery().run({
        ...bounds,
        player_id,
      })

      expect(result.known_cell_ids).toEqual([ cell_id_1 ])
      expect(result.settlements.cities).toHaveLength(1)
      expect(result.settlements.cities[0].seen_at).toBeNull()
    })

    it('shows the sighting with its date on a known cell out of view', async () => {
      const owner = id()
      stubViewer(fakeViewer({
        player_id,
        known: [
          {
            x: 1,
            y: 1,
          },
        ],
        sightings: [
          {
            player_id,
            coordinates: {
              x: 1,
              y: 1,
            },
            kind: 'city',
            settlement_id: 'old-city',
            owner_player_id: owner,
            city_name: 'Brasier',
            city_size: 2,
            outpost_type: null,
            seen_at: 1_000,
          },
        ],
      }))
      const result = await new WorldGetCellsQuery().run({
        ...bounds,
        player_id,
      })

      expect(result.settlements.cities).toEqual([
        expect.objectContaining({
          id: 'old-city',
          name: 'Brasier',
          player_id: owner,
          seen_at: 1_000,
        }),
      ])
    })
  })

  it('rejects invalid bounds', async () => {
    await expect(new WorldGetCellsQuery().run({
      min_x: 1,
      max_x: 50,
      min_y: 1,
      max_y: 1,
      player_id
    })).rejects.toThrow(WorldError.INVALID_BOUNDS)
  })
})
