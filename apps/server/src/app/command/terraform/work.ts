import { Factory } from '#adapter/factory'
import {
  applyTerraformRun,
  cellCoefficient,
  emitTerraform,
  terraformStationLevel,
  writeTerraformReport,
} from '#app/command/terraform/shared'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { ExchangeService } from '#core/exchange/service'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostError } from '#core/outpost/error'
import { TerraformError } from '#core/terraform/error'
import { TerraformService } from '#core/terraform/service'
import type { TerraformWork } from '#core/terraform/type'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import type { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'
import { now } from '#shared/time'

/**
 * Troops of the player in a cell that may leave now: carriers reserved by open exchange orders and resource routes
 * stay home (slices 035, 061), as `createTroopMovement` counts them.
 */
export async function availableTroopsInCell({
  cell_id,
  player_id,
}: {
  cell_id: string
  player_id: string
}): Promise<TroopCount[]> {
  const repository = Factory.getRepository()
  const [
    troops,
    exchange_reservations,
    route_reservations,
  ] = await Promise.all([
    repository.troop.listInCell({
      cell_id,
      player_id,
    }),
    repository.exchange.listReservedInCell({
      cell_id,
      player_id,
    }),
    Factory.getResourceRoutePort().reservedCarriers({
      cell_id,
      player_id,
    }),
  ])
  return ExchangeService.availableTroops({
    troops,
    reservations: [
      ...exchange_reservations,
      ...route_reservations,
    ],
  })
}

/**
 * `POST /outpost/:outpost_id/terraform` (§3): an improvement run on a permanent outpost. The materials leave the source
 * city on its own carriers (the biggest first) in a `terraform` movement; the work starts when they arrive. The tier
 * is gated by the source city's station, which also sets the work time (levels 9–10), halved with an engineer.
 */
export async function orderOutpostTerraform({
  player_id,
  outpost_id,
  type,
  tier,
  city_id,
  engineer = false,
}: {
  player_id: string
  outpost_id: string
  type: unknown
  tier: unknown
  city_id: string
  engineer?: boolean
}): Promise<{ work: TerraformWork, movement_id: string }> {
  return runCommand('terraform:work:order', async () => {
    const valid_type = TerraformService.assertOutpostType(type)
    const valid_tier = TerraformService.assertTier(tier)
    const repository = Factory.getRepository()

    const outpost = await repository.outpost.getById(outpost_id)
    if (!outpost.isOwnedBy(player_id)) {
      throw new Error(OutpostError.NOT_OWNER)
    }
    if (outpost.type !== OutpostType.PERMANENT) {
      throw new Error(TerraformError.OUTPOST_TEMPORARY)
    }
    if (await repository.terraform.findWorkByOutpost(outpost_id)) {
      throw new Error(TerraformError.BUSY)
    }

    const city = await repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }
    const station_level = await terraformStationLevel(city.id)
    TerraformService.assertTierUnlocked({
      tier: valid_tier,
      station_level,
    })

    const resource = TerraformService.typeResource(valid_type)
    const [
      outpost_cell,
      city_cell,
    ] = await Promise.all([
      repository.cell.getById(outpost.cell_id),
      repository.cell.getById(city.cell_id),
    ])
    const {
      base, bonus 
    } = cellCoefficient(outpost_cell, resource)
    TerraformService.assertBelowCap(base, bonus)

    const cost = TerraformService.cost({
      tier: valid_tier,
      resource,
    })
    // Checked before the carriers so a poor city answers `city:not-enough-resources`.
    const stock = await repository.resource_stock.getByCellId({ cell_id: city.cell_id })
    stock.purchase({ resource: cost })

    const available = await availableTroopsInCell({
      cell_id: city.cell_id,
      player_id,
    })
    const logistics = await AppService.getLogisticsModifier({ player_id })
    const move_troops = TerraformService.pickCarriers({
      load: TroopService.getTransportLoad({ resources: cost }),
      available,
      carrier_capacity_multiplier: logistics.transport_capacity,
    })
    if (engineer) {
      const engineers = available.find(troop => troop.code === TroopCode.BUILDERS_ENGINEER)?.count ?? 0
      if (engineers < 1) {
        throw new Error(TerraformError.NO_ENGINEER)
      }
      await Factory.getGuildPort().assertUsable({
        player_id,
        kind: 'troop',
        code: TroopCode.BUILDERS_ENGINEER,
      })
      move_troops.push({
        code: TroopCode.BUILDERS_ENGINEER,
        count: 1,
      })
    }

    const work_id = id()
    const { movement_id } = await createTroopMovement({
      player_id,
      origin: city_cell.coordinates,
      destination: outpost_cell.coordinates,
      action: MovementAction.TERRAFORM,
      move_troops,
      resources: cost,
      terraform_work_id: work_id,
    })
    const work: TerraformWork = {
      id: work_id,
      outpost_id,
      player_id,
      source_city_id: city.id,
      type: valid_type,
      tier: valid_tier,
      movement_id,
      duration_ms: TerraformService.durationMs({
        station_level,
        engineer,
      }),
      started_at: null,
      finish_at: null,
      remaining_ms: null,
      status: 'convoy',
    }
    await repository.terraform.createWork(work)
    return {
      work,
      movement_id,
    }
  })
}

