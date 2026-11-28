import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { putExclusivesToSleep } from '#app/command/guild/dormancy'
import {
  NO_RESOURCE,
  getOwnCity,
  notifyBoost,
  takeFromCity,
} from '#app/command/guild/shared'
import { GuildError } from '#core/guild/error'
import { GuildService } from '#core/guild/service'
import type { GuildMembership } from '#core/guild/type'
import { now } from '#shared/time'

/** `POST /guild/join` (§1): any human player without a guild whose cooldown is over. */
export async function joinGuild({
  player_id,
  guild_code,
}: {
  player_id: string
  guild_code: string
}): Promise<GuildMembership> {
  return runCommand('guild:join', async () => {
    GuildService.assertGuildCode(guild_code)
    const repository = Factory.getRepository()
    const membership = await repository.guild.getMembership(player_id)
    const joined = GuildService.join(membership, guild_code, now())
    await repository.guild.saveMembership(joined)
    notifyBoost(joined)
    return joined
  })
}

/**
 * `POST /guild/leave` (§1): refused while holding a taken job; ends the boost, counts a change (the next join waits
 * 3 days × changes) and puts the guild's exclusives to sleep. Jobs posted as a requester stay open.
 */
export async function leaveGuild({ player_id }: { player_id: string }): Promise<GuildMembership> {
  return runCommand('guild:leave', async () => {
    const repository = Factory.getRepository()
    const membership = await repository.guild.getMembership(player_id)
    const taken = await repository.guild.countJobs({
      taker_id: player_id,
      statuses: [ 'taken' ],
    })
    const left = GuildService.leave(membership, taken, now())
    await repository.guild.saveMembership(left)
    if (membership.guild_code) {
      await putExclusivesToSleep({
        player_id,
        guild_code: membership.guild_code,
      })
    }
    notifyBoost(left)
    return left
  })
}

/** `POST /guild/boost` (§4): buys steps of the member's boost with water from one of their cities. */
export async function buyGuildBoost({
  player_id,
  steps,
  city_id,
}: {
  player_id: string
  steps: number
  city_id: string
}): Promise<GuildMembership> {
  return runCommand('guild:boost', async () => {
    const repository = Factory.getRepository()
    const membership = await repository.guild.getMembership(player_id)
    if (membership.guild_code === null) {
      throw new Error(GuildError.NOT_MEMBER)
    }
    const cost = GuildService.boostCost(membership.boost_steps, steps)
    const city = await getOwnCity({
      player_id,
      city_id,
    })
    await takeFromCity({
      city,
      resource: {
        ...NO_RESOURCE,
        water: cost 
      },
    })
    const boosted = {
      ...membership,
      boost_steps: membership.boost_steps + steps,
    }
    await repository.guild.saveMembership(boosted)
    notifyBoost(boosted)
    return boosted
  })
}
