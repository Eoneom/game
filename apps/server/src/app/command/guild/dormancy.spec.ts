import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { processBuildingUpgradeQueue } from '#app/command/building/start-upgrade'
import { cancelDefenseBuild } from '#app/command/defense/cancel'
import { leaveGuild } from '#app/command/guild/membership'
import { processTechnologyResearchQueue } from '#app/command/technology/start-research'
import { cancelTroop } from '#app/command/troop/cancel'
import { GuildWorld } from '#app/test-support/guild-world'
import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { GuildCode } from '#core/guild/constant/code'
import { GuildError } from '#core/guild/error'
import { PricingService } from '#core/pricing/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import * as time from '#shared/time'

vi.mock('#app/command/building/start-upgrade', () => ({ processBuildingUpgradeQueue: vi.fn(async () => undefined) }))
vi.mock('#app/command/technology/start-research', () => ({ processTechnologyResearchQueue: vi.fn(async () => undefined) }))
vi.mock('#app/command/troop/cancel', () => ({ cancelTroop: vi.fn(async () => undefined) }))
vi.mock('#app/command/defense/cancel', () => ({ cancelDefenseBuild: vi.fn(async () => undefined) }))

const AT = 900_000_000

type Extra = Record<string, Record<string, unknown>>

describe('dormant exclusives on leaving a guild (slice 056 §1)', () => {
  let world: GuildWorld
  let member_id: string
  let deleted: string[]
  let cancelled: string[]
  let pending: {
    building: { building_id: string } | null
    recruit: { troop_id: string } | null
    defense: { defense_code: DefenseCode } | null
    research: { technology_id: string, city_id: string } | null
  }

  const city = () => [ ...world.cities.values() ][0]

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

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(time, 'now').mockReturnValue(AT)
    deleted = []
    cancelled = []
    pending = {
      building: null,
      recruit: null,
      defense: null,
      research: null,
    }
    world = new GuildWorld()
    member_id = world.addPlayer({
      name: 'Member',
      guild_code: GuildCode.ARMY,
    })
    world.addCity({
      player_id: member_id,
      coordinates: {
        x: 4,
        y: 4,
      },
    })
    world.install()
    const remove = (kind: string) => async (item_id: string) => {
      deleted.push(`${kind}:${item_id}`)
    }
    extend({
      guild: { countJobs: async () => 0 },
      building_upgrade_queue: {
        listByCity: async () => [
          {
            id: 'bq-guild',
            building_code: BuildingCode.ARMY_BARRACKS,
          },
          {
            id: 'bq-other-guild',
            building_code: BuildingCode.MERCHANTS_HOUSE,
          },
          {
            id: 'bq-plain',
            building_code: BuildingCode.RECYCLING_PLANT,
          },
        ],
        delete: remove('building'),
      },
      troop_recruit_queue: {
        listByCity: async () => [
          {
            id: 'tq-guild',
            troop_code: TroopCode.ARMY_ELITE,
          },
          {
            id: 'tq-plain',
            troop_code: TroopCode.LEGIONNAIRE,
          },
        ],
        delete: remove('troop'),
      },
      defense_build_queue: {
        listByCity: async () => [ {
          id: 'dq-plain',
          defense_code: DefenseCode.TURRET,
        } ],
        delete: remove('defense'),
      },
      technology_research_queue: {
        listByPlayer: async () => [ {
          id: 'rq-other',
          technology_code: TechnologyCode.SCHOLARS_METHOD,
        } ],
        delete: remove('research'),
      },
      building: {
        getById: async (building_id: string) => ({
          id: building_id,
          code: building_id === 'barracks' ? BuildingCode.ARMY_BARRACKS : BuildingCode.RECYCLING_PLANT,
          level: 2,
        }),
        getLevel: async () => 1,
      },
      technology: {
        getLevel: async () => 0,
        getById: async () => ({
          code: TechnologyCode.ARCHITECTURE,
          level: 1,
        }),
      },
      troop: {
        getById: async (troop_id: string) => ({
          id: troop_id,
          code: troop_id === 'elite' ? TroopCode.ARMY_ELITE : TroopCode.LEGIONNAIRE,
        }),
      },
    })
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      getPendingBuildingUpgrade: async () => pending.building,
      getPendingTroopRecruitProgress: async () => pending.recruit,
      getPendingDefenseBuildProgress: async () => pending.defense,
      getPendingTechnologyResearch: async () => pending.research,
      cancelBuildingUpgradeFinish: async () => {
        cancelled.push('building')
      },
      cancelTechnologyResearchFinish: async () => {
        cancelled.push('research')
      },
    } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('drops the queued items of the guild, refunds the running upgrade and cancels the running recruitment', async () => {
    pending.building = { building_id: 'barracks' }
    pending.recruit = { troop_id: 'elite' }
    pending.defense = { defense_code: DefenseCode.TURRET }
    pending.research = {
      technology_id: 'architecture',
      city_id: city().id,
    }

    const left = await leaveGuild({ player_id: member_id })

    assert.equal(left.guild_code, null)
    assert.equal(left.boost_steps, 0)
    assert.deepEqual(deleted, [
      'building:bq-guild',
      'troop:tq-guild',
    ])
    const { resource } = PricingService.getBuildingLevelCost({
      code: BuildingCode.ARMY_BARRACKS,
      level: 3,
      architecture_level: 0,
    })
    assert.equal(world.stockOf(city()).plastic, resource.plastic)
    assert.equal(world.stockOf(city()).mushroom, resource.mushroom)
    assert.deepEqual(cancelled, [ 'building' ])
    assert.equal(vi.mocked(processBuildingUpgradeQueue).mock.calls.length, 1)
    assert.deepEqual(vi.mocked(cancelTroop).mock.calls, [ [ {
      city_id: city().id,
      player_id: member_id,
    } ] ])
    // A plain defense batch and a plain research keep running.
    assert.equal(vi.mocked(cancelDefenseBuild).mock.calls.length, 0)
    assert.equal(vi.mocked(processTechnologyResearchQueue).mock.calls.length, 0)
  })

  it('leaves plain work alone', async () => {
    pending.building = { building_id: 'plant' }
    pending.recruit = { troop_id: 'legion' }

    await leaveGuild({ player_id: member_id })

    assert.equal(world.stockOf(city()).plastic, 0)
    assert.deepEqual(cancelled, [])
    assert.equal(vi.mocked(cancelTroop).mock.calls.length, 0)
  })

  it('cancels a running guild defense batch and guild research for a Gardien and a Savant', async () => {
    world.memberships.get(member_id)!.guild_code = GuildCode.WARDENS
    pending.defense = { defense_code: DefenseCode.WARDENS_BULWARK }
    await leaveGuild({ player_id: member_id })
    assert.equal(vi.mocked(cancelDefenseBuild).mock.calls.length, 1)

    world.memberships.get(member_id)!.guild_code = GuildCode.SCHOLARS
    world.memberships.get(member_id)!.left_at = null
    world.memberships.get(member_id)!.change_count = 0
    extend({
      technology: {
        getById: async () => ({
          code: TechnologyCode.SCHOLARS_METHOD,
          level: 0,
        }),
      },
    })
    pending.defense = null
    pending.research = {
      technology_id: 'method',
      city_id: city().id,
    }
    await leaveGuild({ player_id: member_id })

    assert.ok(deleted.includes('research:rq-other'))
    assert.deepEqual(cancelled, [ 'research' ])
    assert.equal(vi.mocked(processTechnologyResearchQueue).mock.calls.length, 1)
    assert.ok(world.stockOf(city()).plastic + world.stockOf(city()).mushroom + world.stockOf(city()).plasma > 0)
  })

  it('refuses to leave while holding a taken job', async () => {
    extend({ guild: { countJobs: async () => 1 } })
    await assert.rejects(leaveGuild({ player_id: member_id }), (err: Error) => err.message === GuildError.JOB_IN_PROGRESS)
    assert.equal(world.memberships.get(member_id)?.guild_code, GuildCode.ARMY)
  })
})
