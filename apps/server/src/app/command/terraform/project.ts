import { Factory } from '#adapter/factory'
import {
  applyTerraformRun,
  cellCoefficient,
  emitTerraform,
  terraformStationLevel,
  writeTerraformReport,
} from '#app/command/terraform/shared'
import { runCommand } from '#command/run'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { TerraformError } from '#core/terraform/error'
import { TerraformService } from '#core/terraform/service'
import type { TerraformProject } from '#core/terraform/type'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'
import { now } from '#shared/time'

/**
 * `POST /city/:city_id/terraform` (§2): one run of a tier on a track. Station level, one project per city, the 3.5 cap
 * and the stock are checked; the cost is paid now and the project ends after 24 h (scaled, shorter at station 9–10).
 */
export async function startTerraformProject({
  player_id,
  city_id,
  track,
  tier,
}: {
  player_id: string
  city_id: string
  track: unknown
  tier: unknown
}): Promise<TerraformProject> {
  return runCommand('terraform:project:start', async () => {
    const valid_track = TerraformService.assertTrack(track)
    const valid_tier = TerraformService.assertTier(tier)
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }
    const station_level = await terraformStationLevel(city_id)
    TerraformService.assertTierUnlocked({
      tier: valid_tier,
      station_level,
    })
    if (await repository.terraform.findProjectByCity(city_id)) {
      throw new Error(TerraformError.BUSY)
    }

    const resource = TerraformService.trackResource(valid_track)
    const cell = await repository.cell.getById(city.cell_id)
    const {
      base, bonus, effective 
    } = cellCoefficient(cell, resource)
    TerraformService.assertBelowCap(base, bonus)

    const stock = await repository.resource_stock.getByCellId({ cell_id: city.cell_id })
    await repository.resource_stock.updateOne(stock.purchase({
      resource: TerraformService.cost({
        tier: valid_tier,
        resource,
      }),
    }))

    const started_at = now()
    const project: TerraformProject = {
      id: id(),
      city_id,
      track: valid_track,
      tier: valid_tier,
      started_at,
      finish_at: started_at + TerraformService.durationMs({ station_level }),
    }
    await repository.terraform.createProject(project)
    await Factory.getJobQueue().scheduleTerraformJob({
      kind: 'project-finish',
      project_id: project.id,
      execute_at: project.finish_at,
    })
    emitTerraform({
      event: AppEvent.TerraformStarted,
      player_id,
      location: {
        kind: 'city',
        id: city_id,
      },
      resource,
      tier: valid_tier,
      outcome: 'started',
      coefficient: effective,
    })
    return project
  })
}

/** `DELETE /city/:city_id/terraform`: the running project stops and 80 % of its cost comes back (assumption 8). */
export async function cancelTerraformProject({
  player_id,
  city_id,
}: {
  player_id: string
  city_id: string
}): Promise<{ refund: Resource }> {
  return runCommand('terraform:project:cancel', async () => {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }
    const project = await repository.terraform.findProjectByCity(city_id)
    if (!project) {
      throw new Error(TerraformError.NOT_FOUND)
    }
    const refund = TerraformService.refund(TerraformService.cost({
      tier: project.tier,
      resource: TerraformService.trackResource(project.track),
    }))
    const stock = await repository.resource_stock.getByCellId({ cell_id: city.cell_id })
    await repository.resource_stock.updateOne(stock.refund({ resource: refund }))
    // The pending `terraform.project-finish` job finds no project and does nothing.
    await repository.terraform.deleteProject(project.id)
    return { refund }
  })
}

/** Job `terraform.project-finish`: the cell's bonus rises by the tier's gain (what is left before 3.5 at most). */
export async function finishTerraformProject({
  project_id,
  at,
}: {
  project_id: string
  at: number
}): Promise<void> {
  return runCommand('terraform:project:finish', async () => {
    const repository = Factory.getRepository()
    const project = await repository.terraform.findProject(project_id)
    // Cancelled, already finished, or a job left from an earlier run of the same project row.
    if (!project || project.finish_at > at) {
      return
    }
    // Slice 070: an occupied city's project waits; the end of the occupation moves its finish and reschedules it.
    if (await Factory.getOccupationPort().openAt({
      kind: 'city',
      id: project.city_id,
    })) {
      return
    }
    const city = await repository.city.get(project.city_id)
    const resource = TerraformService.trackResource(project.track)
    const run = await applyTerraformRun({
      cell_id: city.cell_id,
      resource,
      tier: project.tier,
      at,
    })
    await repository.terraform.deleteProject(project.id)
    const cell = await repository.cell.getById(city.cell_id)
    const report_id = await writeTerraformReport({
      player_id: city.player_id,
      coordinates: cell.coordinates,
      metadata: {
        event: 'finished',
        location: {
          kind: 'city',
          id: city.id,
          name: city.name,
        },
        resource,
        project: project.track,
        tier: project.tier,
        gain: run.gain,
        coefficient_before: run.before,
        coefficient_after: run.after,
        reason: null,
      },
      at,
    })
    emitTerraform({
      event: AppEvent.TerraformFinished,
      player_id: city.player_id,
      location: {
        kind: 'city',
        id: city.id,
      },
      resource,
      tier: project.tier,
      outcome: 'finished',
      gain: run.gain,
      coefficient: run.after,
      report_id,
    })
  })
}
