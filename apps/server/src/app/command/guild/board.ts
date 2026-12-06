import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import { validateGuildParams } from '#app/command/guild/params'
import {
  NO_RESOURCE,
  closeWithRefund,
  deliverJob,
  getOwnCity,
  hasAny,
  notifyJob,
  reopenWithStrike,
  takeFromCity,
  writeGuildReport,
} from '#app/command/guild/shared'
import { BuildingCode } from '#core/building/constant/code'
import {
  DIRECT_GUILD_SERVICES,
  GuildCode,
  GuildServiceCode,
  isGuildCode,
  isGuildServiceCode,
  serviceGuild,
} from '#core/guild/constant/code'
import {
  LIBRARY_TRANSFER_LEVEL,
  TRANSFER_COOLDOWN_MS,
  TRANSFER_LEVEL_GAP,
} from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import { GuildService } from '#core/guild/service'
import type {
  GuildJob,
  GuildMembership,
} from '#core/guild/type'
import { BUILDING_MAX_LEVEL } from '#core/building/constant/max-level'
import { PricingService } from '#core/pricing/service'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { id } from '#shared/identification'
import { now } from '#shared/time'
import type { Coordinates } from '#core/world/value/coordinates'

/** `POST /guild/board/:guild_code/job` (§5): validates the service parameters and escrows the reward and goods. */
export async function postGuildJob({
  player_id,
  guild_code,
  service_code,
  params,
  reward,
  city_id,
}: {
  player_id: string
  guild_code: string
  service_code: string
  params: Record<string, unknown>
  reward: number
  city_id: string
}): Promise<GuildJob> {
  return runCommand('guild:job:post', async () => {
    if (!isGuildCode(guild_code)) {
      throw new Error(GuildError.UNKNOWN_GUILD)
    }
    if (!isGuildServiceCode(service_code)) {
      throw new Error(GuildError.UNKNOWN_SERVICE)
    }
    if (serviceGuild(service_code) !== guild_code) {
      throw new Error(GuildError.WRONG_GUILD)
    }
    const repository = Factory.getRepository()
    const requester = await repository.guild.getMembership(player_id)
    if (requester.system_controlled) {
      throw new Error(GuildError.SYSTEM_PLAYER)
    }
    GuildService.assertCanPost({
      open_jobs: await repository.guild.countJobs({
        requester_id: player_id,
        statuses: [ 'open' ],
      }),
    })
    const at = now()
    const validated = await validateGuildParams({
      service: service_code,
      raw: params ?? {},
      requester_id: player_id,
      faction_code: requester.faction_code,
      at,
    })
    const reward_water = Number(reward)
    if (!Number.isInteger(reward_water) || reward_water < validated.min_reward) {
      throw new Error(GuildError.REWARD_TOO_LOW)
    }
    const payer = await getOwnCity({
      player_id,
      city_id,
    })
    const held_city = validated.held_city_id && validated.held_city_id !== payer.id
      ? await getOwnCity({
        player_id,
        city_id: validated.held_city_id,
      })
      : payer
    await takeFromCity({
      city: payer,
      resource: {
        ...NO_RESOURCE,
        water: reward_water 
      },
    })
    if (hasAny(validated.held)) {
      await takeFromCity({
        city: held_city,
        resource: validated.held,
      })
    }
    const job: GuildJob = {
      id: id(),
      faction_code: requester.faction_code,
      guild_code,
      service_code,
      requester_id: player_id,
      taker_id: null,
      status: 'open',
      params: validated.params,
      reward_water,
      escrow: {
        ...validated.held,
        water: validated.held.water + reward_water,
      },
      // Held goods come back to where they were taken; the water reward follows them for one refund city.
      payer_city_id: held_city.id === payer.id ? payer.id : held_city.id,
      posted_at: at,
      taken_at: null,
      deadline_at: null,
      resolved_at: null,
      waiting_for: validated.waiting_for,
    }
    await repository.guild.createJob(job)
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'guild_jobs_posted',
    })
    notifyJob(job)
    return job
  })
}

