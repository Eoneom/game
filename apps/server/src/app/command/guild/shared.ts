import { Factory } from '#adapter/factory'
import {
  GUILD_CONTENT, guildName 
} from '#content/guilds/index'
import { CityError } from '#core/city/error'
import type { CityEntity } from '#core/city/entity'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { GuildError } from '#core/guild/error'
import type {
  GuildReportEvent,
  ReportGuildMetadata,
} from '#core/guild/report'
import { GuildService } from '#core/guild/service'
import type {
  GuildJob,
  GuildMembership,
} from '#core/guild/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

export const NO_RESOURCE: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

export const hasAny = (resource: Partial<Resource>): boolean => (resource.plastic ?? 0) + (resource.mushroom ?? 0) + (resource.plasma ?? 0) + (resource.water ?? 0) > 0

export const fullResource = (resource: Partial<Resource>): Resource => ({
  plastic: resource.plastic ?? 0,
  mushroom: resource.mushroom ?? 0,
  plasma: resource.plasma ?? 0,
  water: resource.water ?? 0,
})

/** The player's own city, or `city:not-owner`. */
export async function getOwnCity({
  player_id,
  city_id,
}: {
  player_id: string
  city_id: string
}): Promise<CityEntity> {
  const city = await Factory.getRepository().city.get(city_id)
  if (!city.isOwnedBy(player_id)) {
    throw new Error(CityError.NOT_OWNER)
  }
  return city
}

/** Takes `resource` from the city's stock; a missing amount is `guild:not-enough-water` when only water is asked. */
export async function takeFromCity({
  city,
  resource,
}: {
  city: CityEntity
  resource: Resource
}): Promise<void> {
  const repository = Factory.getRepository()
  const stock = await repository.resource_stock.getByCellId({ cell_id: city.cell_id })
  const water_only = resource.plastic + resource.mushroom + resource.plasma === 0
  try {
    await repository.resource_stock.updateOne(stock.purchase({ resource }))
  } catch (err) {
    if (water_only && (err as Error).message === CityError.NOT_ENOUGH_RESOURCES) {
      throw new Error(GuildError.NOT_ENOUGH_WATER, { cause: err })
    }
    throw err
  }
}

/** Gives `resource` to a city's stock (refunds and payouts are never capped by warehouses, like exchange escrows). */
export async function giveToCity({
  city_id,
  resource,
}: {
  city_id: string
  resource: Resource
}): Promise<void> {
  if (!hasAny(resource)) {
    return
  }
  const repository = Factory.getRepository()
  const city = await repository.city.get(city_id)
  const stock = await repository.resource_stock.getByCellId({ cell_id: city.cell_id })
  await repository.resource_stock.updateOne(stock.refund({ resource }))
}

/** A city the player still owns: `preferred` when it is theirs, their first city otherwise (`null` without city). */
async function payoutCity(player_id: string, preferred: string | null | undefined): Promise<CityEntity | null> {
  const repository = Factory.getRepository()
  const cities = await repository.city.list({ player_id })
  return cities.find(city => city.id === preferred) ?? cities[0] ?? null
}

async function cityCoordinates(city_id: string | null | undefined): Promise<Coordinates> {
  if (!city_id) {
    return {
      x: 0,
      y: 0 
    }
  }
  try {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    const cell = await repository.cell.getById(city.cell_id)
    return cell.coordinates
  } catch {
    return {
      x: 0,
      y: 0 
    }
  }
}

function serviceName(job: Pick<GuildJob, 'service_code'>): string {
  return GUILD_CONTENT.rules.services[job.service_code].name
}

/** One `guild` report for `player_id` about `job` (or a boost fade when `job` is null). */
export async function writeGuildReport({
  player_id,
  job,
  event,
  role,
  at,
  extra = {},
  membership,
}: {
  player_id: string
  job: GuildJob | null
  event: GuildReportEvent
  role: ReportGuildMetadata['role']
  at: number
  extra?: Partial<ReportGuildMetadata>
  /** Fade reports: the member whose boost ended. */
  membership?: GuildMembership
}): Promise<void> {
  const repository = Factory.getRepository()
  const guild_code = job?.guild_code ?? membership?.guild_code
  if (!guild_code) {
    return
  }
  const faction_code = job?.faction_code ?? membership?.faction_code
  const coordinates = await cityCoordinates(job?.payer_city_id ?? null)
  const other_id = job ? (role === 'requester' ? job.taker_id : job.requester_id) : null
  const other = other_id ? await repository.player.get(other_id).catch(() => null) : null
  const metadata: ReportGuildMetadata = {
    event,
    role,
    guild_code,
    guild_name: faction_code ? guildName(faction_code, guild_code) : GUILD_CONTENT.rules.guilds[guild_code].neutral_name,
    ...(job
      ? {
        service_code: job.service_code,
        service_name: serviceName(job),
      }
      : {}),
    other_player: other ? {
      id: other.id,
      name: other.name 
    } : null,
    ...extra,
  }
  await repository.report.createGuildReport({
    report: ReportEntity.create({
      id: id(),
      type: ReportType.GUILD,
      was_read: false,
      player_id,
      troops: [],
      recorded_at: at,
      origin: coordinates,
      destination: coordinates,
    }),
    job_id: job?.id ?? null,
    metadata,
  })
}

/** `guild:job-updated` to both sides and `guild:board-updated` for the board, once the transaction commits. */
export function notifyJob(job: GuildJob): void {
  const player_ids = [
    job.requester_id,
    ...(job.taker_id ? [ job.taker_id ] : []) 
  ]
  Factory.afterCommit(() => {
    const bus = Factory.getEventBus()
    bus.emit(AppEvent.GuildJobUpdated, {
      player_ids,
      job_id: job.id,
      status: job.status,
    })
    bus.emit(AppEvent.GuildBoardUpdated, {
      faction_code: job.faction_code,
      guild_code: job.guild_code,
    })
  })
}