/** The outpost's order, owned by the player. */
async function ownedWork({
  player_id,
  outpost_id,
}: {
  player_id: string
  outpost_id: string
}): Promise<TerraformWork> {
  const repository = Factory.getRepository()
  const outpost = await repository.outpost.getById(outpost_id)
  if (!outpost.isOwnedBy(player_id)) {
    throw new Error(OutpostError.NOT_OWNER)
  }
  const work = await repository.terraform.findWorkByOutpost(outpost_id)
  if (!work) {
    throw new Error(TerraformError.NOT_FOUND)
  }
  return work
}

/** `DELETE /outpost/:outpost_id/terraform`: the work on site stops; its materials are lost (assumption 8). */
export async function cancelOutpostTerraform({
  player_id,
  outpost_id,
}: {
  player_id: string
  outpost_id: string
}): Promise<void> {
  return runCommand('terraform:work:cancel', async () => {
    const work = await ownedWork({
      player_id,
      outpost_id,
    })
    if (work.status === 'convoy') {
      throw new Error(TerraformError.CONVOY_UNDER_WAY)
    }
    // The pending `terraform.work-finish` job finds no work and does nothing.
    await Factory.getRepository().terraform.deleteWork(work.id)
  })
}

/** `POST /outpost/:outpost_id/terraform/resume`: a work paused by a battle goes on for the time it had left. */
export async function resumeOutpostTerraform({
  player_id,
  outpost_id,
}: {
  player_id: string
  outpost_id: string
}): Promise<TerraformWork> {
  return runCommand('terraform:work:resume', async () => {
    const work = await ownedWork({
      player_id,
      outpost_id,
    })
    if (work.status !== 'paused') {
      throw new Error(TerraformError.NOT_PAUSED)
    }
    const at = now()
    const resumed: TerraformWork = {
      ...work,
      status: 'working',
      started_at: at,
      finish_at: at + (work.remaining_ms ?? 0),
      remaining_ms: null,
    }
    await Factory.getRepository().terraform.saveWork(resumed)
    await Factory.getJobQueue().scheduleTerraformJob({
      kind: 'work-finish',
      work_id: work.id,
      execute_at: resumed.finish_at as number,
    })
    return resumed
  })
}

/**
 * Arrival of a `terraform` convoy (§3 step 3): on the player's outpost holding its order, the materials are spent and
 * the work starts; the carriers come home empty. Otherwise (outpost lost meanwhile, order gone) the order ends and the
 * carriers bring the cargo back.
 */