/** Service requirements checked when a member takes a job (`guild:service-requirement`). */
async function assertServiceRequirement(job: GuildJob, taker_id: string, at: number): Promise<Partial<GuildJob['waiting_for']>> {
  const repository = Factory.getRepository()
  const levels = await repository.building.getMaxLevelsForPlayer({ player_id: taker_id })
  const params = job.params
  switch (params.service) {
  case GuildServiceCode.RAISE:
    if ((levels[BuildingCode.BUILDERS_WORKSHOP] ?? 0) < 1) {
      throw new Error(GuildError.SERVICE_REQUIREMENT)
    }
    return {}
  case GuildServiceCode.KNOWLEDGE_TRANSFER: {
    const taker = await repository.guild.getMembership(taker_id)
    const [
      taker_level,
      requester_level,
    ] = await Promise.all([
      repository.technology.getLevel({
        player_id: taker_id,
        code: params.technology_code,
      }),
      repository.technology.getLevel({
        player_id: job.requester_id,
        code: params.technology_code,
      }),
    ])
    const cooldown_over = (taker.state.transfer_used_at ?? 0) + scaleGameDurationMs(TRANSFER_COOLDOWN_MS) <= at
    if (taker_level < requester_level + TRANSFER_LEVEL_GAP || (levels[BuildingCode.SCHOLARS_LIBRARY] ?? 0) < LIBRARY_TRANSFER_LEVEL || !cooldown_over) {
      throw new Error(GuildError.SERVICE_REQUIREMENT)
    }
    return {}
  }
  case GuildServiceCode.RESEARCH_AGREEMENT:
    if ((levels[BuildingCode.SCHOLARS_LIBRARY] ?? 0) < 1) {
      throw new Error(GuildError.SERVICE_REQUIREMENT)
    }
    return {}
  case GuildServiceCode.CONVERSION: {
    const house_level = levels[BuildingCode.MERCHANTS_HOUSE] ?? 0
    if (house_level < 1) {
      throw new Error(GuildError.SERVICE_REQUIREMENT)
    }
    return {
      expected: {
        [params.to]: GuildService.convert({
          from: params.from,
          to: params.to,
          amount: params.amount,
          house_level,
        }),
      },
    }
  }
  default:
    return {}
  }
}

/** `POST /guild/job/:id/take` (§5): members of the job's guild only; the deadline starts. */
export async function takeGuildJob({
  player_id,
  job_id,
  city_id,
}: {
  player_id: string
  job_id: string
  /** The taker's city receiving the reward; their first city by default. */
  city_id?: string
}): Promise<GuildJob> {
  return runCommand('guild:job:take', async () => {
    const repository = Factory.getRepository()
    const at = now()
    const [
      job,
      membership,
      taken_jobs,
    ] = await Promise.all([
      repository.guild.getJob(job_id),
      repository.guild.getMembership(player_id),
      repository.guild.countJobs({
        taker_id: player_id,
        statuses: [ 'taken' ],
      }),
    ])
    GuildService.assertCanTake({
      job,
      membership,
      taken_jobs,
      at,
    })
    if (city_id) {
      await getOwnCity({
        player_id,
        city_id,
      })
    }
    const extra = await assertServiceRequirement(job, player_id, at)
    const taken_job = GuildService.take(job, player_id, at)
    const taken: GuildJob = {
      ...taken_job,
      waiting_for: {
        ...taken_job.waiting_for,
        ...extra,
        ...(city_id ? { payout_city_id: city_id } : {}),
      },
    }
    await repository.guild.saveJob(taken)
    await revealJobTarget(taken, player_id, at)
    await writeGuildReport({
      player_id: job.requester_id,
      job: taken,
      event: 'taken',
      role: 'requester',
      at,
    })
    notifyJob(taken)
    return taken
  })
}

/** Services whose target cell the taker must reach: taking the job maps it for them (slice 064). */
const TARGET_CELL_SERVICES: GuildServiceCode[] = [
  GuildServiceCode.COMMISSIONED_RAID,
  GuildServiceCode.COMMISSIONED_SPY,
  GuildServiceCode.SALVAGE,
  GuildServiceCode.SCOUTING,
  GuildServiceCode.COMMISSIONED_EXPEDITION,
]

