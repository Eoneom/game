import {
  afterEach, beforeEach, describe, expect, it, vi 
} from 'vitest'
import {
  abandonGuildJob,
  cancelGuildJob,
  postGuildJob,
  takeGuildJob,
} from '#app/command/guild/board'
import {
  buyGuildBoost,
  joinGuild,
  leaveGuild,
} from '#app/command/guild/membership'
import { tickGuilds } from '#app/command/guild/tick'
import { guildTransportArrived } from '#app/command/guild/trigger'
import { GuildWorld } from '#app/test-support/guild-world'
import {
  GuildCode, GuildServiceCode 
} from '#core/guild/constant/code'
import { GuildError } from '#core/guild/error'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementEntity } from '#core/troop/movement/entity'
import * as time from '#shared/time'

const HOUR = 60 * 60 * 1000

describe('guild board (slice 056 §5)', () => {
  let world: GuildWorld
  let requester_id: string
  let member_id: string
  let clock = 1_000_000

  const requesterCity = () => [ ...world.cities.values() ].find(city => city.player_id === requester_id)!
  const memberCity = () => [ ...world.cities.values() ].find(city => city.player_id === member_id)!

  const postOrder = () => postGuildJob({
    player_id: requester_id,
    guild_code: GuildCode.MERCHANTS,
    service_code: GuildServiceCode.ORDER,
    params: {
      city_id: requesterCity().id,
      resources: { plastic: 5_000 },
    },
    reward: 2_000,
    city_id: requesterCity().id,
  })

  beforeEach(() => {
    clock = 1_000_000
    vi.spyOn(time, 'now').mockImplementation(() => clock)
    world = new GuildWorld()
    requester_id = world.addPlayer({ name: 'Iris' })
    member_id = world.addPlayer({
      name: 'Odon',
      guild_code: GuildCode.MERCHANTS,
    })
    world.addCity({
      player_id: requester_id,
      coordinates: {
        x: 5,
        y: 5 
      },
      stock: { water: 10_000 },
    })
    world.addCity({
      player_id: member_id,
      coordinates: {
        x: 9,
        y: 9 
      },
      stock: { water: 500_000 },
    })
    world.install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('escrows the reward from the paying city and counts the requester\'s open jobs', async () => {
    const job = await postOrder()
    expect(job.status).toBe('open')
    expect(world.stockOf(requesterCity()).water).toBe(8_000)
    for (let index = 0; index < 4; index++) {
      await postOrder()
    }
    await expect(postOrder()).rejects.toThrow(GuildError.REQUESTER_LIMIT)
  })

  it('refuses a reward below the service minimum and a service of another guild', async () => {
    await expect(postGuildJob({
      player_id: requester_id,
      guild_code: GuildCode.MERCHANTS,
      service_code: GuildServiceCode.ORDER,
      params: {
        city_id: requesterCity().id,
        resources: { plastic: 10 } 
      },
      reward: 10,
      city_id: requesterCity().id,
    })).rejects.toThrow(GuildError.REWARD_TOO_LOW)
    await expect(postGuildJob({
      player_id: requester_id,
      guild_code: GuildCode.ARMY,
      service_code: GuildServiceCode.ORDER,
      params: {},
      reward: 2_000,
      city_id: requesterCity().id,
    })).rejects.toThrow(GuildError.WRONG_GUILD)
  })

  it('delivers when the member\'s convoy arrives with the goods: reward minus 5 % to the member', async () => {
    const job = await postOrder()
    await expect(takeGuildJob({
      player_id: requester_id,
      job_id: job.id 
    })).rejects.toThrow(GuildError.NOT_MEMBER)
    await takeGuildJob({
      player_id: member_id,
      job_id: job.id,
      city_id: memberCity().id,
    })
    const movement = MovementEntity.create({
      id: 'movement',
      player_id: member_id,
      action: MovementAction.TRANSPORT,
      origin: {
        x: 9,
        y: 9 
      },
      destination: {
        x: 5,
        y: 5 
      },
      resources: {
        plastic: 6_000,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
      started_at: 0,
    })
    const outcome = await guildTransportArrived({
      player_id: member_id,
      movement,
      troops: [],
      arrived_at: clock,
    })
    expect(outcome).toMatchObject({
      kind: 'delivered',
      deposited: { plastic: 5_000 },
      remaining: { plastic: 1_000 },
    })
    expect(world.jobs.get(job.id)?.status).toBe('delivered')
    expect(world.stockOf(requesterCity()).plastic).toBe(5_000)
    expect(world.stockOf(memberCity()).water).toBe(500_000 + 1_900)
    expect(world.memberships.get(member_id)?.state.delivered).toBe(1)
    expect(world.memberships.get(requester_id)?.state.requested_delivered).toBe(1)
    expect(world.reports.map(entry => `${entry.metadata.role}:${entry.metadata.event}`)).toEqual([
      'requester:taken',
      'taker:delivered',
      'requester:delivered',
    ])
  })

  it('reopens a job whose deadline passed, with a strike that bars taking for 24 h', async () => {
    const job = await postOrder()
    await takeGuildJob({
      player_id: member_id,
      job_id: job.id 
    })
    clock += 49 * HOUR
    await tickGuilds({ at: clock })
    const reopened = world.jobs.get(job.id)
    expect(reopened).toMatchObject({
      status: 'open',
      taker_id: null,
      escrow: job.escrow,
    })
    expect(world.memberships.get(member_id)?.strikes.at).toEqual([ clock ])
    await expect(takeGuildJob({
      player_id: member_id,
      job_id: job.id 
    })).rejects.toThrow(GuildError.STRUCK)
    clock += 25 * HOUR
    await expect(takeGuildJob({
      player_id: member_id,
      job_id: job.id 
    })).resolves.toMatchObject({ status: 'taken' })
  })

  it('abandons with a strike, cancels and expires with a full refund', async () => {
    const taken = await postOrder()
    await takeGuildJob({
      player_id: member_id,
      job_id: taken.id 
    })
    await expect(cancelGuildJob({
      player_id: requester_id,
      job_id: taken.id 
    })).rejects.toThrow(GuildError.JOB_NOT_OPEN)
    await abandonGuildJob({
      player_id: member_id,
      job_id: taken.id 
    })
    expect(world.jobs.get(taken.id)?.status).toBe('open')
    expect(world.memberships.get(member_id)?.strikes.at).toHaveLength(1)

    await cancelGuildJob({
      player_id: requester_id,
      job_id: taken.id 
    })
    expect(world.jobs.get(taken.id)?.status).toBe('cancelled')
    expect(world.stockOf(requesterCity()).water).toBe(10_000)

    const later = await postOrder()
    clock += 7 * 24 * HOUR
    await tickGuilds({ at: clock })
    expect(world.jobs.get(later.id)?.status).toBe('expired')
    expect(world.stockOf(requesterCity()).water).toBe(10_000)
  })

  it('refuses to leave while a job is taken and charges the boost steps in water', async () => {
    const job = await postOrder()
    await takeGuildJob({
      player_id: member_id,
      job_id: job.id 
    })
    await expect(leaveGuild({ player_id: member_id })).rejects.toThrow(GuildError.JOB_IN_PROGRESS)
    await abandonGuildJob({
      player_id: member_id,
      job_id: job.id 
    })
    await buyGuildBoost({
      player_id: member_id,
      steps: 3,
      city_id: memberCity().id,
    })
    expect(world.memberships.get(member_id)?.boost_steps).toBe(3)
    expect(world.stockOf(memberCity()).water).toBe(500_000 - 14_000)
    await expect(buyGuildBoost({
      player_id: requester_id,
      steps: 1,
      city_id: requesterCity().id 
    })).rejects.toThrow(GuildError.NOT_MEMBER)
  })

  it('refuses a boost the city cannot pay', async () => {
    await joinGuild({
      player_id: requester_id,
      guild_code: GuildCode.BUILDERS 
    })
    await expect(buyGuildBoost({
      player_id: requester_id,
      steps: 5,
      city_id: requesterCity().id,
    })).rejects.toThrow(GuildError.NOT_ENOUGH_WATER)
  })
})
