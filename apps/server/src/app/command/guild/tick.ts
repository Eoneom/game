import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import {
  closeWithRefund,
  deliverJob,
  notifyBoost,
  reopenWithStrike,
  writeGuildReport,
} from '#app/command/guild/shared'
import { DefenseCode } from '#core/defense/constant/code'
import { GuildServiceCode } from '#core/guild/constant/code'
import {
  GUILD_JOB_EXPIRY_MS,
  REPAIR_SERVICE_RESTORE,
  REPAIR_SERVICE_STAY_MS,
} from '#core/guild/constant/rules'
import type { GuildJob } from '#core/guild/type'
import { troop_characteristics } from '#core/troop/constant/characteristic'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopCode } from '#core/troop/constant/code'
import type { TroopEntity } from '#core/troop/entity'
import { scaleGameDurationMs } from '#shared/game-time-scale'

const HOUR_MS = 60 * 60 * 1000

/** Combat power of stationed troops for « Renfort à gages »: Σ (attack + defense) × count of combat units. */
const combatPower = (troops: Pick<TroopEntity, 'code' | 'count'>[]): number => troops.reduce((sum, troop) => {
  const characteristic = troop_characteristics[troop.code]
  return characteristic.combat_role === CombatRole.COMBAT
    ? sum + (characteristic.attack_capacity + characteristic.defense_capacity) * troop.count
    : sum
}, 0)

const STAY_SERVICES = new Set<GuildServiceCode>([
  GuildServiceCode.ASSISTED_BUILD,
  GuildServiceCode.PAID_REINFORCEMENT,
  GuildServiceCode.REPAIR,
])

/** Whether the taker's troops standing in the job's city meet the service, and for how long they must stay. */
function stayRule(job: GuildJob, troops: TroopEntity[]): { present: boolean, duration_ms: number } {
  const params = job.params
  switch (params.service) {
  case GuildServiceCode.ASSISTED_BUILD:
    return {
      present: (troops.find(troop => troop.code === TroopCode.BUILDERS_ENGINEER)?.count ?? 0) >= params.engineers,
      duration_ms: scaleGameDurationMs(params.hours * HOUR_MS),
    }
  case GuildServiceCode.PAID_REINFORCEMENT:
    return {
      present: combatPower(troops) >= params.min_power,
      duration_ms: scaleGameDurationMs(params.hours * HOUR_MS),
    }
  case GuildServiceCode.REPAIR:
    return {
      present: troops.some(troop => troop.count > 0),
      duration_ms: scaleGameDurationMs(REPAIR_SERVICE_STAY_MS),
    }
  default:
    return {
      present: false,
      duration_ms: Infinity,
    }
  }
}

/**
 * Stay services (« Chantier assisté », « Renfort à gages », « Réparation »): the stay starts when the taker's troops
 * meet the service in the city and restarts if they fall short; « Fortification » finishes at `complete_at`.
 */
export async function evaluateGuildJobProgress(job: GuildJob, at: number): Promise<void> {
  const repository = Factory.getRepository()
  if (job.status !== 'taken' || !job.taker_id) {
    return
  }
  const params = job.params

  if (params.service === GuildServiceCode.FORTIFICATION) {
    if (job.waiting_for.complete_at && job.waiting_for.complete_at <= at) {
      const city = await repository.city.get(params.city_id)
      await repository.defense.addCount({
        player_id: city.player_id,
        city_id: city.id,
        code: params.defense_code,
        count: params.count,
      })
      await deliverJob({
        job,
        at,
        detail: `${params.count} défense(s) bâtie(s).`,
      })
    }
    return
  }

  if (!STAY_SERVICES.has(job.service_code) || !job.waiting_for.cell_id) {
    return
  }
  const troops = (await repository.troop.listInCell({
    cell_id: job.waiting_for.cell_id,
    player_id: job.taker_id,
  })).filter(troop => troop.movement_id === null)
  const {
    present, duration_ms 
  } = stayRule(job, troops)
  const since = job.waiting_for.stay_since ?? null

  if (!present) {
    if (since !== null) {
      await repository.guild.saveJob({
        ...job,
        waiting_for: {
          ...job.waiting_for,
          stay_since: null,
        },
      })
    }
    return
  }
  if (since === null) {
    await repository.guild.saveJob({
      ...job,
      waiting_for: {
        ...job.waiting_for,
        stay_since: at,
      },
    })
    return
  }
  if (at - since < duration_ms) {
    return
  }

  let detail = 'Les troupes sont restées le temps convenu.'
  if (params.service === GuildServiceCode.REPAIR) {
    const city = await repository.city.get(params.city_id)
    const restored: string[] = []
    for (const [
      code,
      count,
    ] of Object.entries(params.lost) as [DefenseCode, number][]) {
      const back = Math.floor(count * REPAIR_SERVICE_RESTORE)
      if (back > 0) {
        await repository.defense.addCount({
          player_id: city.player_id,
          city_id: city.id,
          code,
          count: back,
        })
        restored.push(`${back}`)
      }
    }
    detail = restored.length > 0 ? 'Une partie des défenses perdues est remise sur pied.' : 'Rien à remettre sur pied.'
  }
  await deliverJob({
    job,
    at,
    detail,
  })
}

/** `guild.tick`: missed deadlines (back to open with a strike), 7-day expiries (refund) and stay services. */
export async function tickGuilds({ at }: { at: number }): Promise<void> {
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:guild:tick')
  const due = await repository.guild.listDue({
    at,
    expired_before: at - scaleGameDurationMs(GUILD_JOB_EXPIRY_MS),
  })
  for (const entry of due) {
    try {
      await runCommand('guild:job:due', async () => {
        const job = await repository.guild.getJob(entry.id)
        if (job.status === 'taken' && job.deadline_at !== null && job.deadline_at <= at) {
          // Goods already on their way to the requester: the delivery is waited for.
          if (job.waiting_for.stage === 'delivery') {
            return
          }
          await reopenWithStrike({
            job,
            at,
            event: 'reopened',
          })
        } else if (job.status === 'open' && job.posted_at <= at - scaleGameDurationMs(GUILD_JOB_EXPIRY_MS)) {
          await closeWithRefund({
            job,
            status: 'expired',
            at,
          })
        }
      })
    } catch (err) {
      logger.error('guild due job failed', {
        job_id: entry.id,
        err,
      })
    }
  }

  const taken = await repository.guild.listJobs({
    statuses: [ 'taken' ],
    service_codes: [
      ...STAY_SERVICES,
      GuildServiceCode.FORTIFICATION,
    ],
  })
  for (const entry of taken) {
    try {
      await runCommand('guild:job:progress', async () => {
        await evaluateGuildJobProgress(await repository.guild.getJob(entry.id), at)
      })
    } catch (err) {
      logger.error('guild job progress failed', {
        job_id: entry.id,
        err,
      })
    }
  }
}

/** `guild.boost-fade` (§4): every boost loses one step at 04:00 Europe/Paris; a boost reaching zero is reported. */
export async function fadeGuildBoosts({ at }: { at: number }): Promise<number> {
  return runCommand('guild:boost-fade', async () => {
    const repository = Factory.getRepository()
    const faded = await repository.guild.fadeBoosts()
    for (const entry of faded) {
      notifyBoost(entry)
      if (entry.boost_steps === 0) {
        const membership = await repository.guild.getMembership(entry.player_id)
        await writeGuildReport({
          player_id: entry.player_id,
          job: null,
          event: 'boost_faded',
          role: 'member',
          at,
          membership,
        })
      }
    }
    return faded.length
  })
}
