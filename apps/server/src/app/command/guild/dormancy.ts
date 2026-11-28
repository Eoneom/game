import { Factory } from '#adapter/factory'
import { processBuildingUpgradeQueue } from '#app/command/building/start-upgrade'
import { cancelDefenseBuild } from '#app/command/defense/cancel'
import { processTechnologyResearchQueue } from '#app/command/technology/start-research'
import { cancelTroop } from '#app/command/troop/cancel'
import { giveToCity } from '#app/command/guild/shared'
import type { GuildCode } from '#core/guild/constant/code'
import {
  GUILD_BUILDINGS,
  GUILD_DEFENSES,
  GUILD_TECHNOLOGIES,
  GUILD_TROOPS,
} from '#core/guild/constant/exclusive'
import { BuildingCode } from '#core/building/constant/code'
import { PricingService } from '#core/pricing/service'
import { TechnologyCode } from '#core/technology/constant/code'

/**
 * Leaving a guild puts its exclusives to sleep (§1 « Dormant exclusives »): what is being upgraded, researched,
 * recruited or built is cancelled with a full refund, and the waiting queue items of those codes are dropped.
 */
export async function putExclusivesToSleep({
  player_id,
  guild_code,
}: {
  player_id: string
  guild_code: GuildCode
}): Promise<void> {
  const repository = Factory.getRepository()
  const job_queue = Factory.getJobQueue()
  const cities = await repository.city.list({ player_id })

  for (const city of cities) {
    const queue = await repository.building_upgrade_queue.listByCity({ city_id: city.id })
    for (const item of queue.filter(entry => GUILD_BUILDINGS[entry.building_code] === guild_code)) {
      await repository.building_upgrade_queue.delete(item.id)
    }
    const pending = await job_queue.getPendingBuildingUpgrade({ city_id: city.id })
    if (pending) {
      const building = await repository.building.getById(pending.building_id)
      if (GUILD_BUILDINGS[building.code] === guild_code) {
        const architecture_level = await repository.technology.getLevel({
          player_id,
          code: TechnologyCode.ARCHITECTURE,
        })
        const { resource } = PricingService.getBuildingLevelCost({
          code: building.code,
          level: building.level + 1,
          architecture_level,
        })
        await giveToCity({
          city_id: city.id,
          resource,
        })
        await job_queue.cancelBuildingUpgradeFinish({ city_id: city.id })
        await processBuildingUpgradeQueue({
          player_id,
          city_id: city.id,
        })
      }
    }

    const recruit_queue = await repository.troop_recruit_queue.listByCity({ city_id: city.id })
    for (const item of recruit_queue.filter(entry => GUILD_TROOPS[entry.troop_code] === guild_code)) {
      await repository.troop_recruit_queue.delete(item.id)
    }
    const recruit = await job_queue.getPendingTroopRecruitProgress({ city_id: city.id })
    if (recruit) {
      const troop = await repository.troop.getById(recruit.troop_id)
      if (GUILD_TROOPS[troop.code] === guild_code) {
        await cancelTroop({
          city_id: city.id,
          player_id,
        })
      }
    }

    const defense_queue = await repository.defense_build_queue.listByCity({ city_id: city.id })
    for (const item of defense_queue.filter(entry => GUILD_DEFENSES[entry.defense_code] === guild_code)) {
      await repository.defense_build_queue.delete(item.id)
    }
    const build = await job_queue.getPendingDefenseBuildProgress({ city_id: city.id })
    if (build && GUILD_DEFENSES[build.defense_code] === guild_code) {
      await cancelDefenseBuild({
        city_id: city.id,
        player_id,
      })
    }
  }

  const research_queue = await repository.technology_research_queue.listByPlayer({ player_id })
  for (const item of research_queue.filter(entry => GUILD_TECHNOLOGIES[entry.technology_code] === guild_code)) {
    await repository.technology_research_queue.delete(item.id)
  }
  const research = await job_queue.getPendingTechnologyResearch({ player_id })
  if (research) {
    const technology = await repository.technology.getById(research.technology_id)
    if (GUILD_TECHNOLOGIES[technology.code] === guild_code) {
      const research_lab_level = await repository.building.getLevel({
        city_id: research.city_id,
        code: BuildingCode.RESEARCH_LAB,
      })
      const { resource } = PricingService.getTechnologyLevelCost({
        code: technology.code,
        level: technology.level + 1,
        research_lab_level,
      })
      await giveToCity({
        city_id: research.city_id,
        resource,
      })
      await job_queue.cancelTechnologyResearchFinish({ player_id })
      await processTechnologyResearchQueue({ player_id })
    }
  }
}
