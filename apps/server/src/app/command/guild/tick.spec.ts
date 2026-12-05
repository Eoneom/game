import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import {
  adminClearGuildStrikes,
  adminResetGuildCooldown,
  adminResolveGuildJob,
} from '#app/command/guild/admin'
import {
  nextGuildFadeAt,
  runGuildBoostFade,
  runGuildTick,
} from '#app/command/guild/schedule'
import {
  evaluateGuildJobProgress,
  fadeGuildBoosts,
  tickGuilds,
} from '#app/command/guild/tick'
import { GuildWorld } from '#app/test-support/guild-world'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import {
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import {
  GUILD_JOB_EXPIRY_MS,
  REPAIR_SERVICE_STAY_MS,
} from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import type {
  GuildJob,
  GuildJobParams,
  GuildJobWaiting,
} from '#core/guild/type'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import * as time from '#shared/time'
import type { Resource } from '#shared/resource'

const AT = 50_000_000
const HOUR = 60 * 60 * 1000
const REWARD = 2_000
const NOTHING: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

type Extra = Record<string, Record<string, unknown>>

describe('guild stays, sweeps, boosts and admin (slice 056 §3, §4, §5, §6)', () => {
  let world: GuildWorld
  let requester_id: string
  let member_id: string
  let stationed: TroopEntity[]
  let defense_added: unknown[]
  let jobs_scheduled: { name: string, args: unknown }[]

  const requesterCity = () => [ ...world.cities.values() ].find(city => city.player_id === requester_id)!
  const memberCity = () => [ ...world.cities.values() ].find(city => city.player_id === member_id)!

  const extend = (extra: Extra) => {
    const repository = Factory.getRepository() as unknown as Extra
    for (const [
      key,
      members,
    ] of Object.entries(extra)) {
      repository[key] = {
        ...(repository[key] ?? {}),
        ...members,
      }
    }
  }

  const job = (service_code: GuildServiceCode, params: GuildJobParams, waiting_for: GuildJobWaiting, overrides: Partial<GuildJob> = {}): GuildJob => {
    const entry: GuildJob = {
      id: `job-${world.jobs.size + 1}`,
      faction_code: FactionCode.THE_CONFEDERATION,
      guild_code: GuildCode.BUILDERS,
      service_code,
      requester_id,
      taker_id: member_id,
      status: 'taken',
      params,
      reward_water: REWARD,
      escrow: {
        ...NOTHING,
        water: REWARD,
      },
      payer_city_id: requesterCity().id,
      posted_at: AT - HOUR,
      taken_at: AT - HOUR,
      deadline_at: AT + 100 * HOUR,
      resolved_at: null,
      waiting_for,
      ...overrides,
    }
    world.jobs.set(entry.id, entry)
    return entry
  }

  const engineers = (count: number) => TroopEntity.create({
    id: `engineers-${count}`,
    player_id: member_id,
    cell_id: requesterCity().cell_id,
    code: TroopCode.BUILDERS_ENGINEER,
    count,
    movement_id: null,
  })

  const assistedBuild = (stay_since: number | null = null) => job(GuildServiceCode.ASSISTED_BUILD, {
    service: GuildServiceCode.ASSISTED_BUILD,
    city_id: requesterCity().id,
    hours: 6,
    engineers: 3,
  }, {
    city_id: requesterCity().id,
    cell_id: requesterCity().cell_id,
    stay_since,
  })

  beforeEach(() => {
    stationed = []
    defense_added = []
    jobs_scheduled = []
    world = new GuildWorld()
    requester_id = world.addPlayer({ name: 'Requester' })
    member_id = world.addPlayer({
      name: 'Member',
      guild_code: GuildCode.BUILDERS,
    })
    world.addCity({
      player_id: requester_id,
      coordinates: {
        x: 5,
        y: 5,
      },
      stock: { water: 1_000 },
    })
    world.addCity({
      player_id: member_id,
      coordinates: {
        x: 9,
        y: 9,
      },
    })
    world.install()
    extend({
      troop: { listInCell: async () => stationed },
      defense: {
        addCount: async (entry: unknown) => {
          defense_added.push(entry)
        },
      },
    })
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleGuildTick: vi.fn(async (args: unknown) => {
        jobs_scheduled.push({
          name: 'guild.tick',
          args,
        })
        return 'job'
      }),
      scheduleGuildBoostFade: vi.fn(async (args: unknown) => {
        jobs_scheduled.push({
          name: 'guild.boost-fade',
          args,
        })
        return 'job'
      }),
    } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('stay services', () => {
    it('starts the stay when enough engineers stand in the city, and delivers once the hours are served', async () => {
      stationed = [ engineers(3) ]
      const entry = assistedBuild()

      await evaluateGuildJobProgress(entry, AT)
      assert.equal(world.jobs.get(entry.id)?.waiting_for.stay_since, AT)

      await evaluateGuildJobProgress(world.jobs.get(entry.id)!, AT + scaleGameDurationMs(6 * HOUR) - 1)
      assert.equal(world.jobs.get(entry.id)?.status, 'taken')

      await evaluateGuildJobProgress(world.jobs.get(entry.id)!, AT + scaleGameDurationMs(6 * HOUR))
      assert.equal(world.jobs.get(entry.id)?.status, 'delivered')
      assert.equal(world.stockOf(memberCity()).water, 1_900)
    })

    it('restarts the stay when the troops fall short', async () => {
      stationed = [ engineers(2) ]
      const entry = assistedBuild(AT - HOUR)

      await evaluateGuildJobProgress(entry, AT)
      assert.equal(world.jobs.get(entry.id)?.waiting_for.stay_since, null)
    })

    it('counts only combat power for a paid reinforcement', async () => {
      stationed = [
        TroopEntity.create({
          id: 'legion',
          player_id: member_id,
          cell_id: requesterCity().cell_id,
          code: TroopCode.LEGIONNAIRE,
          count: 4,
          movement_id: null,
        }),
        TroopEntity.create({
          id: 'carriers',
          player_id: member_id,
          cell_id: requesterCity().cell_id,
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 100,
          movement_id: null,
        }),
      ]
      // 4 legionnaires: 4 × (11 + 13) = 96.
      const short = job(GuildServiceCode.PAID_REINFORCEMENT, {
        service: GuildServiceCode.PAID_REINFORCEMENT,
        city_id: requesterCity().id,
        min_power: 97,
        hours: 6,
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        stay_since: null,
      }, { guild_code: GuildCode.ARMY })
      const enough = job(GuildServiceCode.PAID_REINFORCEMENT, {
        service: GuildServiceCode.PAID_REINFORCEMENT,
        city_id: requesterCity().id,
        min_power: 96,
        hours: 6,
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        stay_since: null,
      }, { guild_code: GuildCode.ARMY })

      await evaluateGuildJobProgress(short, AT)
      await evaluateGuildJobProgress(enough, AT)

      assert.equal(world.jobs.get(short.id)?.waiting_for.stay_since, null)
      assert.equal(world.jobs.get(enough.id)?.waiting_for.stay_since, AT)
    })

    it('restores 30 % of the defenses lost after a 6 h repair stay', async () => {
      stationed = [ engineers(1) ]
      const entry = job(GuildServiceCode.REPAIR, {
        service: GuildServiceCode.REPAIR,
        city_id: requesterCity().id,
        lost: {
          [DefenseCode.TURRET]: 10,
          [DefenseCode.RAMPART]: 1,
        },
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        stay_since: AT,
      }, { guild_code: GuildCode.WARDENS })

      await evaluateGuildJobProgress(entry, AT + scaleGameDurationMs(REPAIR_SERVICE_STAY_MS))

      assert.deepEqual(defense_added, [ {
        player_id: requester_id,
        city_id: requesterCity().id,
        code: DefenseCode.TURRET,
        count: 3,
      } ])
      assert.equal(world.jobs.get(entry.id)?.status, 'delivered')
    })

    it('builds the fortification defenses in the requester city when the work is complete', async () => {
      const entry = job(GuildServiceCode.FORTIFICATION, {
        service: GuildServiceCode.FORTIFICATION,
        city_id: requesterCity().id,
        defense_code: DefenseCode.TURRET,
        count: 5,
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        complete_at: AT + 1,
      }, { guild_code: GuildCode.WARDENS })

      await evaluateGuildJobProgress(entry, AT)
      assert.equal(defense_added.length, 0)

      await evaluateGuildJobProgress(entry, AT + 1)
      assert.deepEqual(defense_added, [ {
        player_id: requester_id,
        city_id: requesterCity().id,
        code: DefenseCode.TURRET,
        count: 5,
      } ])
      assert.equal(world.jobs.get(entry.id)?.status, 'delivered')
    })

    it('ignores jobs that are not taken or not stay services', async () => {
      stationed = [ engineers(3) ]
      const open = assistedBuild()
      open.status = 'open'
      const order = job(GuildServiceCode.ORDER, {
        service: GuildServiceCode.ORDER,
        city_id: requesterCity().id,
        resources: {
          plastic: 1,
          mushroom: 0,
          plasma: 0,
        },
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
      })

      await evaluateGuildJobProgress(open, AT)
      await evaluateGuildJobProgress(order, AT)

      assert.equal(world.jobs.get(open.id)?.waiting_for.stay_since, null)
      assert.deepEqual(world.jobs.get(order.id)?.waiting_for, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
      })
    })
  })

  describe('sweep', () => {
    it('reopens missed deadlines with a strike, waits for goods already on their way, expires old open jobs and runs the stays', async () => {
      stationed = [ engineers(3) ]
      const missed = assistedBuild()
      missed.deadline_at = AT - 1
      const in_transit = job(GuildServiceCode.TRANSPORT, {
        service: GuildServiceCode.TRANSPORT,
        origin_city_id: requesterCity().id,
        destination_city_id: requesterCity().id,
        resources: {
          plastic: 1,
          mushroom: 0,
          plasma: 0,
        },
      }, {
        stage: 'delivery',
        movement_id: 'convoy',
      }, {
        guild_code: GuildCode.HAULERS,
        deadline_at: AT - 1,
      })
      const stale = job(GuildServiceCode.ORDER, {
        service: GuildServiceCode.ORDER,
        city_id: requesterCity().id,
        resources: {
          plastic: 1,
          mushroom: 0,
          plasma: 0,
        },
      }, {}, {
        guild_code: GuildCode.MERCHANTS,
        status: 'open',
        taker_id: null,
        posted_at: AT - scaleGameDurationMs(GUILD_JOB_EXPIRY_MS),
      })
      const staying = assistedBuild()

      await tickGuilds({ at: AT })

      assert.equal(world.jobs.get(missed.id)?.status, 'open')
      assert.equal(world.memberships.get(member_id)?.strikes.at.length, 1)
      assert.equal(world.jobs.get(in_transit.id)?.status, 'taken')
      assert.equal(world.jobs.get(stale.id)?.status, 'expired')
      assert.equal(world.stockOf(requesterCity()).water, 1_000 + REWARD)
      assert.equal(world.jobs.get(staying.id)?.waiting_for.stay_since, AT)
    })

    it('keeps sweeping when one job fails, and always schedules the next sweep', async () => {
      const broken = assistedBuild()
      broken.deadline_at = AT - 1
      const missed = assistedBuild()
      missed.deadline_at = AT - 1
      const repository = Factory.getRepository()
      const getJob = repository.guild.getJob
      extend({
        guild: {
          getJob: async (job_id: string) => {
            if (job_id === broken.id) {
              throw new Error('database:lost')
            }
            return getJob(job_id)
          },
        },
      })

      await runGuildTick({ at: AT })

      assert.equal(world.jobs.get(broken.id)?.status, 'taken')
      assert.equal(world.jobs.get(missed.id)?.status, 'open')
      extend({
        guild: {
          listDue: async () => {
            throw new Error('database:lost')
          },
        },
      })
      await runGuildTick({ at: AT + 1 })
      assert.deepEqual(jobs_scheduled.map(entry => entry.name), [
        'guild.tick',
        'guild.tick',
      ])
      assert.ok((jobs_scheduled[0].args as { execute_at: number }).execute_at > AT)
    })
  })

  describe('boost fade', () => {
    it('reports a boost that faded to zero and schedules the next fade at 04:00', async () => {
      extend({
        guild: {
          fadeBoosts: async () => [
            {
              player_id: member_id,
              boost_steps: 0,
            },
            {
              player_id: requester_id,
              boost_steps: 3,
            },
          ],
        },
      })

      assert.equal(await fadeGuildBoosts({ at: AT }), 2)
      const faded = world.reports.filter(entry => entry.metadata.event === 'boost_faded')
      assert.deepEqual(faded.map(entry => entry.report.player_id), [ member_id ])

      await runGuildBoostFade({ at: AT })
      const [ next ] = jobs_scheduled
      assert.equal(next.name, 'guild.boost-fade')
      assert.equal((next.args as { execute_at: number }).execute_at, nextGuildFadeAt(AT + 1_000))
      assert.ok(nextGuildFadeAt(AT) > AT)
    })

    it('still schedules the next fade when the fade fails', async () => {
      extend({
        guild: {
          fadeBoosts: async () => {
            throw new Error('database:lost')
          },
        },
      })
      await runGuildBoostFade({ at: AT })
      assert.equal(jobs_scheduled.length, 1)
    })
  })

  describe('admin', () => {
    beforeEach(() => {
      vi.spyOn(time, 'now').mockReturnValue(AT)
    })

    it('resets the cooldown and clears the strikes of a player', async () => {
      const membership = world.memberships.get(member_id)!
      membership.left_at = AT - 1
      membership.strikes = {
        at: [
          AT - 2,
          AT - 1,
        ],
        ban_until: AT + HOUR,
      }

      await adminResetGuildCooldown({ player_id: member_id })
      await adminClearGuildStrikes({ player_id: member_id })

      assert.equal(world.memberships.get(member_id)?.left_at, null)
      assert.deepEqual(world.memberships.get(member_id)?.strikes, {
        at: [],
        ban_until: null,
      })
    })

    it('fails a job without strike (reward back) or refunds it, and refuses a closed job', async () => {
      const failed = assistedBuild()
      const refunded = job(GuildServiceCode.CONVERSION, {
        service: GuildServiceCode.CONVERSION,
        city_id: requesterCity().id,
        from: 'plastic',
        amount: 100,
        to: 'mushroom',
      }, {}, {
        status: 'open',
        taker_id: null,
        escrow: {
          ...NOTHING,
          plastic: 100,
          water: REWARD,
        },
      })

      assert.equal((await adminResolveGuildJob({
        job_id: failed.id,
        action: 'fail',
      })).status, 'failed')
      assert.equal((await adminResolveGuildJob({
        job_id: refunded.id,
        action: 'refund',
      })).status, 'cancelled')

      assert.equal(world.stockOf(requesterCity()).water, 1_000 + 2 * REWARD)
      assert.equal(world.stockOf(requesterCity()).plastic, 100)
      assert.equal(world.memberships.get(member_id)?.strikes.at.length, 0)
      const taker_reports = world.reports.filter(entry => entry.report.player_id === member_id)
      assert.deepEqual(taker_reports.map(entry => entry.metadata.event), [ 'failed' ])
      await assert.rejects(adminResolveGuildJob({
        job_id: failed.id,
        action: 'refund',
      }), (err: Error) => err.message === GuildError.JOB_NOT_OPEN)
    })

    it('refunds to the requester first city when the payer city is gone', async () => {
      const entry = assistedBuild()
      entry.payer_city_id = 'lost-city'

      await adminResolveGuildJob({
        job_id: entry.id,
        action: 'refund',
      })

      assert.equal(world.stockOf(requesterCity()).water, 1_000 + REWARD)
    })
  })
})