export async function finishTerraformConvoy({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<{ base_movement: MovementEntity, base_arrive_at: number }> {
  return runCommand('terraform:convoy:arrive', async () => {
    const repository = Factory.getRepository()
    const movement = await repository.movement.getById(movement_id)
    if (movement.action !== MovementAction.TERRAFORM) {
      throw new Error(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
    }
    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }
    const [
      troops,
      work,
      destination_cell,
    ] = await Promise.all([
      repository.troop.listByMovement({ movement_id }),
      repository.terraform.findWorkByMovement(movement_id),
      repository.cell.getCell({ coordinates: movement.destination }),
    ])
    const outpost = await repository.outpost.searchByCell({ cell_id: destination_cell.id })
    const holds = work !== null
      && work.status === 'convoy'
      && outpost !== null
      && outpost.id === work.outpost_id
      && outpost.isOwnedBy(player_id)

    let cargo_home: Resource = movement.resources
    if (holds && work) {
      const started: TerraformWork = {
        ...work,
        status: 'working',
        movement_id: null,
        started_at: arrived_at,
        finish_at: arrived_at + work.duration_ms,
      }
      await repository.terraform.saveWork(started)
      await Factory.getJobQueue().scheduleTerraformJob({
        kind: 'work-finish',
        work_id: work.id,
        execute_at: started.finish_at as number,
      })
      cargo_home = {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      }
      const resource = TerraformService.typeResource(work.type)
      emitTerraform({
        event: AppEvent.TerraformStarted,
        player_id,
        location: {
          kind: 'outpost',
          id: work.outpost_id,
        },
        resource,
        tier: work.tier,
        outcome: 'started',
        coefficient: cellCoefficient(destination_cell, resource).effective,
      })
    } else if (work) {
      await repository.terraform.deleteWork(work.id)
      const resource = TerraformService.typeResource(work.type)
      const { effective } = cellCoefficient(destination_cell, resource)
      await writeTerraformReport({
        player_id,
        coordinates: movement.destination,
        origin: movement.origin,
        metadata: {
          event: 'cancelled',
          location: {
            kind: 'outpost',
            id: work.outpost_id,
            name: null,
          },
          resource,
          project: work.type,
          tier: work.tier,
          gain: 0,
          coefficient_before: effective,
          coefficient_after: effective,
          reason: 'destination_lost',
        },
        at: arrived_at,
      })
    }

    return createReturnBaseTrip({
      inbound_movement: movement,
      troops,
      arrived_at,
      resources: cargo_home,
      schedule: 'if_future',
    })
  })
}

/** Job `terraform.work-finish`: the outpost cell's bonus rises by the tier's gain (what is left before 3.5 at most). */
export async function finishTerraformWork({
  work_id,
  at,
}: {
  work_id: string
  at: number
}): Promise<void> {
  return runCommand('terraform:work:finish', async () => {
    const repository = Factory.getRepository()
    const work = await repository.terraform.findWork(work_id)
    // Cancelled, paused (a later job comes with the resume), or a job left from before a pause.
    if (!work || work.status !== 'working' || work.finish_at === null || work.finish_at > at) {
      return
    }
    const outpost = await repository.outpost.getById(work.outpost_id).catch(() => null)
    await repository.terraform.deleteWork(work.id)
    if (!outpost || !outpost.isOwnedBy(work.player_id)) {
      return
    }
    const resource = TerraformService.typeResource(work.type)
    const run = await applyTerraformRun({
      cell_id: outpost.cell_id,
      resource,
      tier: work.tier,
      at,
    })
    const cell = await repository.cell.getById(outpost.cell_id)
    const report_id = await writeTerraformReport({
      player_id: work.player_id,
      coordinates: cell.coordinates,
      metadata: {
        event: 'finished',
        location: {
          kind: 'outpost',
          id: outpost.id,
          name: null,
        },
        resource,
        project: work.type,
        tier: work.tier,
        gain: run.gain,
        coefficient_before: run.before,
        coefficient_after: run.after,
        reason: null,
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
      outcome: 'finished',
      gain: run.gain,
      coefficient: run.after,
      report_id,
    })
  })
}
