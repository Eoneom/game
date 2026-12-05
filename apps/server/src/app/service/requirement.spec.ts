import { Factory } from '#adapter/factory'
import type { Repository } from '#app/port/repository/generic'
import { RequirementLevelsService } from '#app/service/requirement'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingEntity } from '#core/building/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import { TroopCode } from '#core/troop/constant/code'
import { id } from '#shared/identification'

/** Requirement levels, moved out of `AppService` next to the requirement code (slice 072 §4.4). */
describe('RequirementLevelsService', () => {
  const setRepositoryMock = (repository: Repository) => {
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository)
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getBuildingRequirementLevels', () => {
    const city_id = id()
    const player_id = id()

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('calls list with empty code lists and returns empty maps for MUSHROOM_FARM', async () => {
      const building_list = vi.fn().mockResolvedValue([])
      const technology_list = vi.fn().mockResolvedValue([])
      const repository = {
        building: { list: building_list },
        technology: { list: technology_list }
      } as unknown as Repository
      setRepositoryMock(repository)

      const levels = await RequirementLevelsService.getBuildingRequirementLevels({
        city_id,
        player_id,
        building_code: BuildingCode.MUSHROOM_FARM
      })

      expect(levels).toEqual({
        building: {},
        technology: {}
      })
      expect(building_list).toHaveBeenCalledWith({
        city_id,
        codes: []
      })
      expect(technology_list).toHaveBeenCalledWith({
        player_id,
        codes: []
      })
    })

    it('maps CLONING_FACTORY technology requirements from repository', async () => {
      const architecture = TechnologyEntity.create({
        id: id(),
        player_id,
        code: TechnologyCode.ARCHITECTURE,
        level: 4
      })
      const building_list = vi.fn().mockResolvedValue([])
      const technology_list = vi.fn().mockResolvedValue([ architecture ])
      const repository = {
        building: { list: building_list },
        technology: { list: technology_list }
      } as unknown as Repository
      setRepositoryMock(repository)

      const levels = await RequirementLevelsService.getBuildingRequirementLevels({
        city_id,
        player_id,
        building_code: BuildingCode.CLONING_FACTORY
      })

      expect(levels.building).toEqual({})
      expect(levels.technology[TechnologyCode.ARCHITECTURE]).toBe(4)
      expect(technology_list).toHaveBeenCalledWith({
        player_id,
        codes: [ TechnologyCode.ARCHITECTURE ]
      })
    })
  })

  describe('getTechnologyRequirementLevels', () => {
    const city_id = id()
    const player_id = id()

    it('maps ARCHITECTURE building requirements from repository', async () => {
      const research_lab = BuildingEntity.create({
        id: id(),
        city_id,
        code: BuildingCode.RESEARCH_LAB,
        level: 6
      })
      const building_list = vi.fn().mockResolvedValue([ research_lab ])
      const technology_list = vi.fn().mockResolvedValue([])
      const repository = {
        building: { list: building_list },
        technology: { list: technology_list }
      } as unknown as Repository
      setRepositoryMock(repository)

      const levels = await RequirementLevelsService.getTechnologyRequirementLevels({
        city_id,
        player_id,
        technology_code: TechnologyCode.ARCHITECTURE,
        technology_level: 0
      })

      expect(levels.technology).toEqual({})
      expect(levels.building[BuildingCode.RESEARCH_LAB]).toBe(6)
      expect(building_list).toHaveBeenCalledWith({
        city_id,
        codes: [ BuildingCode.RESEARCH_LAB ]
      })
    })
  })

  describe('getTroopRequirementLevels', () => {
    const city_id = id()
    const player_id = id()

    it('maps EXPLORER building requirements from repository', async () => {
      const cloning = BuildingEntity.create({
        id: id(),
        city_id,
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      })
      const building_list = vi.fn().mockResolvedValue([ cloning ])
      const technology_list = vi.fn().mockResolvedValue([])
      const repository = {
        building: { list: building_list },
        technology: { list: technology_list }
      } as unknown as Repository
      setRepositoryMock(repository)

      const levels = await RequirementLevelsService.getTroopRequirementLevels({
        city_id,
        player_id,
        troop_code: TroopCode.EXPLORER
      })

      expect(levels.technology).toEqual({})
      expect(levels.building[BuildingCode.CLONING_FACTORY]).toBe(2)
      expect(building_list).toHaveBeenCalledWith({
        city_id,
        codes: [ BuildingCode.CLONING_FACTORY ]
      })
    })
  })
})
