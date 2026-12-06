import { AppService } from '#app/service'
import { NeutralRelicPort } from '#app/test-support/neutral/relic'
import { Factory } from '#app/factory'
import { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import { CityService } from '#core/city/service'
import { FactionCode } from '#core/faction/constant/code'
import { TroopError } from '#core/troop/error'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { Coordinates } from '#core/world/value/coordinates'
import { WorldService } from '#core/world/service'
import type { ActiveRelicEffect } from '#core/relic/type'
import { id } from '#shared/identification'

describe('AppService', () => {
  const setRepositoryMock = (repository: Repository) => {
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository)
  }

  /** `repository.player.get` stub: the faction drives the carrier modifier (slice 039). */
  const playerRepository = (faction_code: FactionCode = FactionCode.THE_CONFEDERATION) => ({ get: vi.fn().mockResolvedValue({ faction_code }) })

  beforeEach(() => {
    setRepositoryMock({} as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getLogisticsModifier', () => {
    it('stacks the faction carriers and a relic carrier multiplier (slices 039, 050)', async () => {
      const player_id = id()
      setRepositoryMock({ player: playerRepository() } as unknown as Repository)
      class CarrierRelicPort extends NeutralRelicPort {
        override async activeEffects(): Promise<ActiveRelicEffect[]> {
          return [
            {
              relic_code: 'strain_heart',
              power_id: 'heart.pulse',
              power_kind: 'passive',
              copy_id: 'copy',
              city_id: id(),
              revealed: true,
              source: 'passive',
              effect: {
                kind: 'carrier_capacity_multiplier',
                value: 1.1,
              },
            } as ActiveRelicEffect,
          ]
        }
      }
      Factory.setRelicPort(new CarrierRelicPort())
      // Confédération carriers (×1.1, slice 039) and the relic (×1.1) stack multiplicatively.
      expect((await AppService.getLogisticsModifier({ player_id })).transport_capacity).toBeCloseTo(1.21)
    })
  })

  describe('getCityMaximumBuildingLevels', () => {
    const city_id = id()
    const city = CityEntity.create({
      id: city_id,
      name: 'c',
      player_id: id(),
      cell_id: id()
    })
  
    const withExtension = (rows: { level: number }[]) => {
      const list = vi.fn().mockResolvedValue(rows)
      setRepositoryMock({
        city: { get: vi.fn().mockResolvedValue(city) },
        building: { list },
      } as unknown as Repository)
      return list
    }

    it('reads the Agrandissement level of the city (slice 074)', async () => {
      const list = withExtension([ { level: 2 } ])
      expect(await AppService.getCityMaximumBuildingLevels({ city_id })).toBe(250)
      expect(list).toHaveBeenCalledWith({
        city_id,
        codes: [ BuildingCode.CITY_EXTENSION ],
      })
    })

    it('counts a missing Agrandissement row as level 0', async () => {
      withExtension([])
      expect(await AppService.getCityMaximumBuildingLevels({ city_id })).toBe(CityService.getMaximumBuildingLevels(0))
    })
  })
  
  describe('getMovementCapacity', () => {
    const player_id = id()

    it('allows 5 movements with no command center', async () => {
      setRepositoryMock({
        movement: { countByPlayer: vi.fn().mockResolvedValue(2) },
        building: { getTotalLevelForPlayer: vi.fn().mockResolvedValue(0) },
      } as unknown as Repository)

      expect(await AppService.getMovementCapacity({ player_id })).toEqual({
        used: 2,
        limit: 5,
        posts: 0,
      })
    })

    it('counts each reconnaissance as one movement (slice 064)', async () => {
      setRepositoryMock({
        movement: { countByPlayer: vi.fn().mockResolvedValue(2) },
        building: { getTotalLevelForPlayer: vi.fn().mockResolvedValue(0) },
      } as unknown as Repository)
      vi.spyOn(Factory.getFogPort(), 'countPosts').mockResolvedValue(2)

      expect(await AppService.getMovementCapacity({ player_id })).toEqual({
        used: 4,
        limit: 5,
        posts: 2,
      })
    })

    it('adds the command center levels summed over the player cities', async () => {
      const get_total_level = vi.fn().mockResolvedValue(2 + 1)
      setRepositoryMock({
        movement: { countByPlayer: vi.fn().mockResolvedValue(0) },
        building: { getTotalLevelForPlayer: get_total_level },
      } as unknown as Repository)

      expect(await AppService.getMovementCapacity({ player_id })).toEqual({
        used: 0,
        limit: 8,
        posts: 0,
      })
      expect(get_total_level).toHaveBeenCalledWith({
        player_id,
        code: BuildingCode.COMMAND_CENTER
      })
    })

    it('ignores the movement a command replaces when asserting capacity', async () => {
      setRepositoryMock({
        movement: { countByPlayer: vi.fn().mockResolvedValue(5) },
        building: { getTotalLevelForPlayer: vi.fn().mockResolvedValue(0) },
      } as unknown as Repository)

      await expect(AppService.assertMovementCapacity({ player_id })).rejects.toThrow(TroopError.MOVEMENT_LIMIT_REACHED)
      await expect(AppService.assertMovementCapacity({
        player_id,
        replaced_movement_count: 1
      })).resolves.toBeUndefined()
    })
  })

  describe('selectCityFirstCell', () => {
    const coords_taken: Coordinates = {
      x: 10,
      y: 20 }
    const coords_free: Coordinates = {
      x: 11,
      y: 20 }
    const occupied_cell = CellEntity.create({
      id: id(),
      coordinates: coords_taken,
      terrain: Terrain.RUINS,
      resource_coefficient: {
        plastic: 1,
        mushroom: 0.5,
        plasma: 0
      },
      solar_coefficient: 1
    })
    const free_cell = CellEntity.create({
      id: id(),
      coordinates: coords_free,
      terrain: Terrain.PLAIN,
      resource_coefficient: {
        plastic: 1,
        mushroom: 1,
        plasma: 0
      },
      solar_coefficient: 1
    })
  
    beforeEach(() => {
      vi.spyOn(WorldService, 'getRandomCoordinates')
        .mockReturnValueOnce(coords_taken)
        .mockReturnValueOnce(coords_free)
      const getCell = vi.fn()
        .mockResolvedValueOnce(occupied_cell)
        .mockResolvedValueOnce(free_cell)
      const searchByCell = vi.fn()
        .mockResolvedValueOnce(CityEntity.create({
          id: id(),
          name: 'existing',
          player_id: id(),
          cell_id: occupied_cell.id
        }))
        .mockResolvedValueOnce(null)
      const repository = {
        cell: { getCell },
        city: { searchByCell }
      } as unknown as Repository
      setRepositoryMock(repository)
    })
  
    it('skips assigned cells until an unassigned cell is found', async () => {
      const cell = await AppService.selectCityFirstCell()
      expect(cell).toBe(free_cell)
    })

    it('spawns only on a livable cell: skips sea, lake, peaks, mountains and drowned cities (slice 055)', async () => {
      const forbidden = [
        Terrain.SEA,
        Terrain.LAKE,
        Terrain.PEAK,
        Terrain.MOUNTAIN,
        Terrain.DROWNED_CITY,
      ].map(terrain => CellEntity.create({
        id: id(),
        coordinates: coords_taken,
        terrain,
        resource_coefficient: {
          plastic: 1,
          mushroom: 1,
          plasma: 0
        },
        solar_coefficient: 1
      }))
      vi.restoreAllMocks()
      const random = vi.spyOn(WorldService, 'getRandomCoordinates')
      forbidden.forEach(() => random.mockReturnValueOnce(coords_taken))
      random.mockReturnValueOnce(coords_free)
      const getCell = vi.fn()
      forbidden.forEach(cell => getCell.mockResolvedValueOnce(cell))
      getCell.mockResolvedValueOnce(free_cell)
      const searchByCell = vi.fn().mockResolvedValue(null)
      setRepositoryMock({
        cell: { getCell },
        city: { searchByCell }
      } as unknown as Repository)

      const cell = await AppService.selectCityFirstCell()

      expect(cell).toBe(free_cell)
      expect(searchByCell).toHaveBeenCalledTimes(1)
    })
  })
  
})