async function revealJobTarget(job: GuildJob, taker_id: string, at: number): Promise<void> {
  if (!TARGET_CELL_SERVICES.includes(job.service_code)) {
    return
  }
  const params = job.params
  let target: Coordinates | null = null
  if (params.service === GuildServiceCode.COMMISSIONED_EXPEDITION || params.service === GuildServiceCode.SCOUTING) {
    target = params.coordinates
  } else if (params.service === GuildServiceCode.COMMISSIONED_SPY) {
    target = params.target
  } else if (params.service === GuildServiceCode.SALVAGE) {
    target = params.cell
  } else if (job.waiting_for.cell_id) {
    target = (await Factory.getRepository().cell.getById(job.waiting_for.cell_id)).coordinates
  }
  if (target) {
    await Factory.getFogPort().reveal({
      player_id: taker_id,
      cells: [ target ],
      at,
      source: 'guild',
    })
  }
}

/** `POST /guild/job/:id/abandon`: the taker gives the job back before the deadline, with a strike. */
export async function abandonGuildJob({
  player_id,
  job_id,
}: {
  player_id: string
  job_id: string
}): Promise<GuildJob> {
  return runCommand('guild:job:abandon', async () => {
    const job = await Factory.getRepository().guild.getJob(job_id)
    if (job.status !== 'taken') {
      throw new Error(GuildError.JOB_NOT_TAKEN)
    }
    if (job.taker_id !== player_id) {
      throw new Error(GuildError.NOT_TAKER)
    }
    return reopenWithStrike({
      job,
      at: now(),
      event: 'abandoned',
    })
  })
}

/** `POST /guild/job/:id/cancel`: the requester cancels an open job, escrow refunded in full. */
export async function cancelGuildJob({
  player_id,
  job_id,
}: {
  player_id: string
  job_id: string
}): Promise<GuildJob> {
  return runCommand('guild:job:cancel', async () => {
    const job = await Factory.getRepository().guild.getJob(job_id)
    if (job.requester_id !== player_id) {
      throw new Error(GuildError.NOT_REQUESTER)
    }
    if (job.status !== 'open') {
      throw new Error(GuildError.JOB_NOT_OPEN)
    }
    return closeWithRefund({
      job,
      status: 'cancelled',
      at: now(),
    })
  })
}

/** `POST /guild/job/:id/deliver` (§6): services delivered by a direct action of the taker. */
export async function deliverGuildJob({
  player_id,
  job_id,
}: {
  player_id: string
  job_id: string
}): Promise<GuildJob> {
  return runCommand('guild:job:deliver', async () => {
    const repository = Factory.getRepository()
    const job = await repository.guild.getJob(job_id)
    if (job.status !== 'taken') {
      throw new Error(GuildError.JOB_NOT_TAKEN)
    }
    if (job.taker_id !== player_id) {
      throw new Error(GuildError.NOT_TAKER)
    }
    if (!DIRECT_GUILD_SERVICES.has(job.service_code)) {
      throw new Error(GuildError.NOT_DIRECT)
    }
    const at = now()
    const params = job.params
    const taker = await repository.guild.getMembership(player_id)
    const levels = await repository.building.getMaxLevelsForPlayer({ player_id })

    if (params.service === GuildServiceCode.KNOWLEDGE_TRANSFER) {
      await assertServiceRequirement(job, player_id, at)
      const technology = await repository.technology.get({
        player_id: job.requester_id,
        code: params.technology_code,
      })
      await repository.technology.updateOne(technology.finishResearch())
      await repository.guild.saveMembership({
        ...taker,
        state: {
          ...taker.state,
          transfer_used_at: at,
        },
      })
      return deliverJob({
        job,
        at,
        detail: `Niveau ${technology.level + 1} transmis.`,
      })
    }

    if (params.service === GuildServiceCode.RESEARCH_AGREEMENT) {
      const percent = (levels[BuildingCode.SCHOLARS_LIBRARY] ?? 0) * 2
      if (percent <= 0) {
        throw new Error(GuildError.SERVICE_REQUIREMENT)
      }
      const requester = await repository.guild.getMembership(job.requester_id)
      if ((requester.state.research_agreement?.until ?? 0) > at) {
        throw new Error(GuildError.SERVICE_REQUIREMENT)
      }
      const until = at + scaleGameDurationMs(params.days * 24 * 60 * 60 * 1000)
      await repository.guild.saveMembership({
        ...requester,
        state: {
          ...requester.state,
          research_agreement: {
            percent,
            until,
          },
        },
      })
      return deliverJob({
        job,
        at,
        detail: `Recherches à −${percent} % pendant ${params.days} jours.`,
      })
    }

    if (params.service === GuildServiceCode.RAISE) {
      await raiseBuilding({
        raiser: taker,
        workshop_level: levels[BuildingCode.BUILDERS_WORKSHOP] ?? 0,
        city_id: params.city_id,
        building_code: params.building_code,
        at,
        paid: true,
      })
      return deliverJob({
        job,
        at,
        detail: 'Bâtiment surélevé d’un niveau.',
      })
    }

    throw new Error(GuildError.NOT_DIRECT)
  })
}