export function notifyBoost(membership: Pick<GuildMembership, 'player_id' | 'boost_steps'>): void {
  Factory.afterCommit(() => {
    Factory.getEventBus().emit(AppEvent.GuildBoostChanged, {
      player_id: membership.player_id,
      boost_steps: membership.boost_steps,
    })
  })
}

/** The escrow back to the payer city (the water reward and any held resources). */
async function refundEscrow(job: GuildJob): Promise<void> {
  await giveToCity({
    city_id: job.payer_city_id,
    resource: job.escrow,
  }).catch(async () => {
    // The payer city was lost: refund to the requester's first city.
    const city = await payoutCity(job.requester_id, null)
    if (city) {
      await giveToCity({
        city_id: city.id,
        resource: job.escrow,
      })
    }
  })
}

/** Closes an open (or failed-in-transit) job with its escrow refunded: `cancelled`, `expired` or `failed`. */
export async function closeWithRefund({
  job,
  status,
  at,
  refund = true,
}: {
  job: GuildJob
  status: 'cancelled' | 'expired' | 'failed'
  at: number
  /** `false` when the held resources are gone (a convoy lost in battle): only the water reward comes back. */
  refund?: boolean
}): Promise<GuildJob> {
  const closed: GuildJob = {
    ...job,
    status,
    resolved_at: at,
  }
  const refunded = refund ? job.escrow : {
    ...NO_RESOURCE,
    water: job.reward_water 
  }
  await refundEscrow({
    ...job,
    escrow: refunded,
  })
  await Factory.getRepository().guild.saveJob(closed)
  await writeGuildReport({
    player_id: job.requester_id,
    job: closed,
    event: status,
    role: 'requester',
    at,
    extra: { refund: refunded },
  })
  if (status === 'failed' && job.taker_id) {
    await writeGuildReport({
      player_id: job.taker_id,
      job: closed,
      event: 'failed',
      role: 'taker',
      at,
    })
  }
  notifyJob(closed)
  return closed
}

/** Missed deadline or abandon: back to `open`, a strike for the taker (§5). */
export async function reopenWithStrike({
  job,
  at,
  event,
}: {
  job: GuildJob
  at: number
  event: 'reopened' | 'abandoned'
}): Promise<GuildJob> {
  const repository = Factory.getRepository()
  const taker_id = job.taker_id
  const reopened = GuildService.reopen(job)
  await repository.guild.saveJob(reopened)
  if (taker_id) {
    const taker = await repository.guild.getMembership(taker_id)
    await repository.guild.saveMembership({
      ...taker,
      strikes: GuildService.addStrike(taker.strikes, at),
      state: {
        ...taker.state,
        failed: taker.state.failed + 1,
      },
    })
    const requester = await repository.guild.getMembership(job.requester_id)
    await repository.guild.saveMembership({
      ...requester,
      state: {
        ...requester.state,
        requested_failed: requester.state.requested_failed + 1,
      },
    })
    await writeGuildReport({
      player_id: taker_id,
      job,
      event,
      role: 'taker',
      at,
      extra: { strike: true },
    })
    await writeGuildReport({
      player_id: job.requester_id,
      job,
      event,
      role: 'requester',
      at,
    })
  }
  notifyJob({
    ...reopened,
    taker_id,
  })
  return reopened
}

/**
 * The completion trigger fired (§5 « delivered »): the reward minus the 5 % tax goes to the taker's chosen city, the
 * held resources stay spent, both records move and both sides get a report.
 */
export async function deliverJob({
  job,
  at,
  detail,
}: {
  job: GuildJob
  at: number
  detail: string
}): Promise<GuildJob> {
  const repository = Factory.getRepository()
  if (job.status !== 'taken' || !job.taker_id) {
    throw new Error(GuildError.JOB_NOT_TAKEN)
  }
  const {
    paid, tax 
  } = GuildService.payout(job.reward_water)
  const city = await payoutCity(job.taker_id, job.waiting_for.payout_city_id)
  if (city) {
    await giveToCity({
      city_id: city.id,
      resource: {
        ...NO_RESOURCE,
        water: paid 
      },
    })
  }
  const delivered: GuildJob = {
    ...job,
    status: 'delivered',
    resolved_at: at,
  }
  await repository.guild.saveJob(delivered)
  const [
    taker,
    requester,
  ] = await Promise.all([
    repository.guild.getMembership(job.taker_id),
    repository.guild.getMembership(job.requester_id),
  ])
  await repository.guild.saveMembership({
    ...taker,
    state: {
      ...taker.state,
      delivered: taker.state.delivered + 1,
    },
  })
  await repository.guild.saveMembership({
    ...requester,
    state: {
      ...requester.state,
      requested_delivered: requester.state.requested_delivered + 1,
    },
  })
  await Factory.getObjectiveRecorder().count({
    player_id: job.taker_id,
    counter: 'guild_jobs_delivered',
  })
  await writeGuildReport({
    player_id: job.taker_id,
    job: delivered,
    event: 'delivered',
    role: 'taker',
    at,
    extra: {
      water: paid,
      tax,
      detail,
    },
  })
  await writeGuildReport({
    player_id: job.requester_id,
    job: delivered,
    event: 'delivered',
    role: 'requester',
    at,
    extra: { detail },
  })
  notifyJob(delivered)
  return delivered
}
