import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import type { GuildTransportOutcome } from '#app/port/guild'
import type { SpyReportEntry } from '#app/port/repository/report'
import { planMovementRoute } from '#app/command/troop/movement/route'
import { evaluateGuildJobProgress } from '#app/command/guild/tick'
import {
  deliverJob,
  fullResource,
  reopenWithStrike,
} from '#app/command/guild/shared'
import { BuildingCode } from '#core/building/constant/code'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { ReportEntity } from '#core/communication/report/entity'
import type { DefenseCode } from '#core/defense/constant/code'
import {
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import {
  REPAIR_RESTORE_PER_LEVEL,
  REPAIR_SERVICE_WINDOW_MS,
} from '#core/guild/constant/rules'
import type { GuildJob } from '#core/guild/type'
import { PricingService } from '#core/pricing/service'
import { MovementAction } from '#core/troop/constant/movement-action'
import type { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import type { Coordinates } from '#core/world/value/coordinates'
import { WreckageSource } from '#core/wreckage/type'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

const takenJobs = (player_id: string, service_codes: GuildServiceCode[]): Promise<GuildJob[]> => Factory.getRepository().guild.listJobs({
  taker_id: player_id,
  statuses: [ 'taken' ],
  service_codes,
})

const covers = (carried: Resource, needed: Partial<Resource>): boolean => carried.plastic >= (needed.plastic ?? 0)
  && carried.mushroom >= (needed.mushroom ?? 0)
  && carried.plasma >= (needed.plasma ?? 0)
  && carried.water >= (needed.water ?? 0)

const minus = (left: Resource, right: Partial<Resource>): Resource => ({
  plastic: Math.max(0, left.plastic - (right.plastic ?? 0)),
  mushroom: Math.max(0, left.mushroom - (right.mushroom ?? 0)),
  plasma: Math.max(0, left.plasma - (right.plasma ?? 0)),
  water: Math.max(0, left.water - (right.water ?? 0)),
})

const plus = (left: Resource, right: Partial<Resource>): Resource => ({
  plastic: left.plastic + (right.plastic ?? 0),
  mushroom: left.mushroom + (right.mushroom ?? 0),
  plasma: left.plasma + (right.plasma ?? 0),
  water: left.water + (right.water ?? 0),
})

/** Deposits into any city's stock up to its warehouses (water has no limit); returns what fit and what did not. */
async function depositInCity(city_id: string, resources: Resource): Promise<{ deposited: Resource, remaining: Resource }> {
  const repository = Factory.getRepository()
  const city = await repository.city.get(city_id)
  const [
    stock,
    warehouses_capacity,
  ] = await Promise.all([
    repository.resource_stock.getByCellId({ cell_id: city.cell_id }),
    ProductionService.getCityWarehousesCapacity({ city_id }),
  ])
  const {
    stock: updated,
    deposited,
    remaining,
  } = stock.depositUpToCapacity({
    resource: resources,
    warehouses_capacity,
  })
  await repository.resource_stock.updateOne(updated)
  return {
    deposited,
    remaining,
  }
}

/**
 * Sends the carriers that just arrived on to `destination` as a `transport` carrying `resources` (pickups of
 * « Transport » / « Rapatriement », salvage of « Récupération »): the inbound movement is replaced.
 */
async function sendOnward({
  inbound,
  troops,
  destination,
  resources,
  arrived_at,
}: {
  inbound: MovementEntity
  troops: TroopEntity[]
  destination: Coordinates
  resources: Resource
  arrived_at: number
}): Promise<MovementEntity> {
  const repository = Factory.getRepository()
  const route = await planMovementRoute({
    origin: inbound.destination,
    destination,
    player_id: inbound.player_id,
  })
  const troop_codes = troops.map(troop => troop.code)
  const [
    propulsion_level,
    logistics,
    relic_speed_multiplier,
    guild_speed_multiplier,
  ] = await Promise.all([
    AppService.getTacticalPropulsionLevel({ player_id: inbound.player_id }),
    AppService.getLogisticsModifier({ player_id: inbound.player_id }),
    AppService.getRelicSpeedMultiplier({
      player_id: inbound.player_id,
      origin: inbound.destination,
      troop_codes,
    }),
    AppService.getGuildSpeedMultiplier({
      player_id: inbound.player_id,
      origin: inbound.destination,
      destination,
      troop_codes,
    }),
  ])
  const {
    movement, arrive_at 
  } = TroopService.createMovement({
    troops,
    start_at: arrived_at,
    distance: route.distance,
    origin: inbound.destination,
    destination,
    player_id: inbound.player_id,
    action: MovementAction.TRANSPORT,
    resources,
    propulsion_level,
    non_combat_speed_multiplier: logistics.non_combat_speed,
    relic_speed_multiplier: relic_speed_multiplier * guild_speed_multiplier,
    duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(inbound.destination, destination, arrived_at),
    path: route.path,
  })
  await repository.movement.create(movement)
  await Promise.all([
    repository.movement.delete(inbound.id),
    ...TroopService.assignToMovement({
      troops,
      movement_id: movement.id,
    }).map(troop => repository.troop.updateOne(troop)),
  ])
  await Factory.getJobQueue().scheduleTroopMovementFinish({
    player_id: inbound.player_id,
    movement_id: movement.id,
    execute_at: arrive_at,
  })
  return movement
}

async function cityCoordinates(city_id: string): Promise<{ coordinates: Coordinates, cell_id: string }> {
  const repository = Factory.getRepository()
  const city = await repository.city.get(city_id)
  const cell = await repository.cell.getById(city.cell_id)
  return {
    coordinates: cell.coordinates,
    cell_id: cell.id,
  }
}

async function startDelivery(job: GuildJob, movement: MovementEntity, destination_cell_id: string): Promise<void> {
  await Factory.getRepository().guild.saveJob({
    ...job,
    waiting_for: {
      ...job.waiting_for,
      stage: 'delivery',
      cell_id: destination_cell_id,
      movement_id: movement.id,
    },
  })
}

/** A member's transport reached a cell: delivery to a requester's city, or a pickup (§3 Marchands / Convoyeurs / Ombres). */
export async function guildTransportArrived({
  player_id,
  movement,
  troops,
  arrived_at,
}: {
  player_id: string
  movement: MovementEntity
  troops: TroopEntity[]
  arrived_at: number
}): Promise<GuildTransportOutcome | null> {
  const repository = Factory.getRepository()
  const jobs = await takenJobs(player_id, [
    GuildServiceCode.ORDER,
    GuildServiceCode.CONVERSION,
    GuildServiceCode.TRANSPORT,
    GuildServiceCode.REPATRIATION,
    GuildServiceCode.SALVAGE,
  ])
  if (jobs.length === 0) {
    return null
  }
  const cell = await repository.cell.getCell({ coordinates: movement.destination })
  const here = jobs.filter(job => job.waiting_for.cell_id === cell.id)
  const carried = fullResource(movement.resources)

  for (const job of here) {
    const params = job.params
    const city_id = job.waiting_for.city_id
    if (!city_id) {
      continue
    }
    if (job.waiting_for.stage === 'delivery' && job.waiting_for.movement_id === movement.id) {
      const {
        deposited, remaining 
      } = await depositInCity(city_id, carried)
      await deliverJob({
        job,
        at: arrived_at,
        detail: 'Le convoi a livré la marchandise.',
      })
      return {
        kind: 'delivered',
        deposited,
        remaining,
      }
    }
    if (job.waiting_for.stage === undefined && params.service === GuildServiceCode.ORDER && covers(carried, params.resources)) {
      const needed = fullResource(params.resources)
      const {
        deposited, remaining 
      } = await depositInCity(city_id, needed)
      await deliverJob({
        job,
        at: arrived_at,
        detail: 'Le convoi a livré la commande.',
      })
      return {
        kind: 'delivered',
        deposited,
        remaining: plus(minus(carried, needed), remaining),
      }
    }
    if (job.waiting_for.stage === undefined && params.service === GuildServiceCode.CONVERSION && job.waiting_for.expected
      && covers(carried, job.waiting_for.expected)) {
      const expected = fullResource(job.waiting_for.expected)
      const {
        deposited, remaining 
      } = await depositInCity(city_id, expected)
      // The requester's held goods leave with the member's carriers.
      const held = fullResource({ [params.from]: params.amount })
      await deliverJob({
        job,
        at: arrived_at,
        detail: 'La conversion est livrée.',
      })
      return {
        kind: 'delivered',
        deposited,
        remaining: plus(plus(minus(carried, expected), remaining), held),
      }
    }
  }

  for (const job of here.filter(entry => entry.waiting_for.stage === 'pickup')) {
    const params = job.params
    const capacity = TroopService.getTotalTransportCapacity({
      troops,
      carrier_capacity_multiplier: (await AppService.getLogisticsModifier({ player_id })).transport_capacity,
    })
    const free = capacity - TroopService.getTransportLoad({ resources: carried })
    if (params.service === GuildServiceCode.TRANSPORT) {
      const load = fullResource(params.resources)
      if (TroopService.getTransportLoad({ resources: load }) > free) {
        continue
      }
      const target = await cityCoordinates(params.destination_city_id)
      const onward = await sendOnward({
        inbound: movement,
        troops,
        destination: target.coordinates,
        resources: plus(carried, load),
        arrived_at,
      })
      await startDelivery(job, onward, target.cell_id)
      return { kind: 'picked_up' }
    }
    if (params.service === GuildServiceCode.REPATRIATION && params.source_kind === 'outpost') {
      const outpost = await repository.outpost.searchByCell({ cell_id: cell.id })
      if (!outpost?.isOwnedBy(job.requester_id)) {
        continue
      }
      const stock = await repository.resource_stock.getByCellId({ cell_id: cell.id })
      let room = free
      const load = {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      }
      for (const key of [
        'plasma',
        'plastic',
        'mushroom',
      ] as const) {
        const weight = TroopService.getTransportLoad({ resources: fullResource({ [key]: 1 }) }) || 1
        const take = Math.max(0, Math.min(Math.floor(stock[key]), Math.floor(room / weight)))
        load[key] = take
        room -= take * weight
      }
      await repository.resource_stock.updateOne(stock.purchase({ resource: load }))
      const target = await cityCoordinates(params.city_id)
      const onward = await sendOnward({
        inbound: movement,
        troops,
        destination: target.coordinates,
        resources: plus(carried, load),
        arrived_at,
      })
      await startDelivery(job, onward, target.cell_id)
      return { kind: 'picked_up' }
    }
  }
  return null
}

/** « Récupération » and wreckage « Rapatriement »: the collected wreckage leaves for the requester's city. */
export async function guildCollected({
  player_id,
  movement,
  troops,
  collected,
  arrived_at,
}: {
  player_id: string
  movement: MovementEntity
  troops: TroopEntity[]
  collected: Resource
  arrived_at: number
}): Promise<boolean> {
  const jobs = await takenJobs(player_id, [
    GuildServiceCode.REPATRIATION,
    GuildServiceCode.SALVAGE,
  ])
  if (jobs.length === 0) {
    return false
  }
  const cell = await Factory.getRepository().cell.getCell({ coordinates: movement.destination })
  const job = jobs.find(entry => entry.waiting_for.stage === 'pickup' && entry.waiting_for.cell_id === cell.id
    && (entry.params.service === GuildServiceCode.SALVAGE || (entry.params.service === GuildServiceCode.REPATRIATION && entry.params.source_kind === 'wreckage')))
  if (!job?.waiting_for.city_id) {
    return false
  }
  const target = await cityCoordinates(job.waiting_for.city_id)
  const onward = await sendOnward({
    inbound: movement,
    troops,
    destination: target.coordinates,
    resources: collected,
    arrived_at,
  })
  await startDelivery(job, onward, target.cell_id)
  return true
}

/** Troops of a member stand in a city (support or reinforcement arrival): stays start, fortifications are timed. */
export async function guildStationed({
  player_id,
  city_id,
  arrived_at,
}: {
  player_id: string
  city_id: string
  arrived_at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const jobs = (await takenJobs(player_id, [
    GuildServiceCode.ASSISTED_BUILD,
    GuildServiceCode.PAID_REINFORCEMENT,
    GuildServiceCode.REPAIR,
    GuildServiceCode.FORTIFICATION,
  ])).filter(job => job.waiting_for.city_id === city_id)
  for (const job of jobs) {
    let current = job
    if (job.params.service === GuildServiceCode.FORTIFICATION && !job.waiting_for.complete_at) {
      const bonuses = await AppService.getGuildBonuses({ player_id })
      const { duration } = PricingService.getDefenseCost({
        code: job.params.defense_code,
        count: job.params.count,
        city_wall_level: 0,
      })
      current = {
        ...job,
        waiting_for: {
          ...job.waiting_for,
          complete_at: arrived_at + Math.ceil(duration * bonuses.defense_duration) * 1000,
        },
      }
      await repository.guild.saveJob(current)
    }
    await evaluateGuildJobProgress(current, arrived_at)
  }
}

export async function guildAllowsReinforce({
  player_id,
  city_id,
}: {
  player_id: string
  city_id: string
}): Promise<boolean> {
  const jobs = await takenJobs(player_id, [ GuildServiceCode.PAID_REINFORCEMENT ])
  return jobs.some(job => job.waiting_for.city_id === city_id)
}

export async function guildAllowsEmptyTransport({
  player_id,
  destination,
}: {
  player_id: string
  destination: Coordinates
}): Promise<boolean> {
  const jobs = await takenJobs(player_id, [
    GuildServiceCode.TRANSPORT,
    GuildServiceCode.REPATRIATION,
  ])
  if (jobs.length === 0) {
    return false
  }
  const cell = await Factory.getRepository().cell.getCell({ coordinates: destination })
  return jobs.some(job => job.waiting_for.stage === 'pickup' && job.waiting_for.cell_id === cell.id)
}

export async function guildAttackFinished({
  player_id,
  target_city_id,
  winner,
  at,
}: {
  player_id: string
  target_city_id: string | null
  winner: BattleWinner
  at: number
}): Promise<void> {
  if (!target_city_id || winner !== BattleWinner.ATTACKER) {
    return
  }
  const jobs = await takenJobs(player_id, [ GuildServiceCode.COMMISSIONED_RAID ])
  const job = jobs.find(entry => entry.waiting_for.city_id === target_city_id)
  if (job) {
    await deliverJob({
      job,
      at,
      detail: 'Attaque victorieuse sur la cible.',
    })
  }
}

/** « Espionnage commandé »: the successful report is copied to the requester. */
export async function guildSpySucceeded({
  player_id,
  target_cell_id,
  entry,
  at,
}: {
  player_id: string
  target_cell_id: string
  entry: SpyReportEntry
  at: number
}): Promise<void> {
  const jobs = await takenJobs(player_id, [ GuildServiceCode.COMMISSIONED_SPY ])
  const job = jobs.find(candidate => candidate.waiting_for.cell_id === target_cell_id)
  if (!job) {
    return
  }
  await Factory.getRepository().report.createSpyReports([
    {
      ...entry,
      report: ReportEntity.create({
        ...entry.report,
        id: id(),
        player_id: job.requester_id,
        was_read: false,
      }),
    },
  ])
  await deliverJob({
    job,
    at,
    detail: 'Rapport d’espionnage copié.',
  })
}

/** « Expédition commandée »: resolved on the site; every fragment found is copied to the requester's Journal. */
export async function guildExpeditionResolved({
  player_id,
  site_id,
  fragment_ids,
  at,
}: {
  player_id: string
  site_id: string
  fragment_ids: string[]
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const jobs = await takenJobs(player_id, [ GuildServiceCode.COMMISSIONED_EXPEDITION ])
  const job = jobs.find(entry => entry.params.service === GuildServiceCode.COMMISSIONED_EXPEDITION && entry.params.site_id === site_id)
  if (!job) {
    return
  }
  let copied = 0
  for (const fragment_id of fragment_ids) {
    const fragment = await repository.journal.getFragment({
      player_id,
      fragment_id,
    })
    if (fragment && await repository.journal.addFragment({
      ...fragment,
      player_id: job.requester_id,
      acquired_at: at,
      read_at: null,
    })) {
      copied++
    }
  }
  await deliverJob({
    job,
    at,
    detail: copied > 0 ? `${copied} fragment(s) copié(s) dans votre Journal.` : 'Expédition menée, aucun fragment trouvé.',
  })
}

/** « Repérage »: the member explored the cell; the cells of the radius become known to the requester. */
export async function guildExploreArrived({
  player_id,
  destination,
  at,
}: {
  player_id: string
  destination: Coordinates
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const jobs = await takenJobs(player_id, [ GuildServiceCode.SCOUTING ])
  if (jobs.length === 0) {
    return
  }
  const cell = await repository.cell.getCell({ coordinates: destination })
  const job = jobs.find(entry => entry.waiting_for.cell_id === cell.id)
  if (job?.params.service !== GuildServiceCode.SCOUTING) {
    return
  }
  const radius = job.params.radius
  const cells = await repository.cell.getByBounds({
    min_x: destination.x - radius,
    max_x: destination.x + radius,
    min_y: destination.y - radius,
    max_y: destination.y + radius,
  })
  // Through the fog's reveal (slice 064): sightings, contacts and counters like any other reveal.
  await Factory.getFogPort().reveal({
    player_id: job.requester_id,
    cells: cells.map(entry => entry.coordinates),
    cell_ids: cells.map(entry => entry.id),
    at,
    source: 'guild',
    wreckage: WreckageSource.EXPLORATION,
  })
  await deliverJob({
    job,
    at,
    detail: `${cells.length} cases repérées.`,
  })
}

/**
 * After a defense: the losses are remembered 72 h for « Réparation » (human players only), and a Gardien's Atelier de
 * réparation restores (5 × level) % of them at once. Returns what was restored.
 */
export async function guildDefensesLost({
  player_id,
  city_id,
  lost,
  at,
}: {
  player_id: string
  city_id: string
  lost: Partial<Record<DefenseCode, number>>
  at: number
}): Promise<Partial<Record<DefenseCode, number>>> {
  const repository = Factory.getRepository()
  const membership = await repository.guild.getMembership(player_id)
  if (membership.system_controlled || Object.values(lost).every(count => !count)) {
    return {}
  }
  const window = scaleGameDurationMs(REPAIR_SERVICE_WINDOW_MS)
  await repository.guild.saveMembership({
    ...membership,
    state: {
      ...membership.state,
      defense_losses: [
        ...(membership.state.defense_losses ?? []).filter(entry => at - entry.at <= window),
        {
          city_id,
          at,
          lost,
        },
      ],
    },
  })
  if (membership.guild_code !== GuildCode.WARDENS) {
    return {}
  }
  const level = await repository.building.getLevel({
    city_id,
    code: BuildingCode.WARDENS_REPAIR,
  })
  if (level <= 0) {
    return {}
  }
  const restored: Partial<Record<DefenseCode, number>> = {}
  for (const [
    code,
    count,
  ] of Object.entries(lost) as [DefenseCode, number][]) {
    const back = Math.floor(count * REPAIR_RESTORE_PER_LEVEL * level)
    if (back > 0) {
      await repository.defense.addCount({
        player_id,
        city_id,
        code,
        count: back,
      })
      restored[code] = back
    }
  }
  return restored
}

/** The taken job whose goods this movement carries to the requester (`delivery` stage, slice 056 §5). */
async function deliveryJobOf({
  player_id,
  movement_id,
}: {
  player_id: string
  movement_id: string
}): Promise<GuildJob | null> {
  const jobs = await takenJobs(player_id, [
    GuildServiceCode.TRANSPORT,
    GuildServiceCode.REPATRIATION,
    GuildServiceCode.SALVAGE,
  ])
  return jobs.find(job => job.waiting_for.stage === 'delivery' && job.waiting_for.movement_id === movement_id) ?? null
}

/** Slice 068 §3.1: a guild delivery's cargo is the requester's escrow, so it can be neither halted nor redirected. */
export async function guildIsDelivery(args: { player_id: string, movement_id: string }): Promise<boolean> {
  return (await deliveryJobOf(args)) !== null
}

/**
 * Slice 068 §8.4: a guild delivery wiped out on the way fails its job as a missed deadline does: back to open, and
 * the deliverer receives the usual strike with the job-failure reports.
 */
export async function guildDeliveryLost({
  player_id,
  movement_id,
  at,
}: {
  player_id: string
  movement_id: string
  at: number
}): Promise<void> {
  const job = await deliveryJobOf({
    player_id,
    movement_id,
  })
  if (!job) {
    return
  }
  await reopenWithStrike({
    job,
    at,
    event: 'reopened',
  })
}
