import { Factory } from '#adapter/factory'
import {
  cellCoefficient,
  emitTerraform,
  writeTerraformReport,
} from '#app/command/terraform/shared'
import type { TerraformPort } from '#app/port/terraform'
import { AppEvent } from '#core/events'
import { TerraformService } from '#core/terraform/service'
import type { TerraformWork } from '#core/terraform/type'

/**
 * After a battle on a settlement (§3): a capture cancels the running city project or outpost work (materials lost, the
 * cell keeps the bonus of finished runs) and tells the former owner; a battle the outpost did not win pauses its work.
 * A convoy still travelling is settled on arrival (the outpost is no longer the player's).
 */
export async function onTerraformSettlementBattle({
  target,
  defender_player_id,
  captured,
  defender_held,
  at,
}: Parameters<TerraformPort['onSettlementBattle']>[0]): Promise<void> {
  const repository = Factory.getRepository()

  if (target.kind === 'city') {
    if (!captured) {
      return
    }
    const project = await repository.terraform.findProjectByCity(target.id)
    if (!project) {
      return
    }
    await repository.terraform.deleteProject(project.id)
    const previous_owner = defender_player_id
    const city = await repository.city.get(project.city_id)
    const cell = await repository.cell.getById(city.cell_id)
    const resource = TerraformService.trackResource(project.track)
    const { effective } = cellCoefficient(cell, resource)
    const report_id = await writeTerraformReport({
      player_id: previous_owner,
      coordinates: cell.coordinates,
      metadata: {
        event: 'cancelled',
        location: {
          kind: 'city',
          id: city.id,
          name: city.name,
        },
        resource,
        project: project.track,
        tier: project.tier,
        gain: 0,
        coefficient_before: effective,
        coefficient_after: effective,
        reason: 'captured',
      },
      at,
    })
    emitTerraform({
      event: AppEvent.TerraformFinished,
      player_id: previous_owner,
      location: {
        kind: 'city',
        id: city.id,
      },
      resource,
      tier: project.tier,
      outcome: 'cancelled',
      coefficient: effective,
      report_id,
    })
    return
  }

  const work = await repository.terraform.findWorkByOutpost(target.id)
  if (!work || work.status === 'convoy') {
    return
  }
  if (captured) {
    await cancelCapturedWork(work, at)
    return
  }
  if (!defender_held && work.status === 'working') {
    await repository.terraform.saveWork({
      ...work,
      status: 'paused',
      remaining_ms: Math.max(0, (work.finish_at ?? at) - at),
      finish_at: null,
    })
  }
}

async function cancelCapturedWork(work: TerraformWork, at: number): Promise<void> {
  const repository = Factory.getRepository()
  await repository.terraform.deleteWork(work.id)
  const outpost = await repository.outpost.getById(work.outpost_id)
  const cell = await repository.cell.getById(outpost.cell_id)
  const resource = TerraformService.typeResource(work.type)
  const { effective } = cellCoefficient(cell, resource)
  const report_id = await writeTerraformReport({
    player_id: work.player_id,
    coordinates: cell.coordinates,
    metadata: {
      event: 'cancelled',
      location: {
        kind: 'outpost',
        id: outpost.id,
        name: null,
      },
      resource,
      project: work.type,
      tier: work.tier,
      gain: 0,
      coefficient_before: effective,
      coefficient_after: effective,
      reason: 'captured',
    },
    at,
  })
  emitTerraform({
    event: AppEvent.TerraformFinished,
    player_id: work.player_id,
    location: {
      kind: 'outpost',
      id: outpost.id,
    },
    resource,
    tier: work.tier,
    outcome: 'cancelled',
    coefficient: effective,
    report_id,
  })
}
