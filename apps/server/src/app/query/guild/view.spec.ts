import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { getAdminGuilds } from '#app/query/guild/admin'
import { getGuildBoard } from '#app/query/guild/board'
import { getGuildOverview } from '#app/query/guild/overview'
import { GuildWorld } from '#app/test-support/guild-world'
import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import {
  GUILD_CODES,
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import { GUILD_BOOST_MAX_STEPS } from '#core/guild/constant/rules'
import type {
  GuildJob,
  GuildJobParams,
} from '#core/guild/type'
import { TechnologyCode } from '#core/technology/constant/code'
import * as time from '#shared/time'

const AT = 900_000_000

type Extra = Record<string, Record<string, unknown>>

describe('guild reads (slice 056 §5 « Board view », §6)', () => {
  let world: GuildWorld
  let requester_id: string
  let member_id: string
  let outsider_id: string

  const requesterCity = () => [ ...world.cities.values() ].find(city => city.player_id === requester_id)!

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

  const job = (guild_code: GuildCode, service_code: GuildServiceCode, params: GuildJobParams, overrides: Partial<GuildJob> = {}): GuildJob => {
    const entry: GuildJob = {
      id: `job-${world.jobs.size + 1}`,
      faction_code: FactionCode.THE_CONFEDERATION,
      guild_code,
      service_code,
      requester_id,
      taker_id: null,
      status: 'open',
      params,
      reward_water: 1_000,
      escrow: {
        plastic: 7,
        mushroom: 0,
        plasma: 0,
        water: 1_000,
      },
      payer_city_id: requesterCity().id,
      posted_at: AT - 1,
      taken_at: null,
      deadline_at: null,
      resolved_at: null,
      waiting_for: {},
      ...overrides,
    }
    world.jobs.set(entry.id, entry)
    return entry
  }

  beforeEach(() => {
    vi.spyOn(time, 'now').mockReturnValue(AT)
    world = new GuildWorld()
    requester_id = world.addPlayer({ name: 'Requester' })
    member_id = world.addPlayer({
      name: 'Member',
      guild_code: GuildCode.MERCHANTS,
    })
    outsider_id = world.addPlayer({
      name: 'Outsider',
      guild_code: GuildCode.ARMY,
    })
    world.addCity({
      player_id: requester_id,
      coordinates: {
        x: 5,
        y: 5,
      },
    })
    world.install()
    extend({
      player: {
        listByIds: async (ids: string[]) => ids.map(player_id => ({
          id: player_id,
          name: world.names.get(player_id),
        })),
        searchHumansByNamePrefix: async () => [ ...world.names.entries() ].map(([
          id,
          name,
        ]) => ({
          id,
          name,
        })),
      },
      alliance: {
        listTagsByPlayerIds: async () => [ {
          player_id: requester_id,
          tag: 'TAG',
        } ],
      },
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the place coordinates to members of the guild and to the parties only', async () => {
    job(GuildCode.MERCHANTS, GuildServiceCode.ORDER, {
      service: GuildServiceCode.ORDER,
      city_id: requesterCity().id,
      resources: {
        plastic: 10,
        mushroom: 0,
        plasma: 0,
      },
    })

    const as_member = await getGuildBoard({
      player_id: member_id,
      guild_code: GuildCode.MERCHANTS,
    })
    const as_outsider = await getGuildBoard({
      player_id: outsider_id,
      guild_code: GuildCode.MERCHANTS,
    })
    const as_requester = await getGuildBoard({
      player_id: requester_id,
      guild_code: GuildCode.MERCHANTS,
    })

    const city_of = (view: { params: unknown }) => (view.params as { city: { name: string | null, coordinates: unknown } }).city
    assert.deepEqual(city_of(as_member.open[0]).coordinates, {
      x: 5,
      y: 5,
    })
    assert.equal(city_of(as_outsider.open[0]).coordinates, null)
    assert.equal(city_of(as_outsider.open[0]).name, 'Ville de Requester')
    assert.deepEqual(city_of(as_requester.posted[0]).coordinates, {
      x: 5,
      y: 5,
    })
    assert.equal(as_requester.posted[0].mine, true)
    assert.equal(as_member.open[0].mine, false)
    assert.equal(as_member.open[0].progress, null)
    assert.deepEqual(as_requester.posted[0].progress, {
      stage: null,
      stay_since: null,
      complete_at: null,
    })
    assert.equal(as_member.open[0].requester.alliance_tag, 'TAG')
    assert.equal(as_member.open[0].payout_water, 950)
    assert.deepEqual(as_member.open[0].held, {
      plastic: 7,
      mushroom: 0,
      plasma: 0,
    })
  })

  it('describes the parameters of every service, a lost city without its name', async () => {
    const city_id = requesterCity().id
    const target = {
      x: 7,
      y: 7,
    }
    const all: [GuildCode, GuildServiceCode, GuildJobParams][] = [
      [ GuildCode.BUILDERS, GuildServiceCode.ASSISTED_BUILD, {
        service: GuildServiceCode.ASSISTED_BUILD,
        city_id,
        hours: 6,
        engineers: 2,
      } ],
      [ GuildCode.BUILDERS, GuildServiceCode.RAISE, {
        service: GuildServiceCode.RAISE,
        city_id,
        building_code: BuildingCode.RELIQUARY,
      } ],
      [ GuildCode.SCHOLARS, GuildServiceCode.KNOWLEDGE_TRANSFER, {
        service: GuildServiceCode.KNOWLEDGE_TRANSFER,
        technology_code: TechnologyCode.ARCHITECTURE,
        requester_level: 3,
      } ],
      [ GuildCode.SCHOLARS, GuildServiceCode.RESEARCH_AGREEMENT, {
        service: GuildServiceCode.RESEARCH_AGREEMENT,
        days: 4,
      } ],
      [ GuildCode.MERCHANTS, GuildServiceCode.CONVERSION, {
        service: GuildServiceCode.CONVERSION,
        city_id,
        from: 'plastic',
        to: 'plasma',
        amount: 10,
      } ],
      [ GuildCode.HAULERS, GuildServiceCode.TRANSPORT, {
        service: GuildServiceCode.TRANSPORT,
        origin_city_id: city_id,
        destination_city_id: 'lost-city',
        resources: {
          plastic: 1,
          mushroom: 0,
          plasma: 0,
        },
      } ],
      [ GuildCode.HAULERS, GuildServiceCode.REPATRIATION, {
        service: GuildServiceCode.REPATRIATION,
        source: target,
        source_kind: 'wreckage',
        city_id,
      } ],
      [ GuildCode.ARMY, GuildServiceCode.PAID_REINFORCEMENT, {
        service: GuildServiceCode.PAID_REINFORCEMENT,
        city_id,
        min_power: 10,
        hours: 6,
      } ],
      [ GuildCode.ARMY, GuildServiceCode.COMMISSIONED_RAID, {
        service: GuildServiceCode.COMMISSIONED_RAID,
        target_city_id: city_id,
      } ],
      [ GuildCode.WARDENS, GuildServiceCode.REPAIR, {
        service: GuildServiceCode.REPAIR,
        city_id,
        lost: { [DefenseCode.TURRET]: 2 },
      } ],
      [ GuildCode.WARDENS, GuildServiceCode.FORTIFICATION, {
        service: GuildServiceCode.FORTIFICATION,
        city_id,
        defense_code: DefenseCode.TURRET,
        count: 2,
      } ],
      [ GuildCode.DIGGERS, GuildServiceCode.COMMISSIONED_EXPEDITION, {
        service: GuildServiceCode.COMMISSIONED_EXPEDITION,
        site_id: 'site',
        coordinates: target,
      } ],
      [ GuildCode.DIGGERS, GuildServiceCode.SCOUTING, {
        service: GuildServiceCode.SCOUTING,
        coordinates: target,
        radius: 3,
      } ],
      [ GuildCode.SHADOWS, GuildServiceCode.COMMISSIONED_SPY, {
        service: GuildServiceCode.COMMISSIONED_SPY,
        target,
        target_player_id: outsider_id,
      } ],
      [ GuildCode.SHADOWS, GuildServiceCode.SALVAGE, {
        service: GuildServiceCode.SALVAGE,
        cell: target,
        city_id,
      } ],
    ]
    for (const [
      guild_code,
      service_code,
      params,
    ] of all) {
      job(guild_code, service_code, params, {
        status: 'taken',
        taker_id: member_id,
        waiting_for: { stage: 'pickup' },
      })
    }

    const { taken } = await getGuildBoard({
      player_id: member_id,
      guild_code: GuildCode.MERCHANTS,
    })

    assert.equal(taken.length, all.length)
    const by_service = new Map(taken.map(view => [
      view.service_code,
      view.params as Record<string, unknown>,
    ]))
    assert.deepEqual(by_service.get(GuildServiceCode.KNOWLEDGE_TRANSFER), {
      technology_code: TechnologyCode.ARCHITECTURE,
      level: 3,
    })
    assert.deepEqual(by_service.get(GuildServiceCode.SCOUTING), {
      target: {
        name: null,
        owner_name: null,
        coordinates: target,
      },
      radius: 3,
    })
    assert.deepEqual(by_service.get(GuildServiceCode.TRANSPORT)?.destination, {
      name: null,
      owner_name: null,
      coordinates: null,
    })
    assert.equal(taken.every(view => view.taken_by_me && view.progress?.stage === 'pickup'), true)
  })

  it('summarizes the guilds, the membership, its cooldowns and the Maison de négoce day', async () => {
    const membership = world.memberships.get(member_id)!
    membership.boost_steps = 3
    membership.state.transfer_used_at = AT - 1
    membership.state.raise_busy_until = AT + 10
    membership.state.research_agreement = {
      percent: 4,
      until: AT - 1,
    }
    membership.strikes = {
      at: [ AT - 1 ],
      ban_until: AT + 100,
    }
    world.building_levels.set(member_id, { [BuildingCode.MERCHANTS_HOUSE]: 2 })

    const overview = await getGuildOverview({ player_id: member_id })

    assert.equal(overview.guilds.length, GUILD_CODES.length)
    assert.equal(overview.guilds.find(guild => guild.code === GuildCode.MERCHANTS)?.members, 1)
    assert.equal(overview.membership.boost_step_costs.length, GUILD_BOOST_MAX_STEPS - 3)
    assert.ok((overview.membership.transfer_available_at ?? 0) > AT)
    assert.equal(overview.membership.raise_available_at, AT + 10)
    assert.equal(overview.membership.research_agreement, null)
    assert.equal(overview.membership.road_available_at, null)
    assert.equal(overview.membership.strikes, 1)
    assert.equal(overview.membership.ban_until, AT + 100)
    assert.equal(overview.membership.house_limit, 40_000)
    assert.ok(overview.membership.house_rate > 0)
  })

  it('lists members, watched players and the running jobs for the admin', async () => {
    const watched = world.memberships.get(requester_id)!
    watched.change_count = 2
    watched.left_at = AT - 1
    job(GuildCode.MERCHANTS, GuildServiceCode.ORDER, {
      service: GuildServiceCode.ORDER,
      city_id: requesterCity().id,
      resources: {
        plastic: 1,
        mushroom: 0,
        plasma: 0,
      },
    })

    const admin = (await getAdminGuilds())!

    assert.deepEqual(admin.members.map(member => member.name).sort(), [
      'Member',
      'Outsider',
    ])
    assert.deepEqual(admin.watched.map(entry => [
      entry.name,
      entry.change_count,
    ]), [ [
      'Requester',
      2,
    ] ])
    assert.ok((admin.watched[0].cooldown_ends_at ?? 0) > AT)
    assert.equal(admin.jobs.length, 1)
    assert.equal(admin.jobs[0].faction_code, FactionCode.THE_CONFEDERATION)
  })
})
