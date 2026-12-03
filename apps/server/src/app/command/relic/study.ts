import { Factory } from '#adapter/factory'
import { awakenCopy } from '#app/command/relic/apply-effects'
import { relicDefinition } from '#app/command/relic/shared'
import { revealPower } from '#app/command/relic/world-trigger'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { BuildingCode } from '#core/building/constant/code'
import { AppEvent } from '#core/events'
import {
  RELIC_AWAKEN_COST,
  RELIC_AWAKEN_SECONDS,
  RELIC_STUDY_COST,
  RELIQUARY_AWAKEN_LEVEL,
  RELIQUARY_STUDY_LEVEL,
} from '#core/relic/constant/rules'
import { RelicError } from '#core/relic/error'
import { RelicService } from '#core/relic/service'
import type {
  RelicStudyKind,
  RelicStudyRecord,
} from '#core/relic/type'
import { id } from '#shared/identification'

/**
 * « Étudier » / « Éveiller » in the Reliquaire of the holding city (slice 050 « Unknown powers »): a study reveals the
 * first hidden power the player does not know (level ≥ 2, 5 000 plasma + 500 water, 8 h faster from level 3); an
 * awakening wakes a dormant copy (level 5, 30 000 plasma + 3 000 water, 48 h). One per city; job `relic.study-finish`.
 */
export async function startRelicStudy({
  player_id,
  copy_id,
  kind,
  at,
}: {
  player_id: string
  copy_id: string
  kind: RelicStudyKind
  at: number
}): Promise<RelicStudyRecord> {
  return runCommand('relic:study', async () => {
    const repository = Factory.getRepository()
    const copy = await repository.relic.getForUpdate(copy_id)
    if (!copy) {
      throw new Error(RelicError.NOT_FOUND)
    }
    if (copy.player_id !== player_id) {
      throw new Error(RelicError.NOT_HOLDER)
    }
    if (copy.state !== 'held' || !copy.city_id) {
      throw new Error(RelicError.NOT_HELD)
    }
    const city_id = copy.city_id
    const level = await repository.building.getLevel({
      city_id,
      code: BuildingCode.RELIQUARY,
    })
    if (level < (kind === 'awaken' ? RELIQUARY_AWAKEN_LEVEL : RELIQUARY_STUDY_LEVEL)) {
      throw new Error(RelicError.RELIQUARY_LEVEL_TOO_LOW)
    }
    if (kind === 'awaken' && !copy.dormant) {
      throw new Error(RelicError.NOT_DORMANT)
    }
    if (kind === 'study') {
      const known = new Set((await repository.relic.listKnowledge({ player_id }))
        .filter(entry => entry.relic_code === copy.relic_code)
        .map(entry => entry.power_id))
      if (!RelicService.nextToStudy(relicDefinition(copy.relic_code), known)) {
        throw new Error(RelicError.NOTHING_TO_STUDY)
      }
    }
    if (await repository.relic.getStudyByCity(city_id)) {
      throw new Error(RelicError.STUDY_IN_PROGRESS)
    }

    const cost = kind === 'awaken' ? { ...RELIC_AWAKEN_COST } : { ...RELIC_STUDY_COST }
    const city = await repository.city.get(city_id)
    const city_cell = await repository.cell.getById(city.cell_id)
    const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })
    AppService.assertCityResourceStockContext({
      city,
      city_cell,
      stock,
      player_id,
    })
    await repository.resource_stock.updateOne(stock.purchase({ resource: cost }))

    // Rétro-ingénierie (slice 056): a study goes 15 % faster per level for a Savant.
    const { relic_study_speed } = await Factory.getGuildPort().bonuses({ player_id })
    const duration_ms = kind === 'awaken'
      ? RelicService.scaledMs(RELIC_AWAKEN_SECONDS)
      : Math.ceil(RelicService.studyDurationMs(level) / relic_study_speed)
    const study: RelicStudyRecord = {
      id: id(),
      copy_id,
      city_id,
      player_id,
      kind,
      cost,
      started_at: at,
      finishes_at: at + duration_ms,
    }
    await repository.relic.createStudy(study)
    await Factory.getJobQueue().scheduleRelicJob({
      kind: 'study-finish',
      study_id: study.id,
      execute_at: study.finishes_at,
    })
    return study
  })
}

/** `DELETE /relic/:copy_id/study`: refunds the cost into the city stock. */
export async function cancelRelicStudy({
  player_id,
  copy_id,
}: {
  player_id: string
  copy_id: string
}): Promise<RelicStudyRecord> {
  return runCommand('relic:cancel-study', async () => {
    const repository = Factory.getRepository()
    const study = await repository.relic.getStudyByCopy(copy_id)
    if (!study || study.player_id !== player_id) {
      throw new Error(RelicError.NO_STUDY)
    }
    const city = await repository.city.get(study.city_id)
    if (city.isOwnedBy(player_id)) {
      const city_cell = await repository.cell.getById(city.cell_id)
      const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })
      await repository.resource_stock.updateOne(stock.refund({ resource: study.cost }))
    }
    await repository.relic.deleteStudy(study.id)
    return study
  })
}

/**
 * Job `relic.study-finish`: reveals the next hidden power (study) or wakes the copy (awakening), when the same player
 * still holds the copy in that city. Idempotent: the study row is deleted once done.
 */
export async function finishRelicStudy({
  study_id,
  at,
}: {
  study_id: string
  at: number
}): Promise<void> {
  await runCommand('relic:finish-study', async () => {
    const repository = Factory.getRepository()
    const study = await repository.relic.getStudyById(study_id)
    if (!study || study.finishes_at > at + 1000) {
      return
    }
    // Slice 070: a study in an occupied city pauses; the end of the occupation moves its finish and reschedules it.
    if (await Factory.getOccupationPort().openAt({
      kind: 'city',
      id: study.city_id,
    })) {
      return
    }
    await repository.relic.deleteStudy(study.id)
    const copy = await repository.relic.getForUpdate(study.copy_id)
    if (!copy || copy.player_id !== study.player_id || copy.city_id !== study.city_id || copy.state !== 'held') {
      return
    }
    if (study.kind === 'awaken') {
      if (copy.dormant) {
        await awakenCopy({
          copy,
          by: 'study',
          at,
        })
      }
    } else {
      const known = new Set((await repository.relic.listKnowledge({ player_id: study.player_id }))
        .filter(entry => entry.relic_code === copy.relic_code)
        .map(entry => entry.power_id))
      const power = RelicService.nextToStudy(relicDefinition(copy.relic_code), known)
      if (power) {
        await revealPower({
          player_id: study.player_id,
          copy,
          power,
          source: 'study',
          at,
        })
      }
    }
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicStudyFinished, {
      player_id: study.player_id,
      copy_id: copy.id,
      city_id: study.city_id,
    }))
  })
}
