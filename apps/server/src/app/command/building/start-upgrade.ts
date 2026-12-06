import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { RequirementLevelsService } from '#app/service/requirement'
import { assertBuildingDiscovered } from '#app/command/building/discovery'
import { BuildingCode } from '#core/building/constant/code'
import { isBelowMaxLevel } from '#core/building/constant/max-level'
import { isOutsideLevelCap } from '#core/building/constant/level-cap'
import { BuildingError } from '#core/building/error'
import { GuildError } from '#core/guild/error'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { PricingService } from '#core/pricing/service'
import { RequirementError } from '#core/requirement/error'
import { RequirementService } from '#core/requirement/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { now } from '#shared/time'

const SKIPPABLE_START_ERRORS = new Set<string>([
  BuildingError.MAX_LEVEL_REACHED,
  BuildingError.RELIQUARY_UNDISCOVERED,
  GuildError.DORMANT,
  CityError.NOT_ENOUGH_SPACE,
  CityError.NOT_ENOUGH_RESOURCES,
  RequirementError.BUILDING_NOT_FULFILLED,
  RequirementError.TECHNOLOGY_NOT_FULFILLED
])

export async function startBuildingUpgrade({
  player_id,
  city_id,
  building_code,
  started_at,
  skip_in_progress_check = false
}: {
  player_id: string
  city_id: string
  building_code: BuildingCode
  started_at?: number
  /** When advancing the queue from an active finish worker, the finish job is still pending. */
  skip_in_progress_check?: boolean
}): Promise<void> {
  const repository = Factory.getRepository()
  const job_queue = Factory.getJobQueue()

  const guild = Factory.getGuildPort()
  await guild.assertUsable({
    player_id,
    kind: 'building',
    code: building_code,
  })
  const [
    maximum_building_levels,
    total_building_levels,
    raised_codes,
    guild_bonuses,
    engineer_speed,
  ] = await Promise.all([
    AppService.getCityMaximumBuildingLevels({ city_id }),
    repository.building.getTotalLevels({ city_id }),
    // Slice 056: « Surélévation » levels sit outside the city's level cap.
    guild.raisedCodes({ city_id }),
    guild.bonuses({ player_id }),
    guild.engineerSpeed({ city_id }),
  ])

  // The Enceinte (slice 029) and the Agrandissement (slice 074) are outside the city's building level cap.
  if (!isOutsideLevelCap(building_code) && total_building_levels - raised_codes.length >= maximum_building_levels) {
    throw new Error(CityError.NOT_ENOUGH_SPACE)
  }

  const [
    city,
    building,
    levels,
    pending_upgrade
  ] = await Promise.all([
    repository.city.get(city_id),
    repository.building.get({
      city_id,
      code: building_code
    }),
    RequirementLevelsService.getBuildingRequirementLevels({
      city_id,
      player_id,
      building_code
    }),
    skip_in_progress_check
      ? Promise.resolve(null)
      : job_queue.getPendingBuildingUpgrade({ city_id })
  ])

  const city_cell = await repository.cell.getById(city.cell_id)

  building.assertCanUpgrade({ is_building_in_progress: pending_upgrade !== null })
  // Slice 050: the Reliquaire stops at level 5.
  if (!isBelowMaxLevel(building.code, building.level)) {
    throw new Error(BuildingError.MAX_LEVEL_REACHED)
  }
  await assertBuildingDiscovered({
    player_id,
    building,
  })

  RequirementService.checkBuildingRequirement({
    building_code: building.code,
    levels
  })

  const architecture_technology = await repository.technology.get({
    player_id,
    code: TechnologyCode.ARCHITECTURE
  })

  const base_cost = PricingService.getBuildingLevelCost({
    level: building.level + 1,
    code: building.code,
    architecture_level: architecture_technology.level
  })
  // Slice 056: Préfabrication cost, Bâtisseurs boost and the engineers standing in the city.
  const resource = PricingService.scaleResource(base_cost.resource, guild_bonuses.building_cost)
  const duration = Math.max(1, Math.ceil(base_cost.duration * guild_bonuses.building_duration / engineer_speed))
  const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })
  AppService.assertCityResourceStockContext({
    city,
    city_cell,
    stock,
    player_id
  })
  const updated_stock = stock.purchase({ resource })
  const start_time = started_at ?? now()
  const execute_at = start_time + duration * 1000

  await repository.resource_stock.updateOne(updated_stock)

  await job_queue.scheduleBuildingUpgradeFinish({
    player_id,
    city_id,
    building_id: building.id,
    started_at: start_time,
    level: building.level,
    execute_at
  })
}

async function tryStartBuildingUpgrade({
  player_id,
  city_id,
  building_code,
  started_at,
  skip_in_progress_check = false
}: {
  player_id: string
  city_id: string
  building_code: BuildingCode
  started_at?: number
  skip_in_progress_check?: boolean
}): Promise<{ started: boolean, error_code?: string }> {
  try {
    await startBuildingUpgrade({
      player_id,
      city_id,
      building_code,
      started_at,
      skip_in_progress_check
    })
    return { started: true }
  } catch (error) {
    if (error instanceof Error && SKIPPABLE_START_ERRORS.has(error.message)) {
      return {
        started: false,
        error_code: error.message
      }
    }
    throw error
  }
}

export async function processBuildingUpgradeQueue({
  player_id,
  city_id,
  started_at
}: {
  player_id: string
  city_id: string
  started_at?: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:building:process-queue')

  while (true) {
    const queue = await repository.building_upgrade_queue.listByCity({ city_id })
    const next = queue[0]
    if (!next) {
      return
    }

    const { started, error_code } = await tryStartBuildingUpgrade({
      player_id,
      city_id,
      building_code: next.building_code,
      started_at,
      skip_in_progress_check: true
    })

    await repository.building_upgrade_queue.delete(next.id)

    if (started) {
      logger.info('started queued building upgrade', {
        city_id,
        building_code: next.building_code,
        queue_item_id: next.id
      })
      return
    }

    logger.info('dropped queued building upgrade', {
      city_id,
      building_code: next.building_code,
      queue_item_id: next.id,
      error_code
    })

    Factory.getEventBus().emit(AppEvent.BuildingQueueItemDropped, {
      player_id,
      city_id,
      building_code: next.building_code,
      error_code: error_code ?? 'unknown'
    })
  }
}
