import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import {
  closeWithRefund,
  notifyJob,
} from '#app/command/guild/shared'
import { GuildError } from '#core/guild/error'
import type { GuildJob } from '#core/guild/type'
import { now } from '#shared/time'

/** Admin (§6): the player may join again at once. */
export async function adminResetGuildCooldown({ player_id }: { player_id: string }): Promise<void> {
  return runCommand('admin:guild:reset-cooldown', async () => {
    const repository = Factory.getRepository()
    const membership = await repository.guild.getMembership(player_id)
    await repository.guild.saveMembership({
      ...membership,
      left_at: null,
    })
  })
}

/** Admin: strikes and the ban they caused are forgotten. */
export async function adminClearGuildStrikes({ player_id }: { player_id: string }): Promise<void> {
  return runCommand('admin:guild:clear-strikes', async () => {
    const repository = Factory.getRepository()
    const membership = await repository.guild.getMembership(player_id)
    await repository.guild.saveMembership({
      ...membership,
      strikes: {
        at: [],
        ban_until: null,
      },
    })
  })
}

/**
 * Admin: `fail` closes an open or taken job as failed without strike (water reward back to the requester, held goods
 * too); `refund` closes it as cancelled with the full escrow back.
 */
export async function adminResolveGuildJob({
  job_id,
  action,
}: {
  job_id: string
  action: 'fail' | 'refund'
}): Promise<GuildJob> {
  return runCommand('admin:guild:resolve-job', async () => {
    const job = await Factory.getRepository().guild.getJob(job_id)
    if (job.status !== 'open' && job.status !== 'taken') {
      throw new Error(GuildError.JOB_NOT_OPEN)
    }
    const closed = await closeWithRefund({
      job,
      status: action === 'fail' ? 'failed' : 'cancelled',
      at: now(),
    })
    notifyJob(closed)
    return closed
  })
}
