import { Factory } from '#adapter/factory'
import { awakenCopy } from '#app/command/relic/apply-effects'
import {
  acquireCopy,
  clearCopyActivity,
  disperseCopy,
} from '#app/command/relic/shared'
import { runCommand } from '#command/run'
import { RelicError } from '#core/relic/error'
import type { RelicCopyRecord } from '#core/relic/type'

const lockCopy = async (copy_id: string): Promise<RelicCopyRecord> => {
  const copy = await Factory.getRepository().relic.getForUpdate(copy_id)
  if (!copy) {
    throw new Error(RelicError.NOT_FOUND)
  }
  return copy
}

const logger = () => Factory.getLogger('app:command:relic:admin')

/** `POST /admin/relics/:copy_id/release`: disperses the copy (back to `unclaimed`). */
export async function adminReleaseRelic({
  copy_id,
  at,
}: { copy_id: string, at: number }): Promise<RelicCopyRecord> {
  return runCommand('relic:admin-release', async () => {
    const copy = await lockCopy(copy_id)
    if (copy.state === 'unclaimed') {
      return copy
    }
    logger().info('admin release', { copy_id })
    return disperseCopy({
      copy,
      reason: 'admin',
      at,
    })
  })
}

/** `POST /admin/relics/:copy_id/assign { city_id }`: an unclaimed copy to that city's owner, limits ignored, logged. */
export async function adminAssignRelic({
  copy_id,
  city_id,
  at,
}: { copy_id: string, city_id: string, at: number }): Promise<RelicCopyRecord> {
  return runCommand('relic:admin-assign', async () => {
    const copy = await lockCopy(copy_id)
    if (copy.state !== 'unclaimed') {
      throw new Error(RelicError.NOT_UNCLAIMED)
    }
    const city = await Factory.getRepository().city.get(city_id)
    logger().info('admin assign (limits ignored)', {
      copy_id,
      city_id,
      player_id: city.player_id,
    })
    return acquireCopy({
      copy,
      player_id: city.player_id,
      city_id,
      via: 'admin',
      at,
    })
  })
}

/** `POST /admin/relics/:copy_id/reset`: cooldowns cleared, running effects and study ended (world timers re-check on their own). */
export async function adminResetRelic({ copy_id }: { copy_id: string }): Promise<RelicCopyRecord> {
  return runCommand('relic:admin-reset', async () => {
    const copy = await lockCopy(copy_id)
    await clearCopyActivity(copy)
    const reset: RelicCopyRecord = {
      ...copy,
      cooldowns: {},
      last_transfer_at: null,
    }
    await Factory.getRepository().relic.update(reset)
    logger().info('admin reset', { copy_id })
    return reset
  })
}

/** `POST /admin/relics/:copy_id/awaken`: `dormant = false`. */
export async function adminAwakenRelic({
  copy_id,
  at,
}: { copy_id: string, at: number }): Promise<RelicCopyRecord> {
  return runCommand('relic:admin-awaken', async () => {
    const copy = await lockCopy(copy_id)
    if (!copy.dormant) {
      return copy
    }
    logger().info('admin awaken', { copy_id })
    return awakenCopy({
      copy,
      by: 'admin',
      at,
    })
  })
}