/**
 * « Surélévation » (§3 Atelier d'architecture): one level above the building's maximum, at most one raised building
 * per Atelier level in the city; the raiser's Atelier is busy for the level's build time. `paid` when the cost was
 * escrowed by a job, otherwise the city's owner pays 3 × the last level now.
 */
export async function raiseBuilding({
  raiser,
  workshop_level,
  city_id,
  building_code,
  at,
  paid,
}: {
  raiser: GuildMembership
  workshop_level: number
  city_id: string
  building_code: BuildingCode
  at: number
  paid: boolean
}): Promise<void> {
  const repository = Factory.getRepository()
  // Slice 074: the Agrandissement is never raised, a raised level would add 50 levels to the cap for free.
  if (building_code === BuildingCode.CITY_EXTENSION) {
    throw new Error(GuildError.INVALID_PARAMS)
  }
  if (raiser.guild_code !== GuildCode.BUILDERS) {
    throw new Error(GuildError.NOT_MEMBER)
  }
  if (workshop_level < 1) {
    throw new Error(GuildError.BUILDING_REQUIRED)
  }
  if ((raiser.state.raise_busy_until ?? 0) > at) {
    throw new Error(GuildError.ON_COOLDOWN)
  }
  const raised = await repository.guild.listRaisedCodes(city_id)
  if (raised.includes(building_code)) {
    throw new Error(GuildError.ALREADY_RAISED)
  }
  if (raised.length >= workshop_level) {
    throw new Error(GuildError.RAISE_LIMIT)
  }
  const building = await repository.building.get({
    city_id,
    code: building_code,
  })
  const max = BUILDING_MAX_LEVEL[building_code]
  if ((max !== undefined && building.level < max) || building.level < 1) {
    throw new Error(GuildError.NOT_AT_MAX)
  }
  const cost = PricingService.getBuildingLevelCost({
    code: building_code,
    level: building.level,
    architecture_level: 0,
  })
  if (!paid) {
    const city = await getOwnCity({
      player_id: raiser.player_id,
      city_id,
    })
    await takeFromCity({
      city,
      resource: {
        plastic: cost.resource.plastic * 3,
        mushroom: cost.resource.mushroom * 3,
        plasma: cost.resource.plasma * 3,
        water: 0,
      },
    })
  }
  await repository.building.updateOne(building.finishUpgrade())
  await repository.guild.setRaised({
    city_id,
    code: building_code,
  })
  const next = PricingService.getBuildingLevelCost({
    code: building_code,
    level: building.level + 1,
    architecture_level: 0,
  })
  await repository.guild.saveMembership({
    ...raiser,
    state: {
      ...raiser.state,
      raise_busy_until: at + next.duration * 1000,
    },
  })
}
