import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import {
  deliverGuildJob,
  postGuildJob,
  takeGuildJob,
} from '#app/command/guild/board'
import {
  convertInHouse,
  raiseOwnBuilding,
  revealWithMapper,
} from '#app/command/guild/exclusive'
import { validateGuildParams } from '#app/command/guild/params'
import { GuildWorld } from '#app/test-support/guild-world'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingEntity } from '#core/building/entity'
import type { CityEntity } from '#core/city/entity'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import {
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import { TRANSFER_COOLDOWN_MS } from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import type { GuildJob } from '#core/guild/type'
import { PricingService } from '#core/pricing/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import * as time from '#shared/time'

const AT = 900_000_000
const DAY = 24 * 60 * 60 * 1000

type Extra = Record<string, Record<string, unknown>>

const rejects = (promise: Promise<unknown>, code: string) => assert.rejects(promise, (err: Error) => err.message === code)

describe('guild services: parameters, requirements and direct deliveries (slice 056 §3, §5)', () => {
  let world: GuildWorld
  let requester_id: string
  let member_id: string
  let foe_id: string
  let buildings: Map<string, BuildingEntity>
  let technologies: Map<string, TechnologyEntity>
  let raised: Map<string, BuildingCode[]>
  let prices: Map<string, number>
  let outposts: { id: string, player_id: string, cell_id: string }[]
  let known: Set<string>
  let sites: unknown[]
  let reveals: unknown[]

  const requesterCity = () => [ ...world.cities.values() ].find(city => city.player_id === requester_id)!
  const secondCity = () => [ ...world.cities.values() ].filter(city => city.player_id === requester_id)[1]
  const memberCity = () => [ ...world.cities.values() ].find(city => city.player_id === member_id)!
  const foeCity = () => [ ...world.cities.values() ].find(city => city.player_id === foe_id)!
  const coordinatesOf = (city: CityEntity): Coordinates => world.cells.get(city.cell_id)!.coordinates
  const cellAt = (coordinates: Coordinates) => [ ...world.cells.values() ].find(cell => cell.coordinates.x === coordinates.x && cell.coordinates.y === coordinates.y)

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

  const setBuilding = (city: CityEntity, code: BuildingCode, level: number) => {
    buildings.set(`${city.id}:${code}`, BuildingEntity.create({
      id: `building-${city.id}-${code}`,
      city_id: city.id,
      code,
      level,
    }))
    const levels = world.building_levels.get(city.player_id) ?? {}
    levels[code] = Math.max(levels[code] ?? 0, level)
    world.building_levels.set(city.player_id, levels)
  }

  const setTechnology = (player_id: string, code: TechnologyCode, level: number) => {
    technologies.set(`${player_id}:${code}`, TechnologyEntity.create({
      id: `tech-${player_id}-${code}`,
      player_id,
      code,
      level,
    }))
  }

  const validate = (service: GuildServiceCode, raw: Record<string, unknown>, requester = requester_id) => validateGuildParams({
    service,
    raw,
    requester_id: requester,
    faction_code: FactionCode.THE_CONFEDERATION,
    at: AT,
  })

  beforeEach(() => {
    buildings = new Map()
    technologies = new Map()
    raised = new Map()
    prices = new Map()
    outposts = []
    known = new Set()
    sites = []
    reveals = []
    vi.spyOn(time, 'now').mockReturnValue(AT)
    world = new GuildWorld()
    requester_id = world.addPlayer({ name: 'Requester' })
    member_id = world.addPlayer({
      name: 'Member',
      guild_code: GuildCode.BUILDERS,
    })
    foe_id = world.addPlayer({
      name: 'Foe',
      faction_code: FactionCode.THE_SYMBIOSIS,
    })
    world.addCity({
      player_id: requester_id,
      coordinates: {
        x: 5,
        y: 5,
      },
      stock: {
        water: 100_000,
        plastic: 1_000_000,
        mushroom: 1_000_000,
        plasma: 1_000_000,
      },
    })
    world.addCity({
      player_id: requester_id,
      coordinates: {
        x: 6,
        y: 5,
      },
    })
    world.addCity({
      player_id: member_id,
      coordinates: {
        x: 9,
        y: 9,
      },
      stock: {
        water: 10_000,
        plastic: 1_000_000,
        mushroom: 1_000_000,
        plasma: 1_000_000,
      },
    })
    world.addCity({
      player_id: foe_id,
      coordinates: {
        x: 30,
        y: 30,
      },
    })
    world.install()
    const searchByCell = ({ cell_id }: { cell_id: string }) => [ ...world.cities.values() ].find(city => city.cell_id === cell_id) ?? null
    extend({
      city: { searchByCell: async (args: { cell_id: string }) => searchByCell(args) },
      outpost: {
        searchByCell: async ({ cell_id }: { cell_id: string }) => {
          const outpost = outposts.find(entry => entry.cell_id === cell_id)
          return outpost
            ? {
              ...outpost,
              isOwnedBy: (player_id: string) => outpost.player_id === player_id,
            }
            : null
        },
      },
      building: {
        get: async ({
          city_id,
          code,
        }: { city_id: string, code: BuildingCode }) => buildings.get(`${city_id}:${code}`) ?? BuildingEntity.create({
          id: `building-${city_id}-${code}`,
          city_id,
          code,
          level: 0,
        }),
        getLevel: async ({
          city_id,
          code,
        }: { city_id: string, code: BuildingCode }) => buildings.get(`${city_id}:${code}`)?.level ?? 0,
        updateOne: async (building: BuildingEntity) => {
          buildings.set(`${building.city_id}:${building.code}`, building)
        },
      },
      technology: {
        getLevel: async ({
          player_id,
          code,
        }: { player_id: string, code: TechnologyCode }) => technologies.get(`${player_id}:${code}`)?.level ?? 0,
        get: async ({
          player_id,
          code,
        }: { player_id: string, code: TechnologyCode }) => technologies.get(`${player_id}:${code}`),
        updateOne: async (technology: TechnologyEntity) => {
          technologies.set(`${technology.player_id}:${technology.code}`, technology)
        },
      },
      exchange: {
        lastTrade: async ({ resource }: { resource: string }) => prices.has(resource) ? { price: prices.get(resource) } : null,
      },
      site: {
        listOnCell: async ({ cell_id }: { cell_id: string }) => sites.filter(site => (site as { cell_id: string }).cell_id === cell_id),
        listVisible: async () => sites,
      },
      guild: {
        listRaisedCodes: async (city_id: string) => raised.get(city_id) ?? [],
        setRaised: async ({
          city_id,
          code,
        }: { city_id: string, code: BuildingCode }) => {
          raised.set(city_id, [
            ...(raised.get(city_id) ?? []),
            code,
          ])
        },
      },
    })
    Factory.setFogPort({
      knows: async ({ coordinates }: { coordinates: Coordinates }) => known.has(`${coordinates.x}:${coordinates.y}`),
      reveal: async (args: unknown) => {
        reveals.push(args)
      },
      viewer: async () => ({
        knowledge: { has: (coordinates: Coordinates) => known.has(`${coordinates.x}:${coordinates.y}`) },
      }),
    } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('parameters', () => {
    it('checks the city, the duration and the engineers of an assisted build', async () => {
      const valid = await validate(GuildServiceCode.ASSISTED_BUILD, {
        city_id: requesterCity().id,
        hours: 6,
        engineers: 10,
      })
      assert.deepEqual(valid.waiting_for, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        stay_since: null,
      })
      assert.equal(valid.min_reward, 500)
      await rejects(validate(GuildServiceCode.ASSISTED_BUILD, {
        city_id: requesterCity().id,
        hours: 49,
        engineers: 2,
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.ASSISTED_BUILD, {
        city_id: requesterCity().id,
        hours: 6,
        engineers: 1,
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.ASSISTED_BUILD, {
        city_id: memberCity().id,
        hours: 6,
        engineers: 2,
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.ASSISTED_BUILD, { hours: 6.5 }), GuildError.INVALID_PARAMS)
    })

    it('holds 3 × the last level for a « Surélévation » of a building at its maximum, once per building', async () => {
      setBuilding(requesterCity(), BuildingCode.RELIQUARY, 5)
      const valid = await validate(GuildServiceCode.RAISE, {
        city_id: requesterCity().id,
        building_code: BuildingCode.RELIQUARY,
      })
      const { resource: cost } = PricingService.getBuildingLevelCost({
        code: BuildingCode.RELIQUARY,
        level: 5,
        architecture_level: 0,
      })
      assert.deepEqual(valid.held, {
        plastic: cost.plastic * 3,
        mushroom: cost.mushroom * 3,
        plasma: cost.plasma * 3,
        water: 0,
      })
      assert.equal(valid.held_city_id, requesterCity().id)

      raised.set(requesterCity().id, [ BuildingCode.RELIQUARY ])
      await rejects(validate(GuildServiceCode.RAISE, {
        city_id: requesterCity().id,
        building_code: BuildingCode.RELIQUARY,
      }), GuildError.ALREADY_RAISED)
      setBuilding(secondCity(), BuildingCode.RELIQUARY, 4)
      await rejects(validate(GuildServiceCode.RAISE, {
        city_id: secondCity().id,
        building_code: BuildingCode.RELIQUARY,
      }), GuildError.NOT_AT_MAX)
      await rejects(validate(GuildServiceCode.RAISE, {
        city_id: requesterCity().id,
        building_code: BuildingCode.BUILDERS_WORKSHOP,
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.RAISE, {
        city_id: requesterCity().id,
        building_code: 'castle',
      }), GuildError.INVALID_PARAMS)
      // Slice 074: a raised Agrandissement level would add 50 levels to the cap for free.
      setBuilding(requesterCity(), BuildingCode.CITY_EXTENSION, 6)
      await rejects(validate(GuildServiceCode.RAISE, {
        city_id: requesterCity().id,
        building_code: BuildingCode.CITY_EXTENSION,
      }), GuildError.INVALID_PARAMS)
    })

    it('prices a knowledge transfer at 10 % of the level in water at the last Bourse prices, with a floor without prices', async () => {
      setTechnology(requester_id, TechnologyCode.ARCHITECTURE, 2)
      const without_price = await validate(GuildServiceCode.KNOWLEDGE_TRANSFER, { technology_code: TechnologyCode.ARCHITECTURE })
      assert.equal(without_price.min_reward, 500)
      assert.deepEqual(without_price.params, {
        service: GuildServiceCode.KNOWLEDGE_TRANSFER,
        technology_code: TechnologyCode.ARCHITECTURE,
        requester_level: 2,
      })

      prices.set('plastic', 50)
      prices.set('mushroom', 50)
      prices.set('plasma', 50)
      const { resource: cost } = PricingService.getTechnologyLevelCost({
        code: TechnologyCode.ARCHITECTURE,
        level: 3,
        research_lab_level: 0,
      })
      const value = Math.ceil(cost.plastic / 100 * 50 + cost.mushroom / 100 * 50 + cost.plasma * 50)
      const priced = await validate(GuildServiceCode.KNOWLEDGE_TRANSFER, { technology_code: TechnologyCode.ARCHITECTURE })
      assert.equal(priced.min_reward, Math.max(1, Math.ceil(value * 0.1)))

      await rejects(validate(GuildServiceCode.KNOWLEDGE_TRANSFER, { technology_code: TechnologyCode.SCHOLARS_METHOD }), GuildError.INVALID_PARAMS)
    })

    it('refuses a research agreement while one runs', async () => {
      assert.equal((await validate(GuildServiceCode.RESEARCH_AGREEMENT, { days: 14 })).params.service, GuildServiceCode.RESEARCH_AGREEMENT)
      await rejects(validate(GuildServiceCode.RESEARCH_AGREEMENT, { days: 2 }), GuildError.INVALID_PARAMS)
      world.memberships.get(requester_id)!.state.research_agreement = {
        percent: 4,
        until: AT + 1,
      }
      await rejects(validate(GuildServiceCode.RESEARCH_AGREEMENT, { days: 3 }), GuildError.SERVICE_REQUIREMENT)
    })

    it('holds the goods to convert, never the same resource in and out', async () => {
      const valid = await validate(GuildServiceCode.CONVERSION, {
        city_id: requesterCity().id,
        from: 'plasma',
        to: 'plastic',
        amount: 40,
      })
      assert.deepEqual(valid.held, {
        plastic: 0,
        mushroom: 0,
        plasma: 40,
        water: 0,
      })
      await rejects(validate(GuildServiceCode.CONVERSION, {
        city_id: requesterCity().id,
        from: 'plastic',
        to: 'plastic',
        amount: 40,
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.CONVERSION, {
        city_id: requesterCity().id,
        from: 'water',
        to: 'plastic',
        amount: 40,
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.ORDER, {
        city_id: requesterCity().id,
        resources: { plastic: 0 },
      }), GuildError.INVALID_PARAMS)
    })

    it('transports between two cities of the faction, never to the same city or another faction', async () => {
      const valid = await validate(GuildServiceCode.TRANSPORT, {
        origin_city_id: requesterCity().id,
        destination: coordinatesOf(memberCity()),
        resources: { mushroom: 300 },
      })
      assert.deepEqual(valid.waiting_for, {
        stage: 'pickup',
        cell_id: requesterCity().cell_id,
        city_id: memberCity().id,
      })
      assert.equal(valid.held.mushroom, 300)
      assert.equal((await validate(GuildServiceCode.TRANSPORT, {
        origin_city_id: requesterCity().id,
        destination_city_id: secondCity().id,
        resources: { plastic: 1 },
      })).params.service, GuildServiceCode.TRANSPORT)
      await rejects(validate(GuildServiceCode.TRANSPORT, {
        origin_city_id: requesterCity().id,
        destination_city_id: requesterCity().id,
        resources: { plastic: 1 },
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.TRANSPORT, {
        origin_city_id: requesterCity().id,
        destination: coordinatesOf(foeCity()),
        resources: { plastic: 1 },
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.TRANSPORT, {
        origin_city_id: requesterCity().id,
        destination: {
          x: 31,
          y: 31,
        },
        resources: { plastic: 1 },
      }), GuildError.INVALID_PARAMS)
    })

    it('repatriates from an own outpost, or from a wreckage cell the requester knows', async () => {
      const outpost_cell = world.cells.get(memberCity().cell_id)!
      outposts.push({
        id: 'outpost-1',
        player_id: requester_id,
        cell_id: outpost_cell.id,
      })
      assert.equal((await validate(GuildServiceCode.REPATRIATION, {
        city_id: requesterCity().id,
        source: outpost_cell.coordinates,
      })).params.service === GuildServiceCode.REPATRIATION, true)
      const from_outpost = await validate(GuildServiceCode.REPATRIATION, {
        city_id: requesterCity().id,
        source: outpost_cell.coordinates,
      })
      assert.equal((from_outpost.params as { source_kind: string }).source_kind, 'outpost')

      const wreck = coordinatesOf(foeCity())
      await rejects(validate(GuildServiceCode.REPATRIATION, {
        city_id: requesterCity().id,
        source: wreck,
      }), GuildError.INVALID_PARAMS)
      known.add(`${wreck.x}:${wreck.y}`)
      const from_wreck = await validate(GuildServiceCode.REPATRIATION, {
        city_id: requesterCity().id,
        source: wreck,
      })
      assert.equal((from_wreck.params as { source_kind: string }).source_kind, 'wreckage')
      assert.equal(from_wreck.waiting_for.stage, 'pickup')
    })

    it('commissions raids and spying on another faction only', async () => {
      const raid = await validate(GuildServiceCode.COMMISSIONED_RAID, { target: coordinatesOf(foeCity()) })
      assert.deepEqual(raid.waiting_for, {
        city_id: foeCity().id,
        cell_id: foeCity().cell_id,
        target_player_id: foe_id,
      })
      await rejects(validate(GuildServiceCode.COMMISSIONED_RAID, { target: coordinatesOf(memberCity()) }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.COMMISSIONED_RAID, {
        target: {
          x: 31,
          y: 31,
        },
      }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.COMMISSIONED_RAID, {
        target: {
          x: 0,
          y: 1,
        },
      }), GuildError.INVALID_PARAMS)

      const spy = await validate(GuildServiceCode.COMMISSIONED_SPY, { target: coordinatesOf(foeCity()) })
      assert.equal(spy.waiting_for.target_player_id, foe_id)
      await rejects(validate(GuildServiceCode.COMMISSIONED_SPY, { target: coordinatesOf(memberCity()) }), GuildError.INVALID_PARAMS)
      await rejects(validate(GuildServiceCode.COMMISSIONED_SPY, {
        target: {
          x: 31,
          y: 31,
        },
      }), GuildError.INVALID_PARAMS)
    })

    it('asks a repair for defenses lost in that city during the last 72 h', async () => {
      await rejects(validate(GuildServiceCode.REPAIR, { city_id: requesterCity().id }), GuildError.SERVICE_REQUIREMENT)
      world.memberships.get(requester_id)!.state.defense_losses = [
        {
          city_id: requesterCity().id,
          at: AT - 1_000,
          lost: { [DefenseCode.TURRET]: 3 },
        },
        {
          city_id: requesterCity().id,
          at: AT - 500,
          lost: { [DefenseCode.TURRET]: 2 },
        },
        {
          city_id: secondCity().id,
          at: AT - 500,
          lost: { [DefenseCode.RAMPART]: 9 },
        },
        {
          city_id: requesterCity().id,
          at: AT - scaleGameDurationMs(73 * 60 * 60 * 1000),
          lost: { [DefenseCode.RAMPART]: 9 },
        },
      ]
      const valid = await validate(GuildServiceCode.REPAIR, { city_id: requesterCity().id })
      assert.deepEqual((valid.params as { lost: unknown }).lost, { [DefenseCode.TURRET]: 5 })
    })

    it('holds the cost of the fortification defenses, never guild defenses', async () => {
      const valid = await validate(GuildServiceCode.FORTIFICATION, {
        city_id: requesterCity().id,
        defense_code: DefenseCode.TURRET,
        count: 4,
      })
      const { resource: cost } = PricingService.getDefenseCost({
        code: DefenseCode.TURRET,
        count: 4,
        city_wall_level: 0,
      })
      assert.deepEqual(valid.held, {
        plastic: cost.plastic,
        mushroom: cost.mushroom,
        plasma: cost.plasma,
        water: cost.water ?? 0,
      })
      await rejects(validate(GuildServiceCode.FORTIFICATION, {
        city_id: requesterCity().id,
        defense_code: DefenseCode.WARDENS_BULWARK,
        count: 1,
      }), GuildError.INVALID_PARAMS)
    })

    it('needs an active public site for an expedition, and bounds the scouting radius', async () => {
      const target = {
        x: 12,
        y: 12,
      }
      await rejects(validate(GuildServiceCode.COMMISSIONED_EXPEDITION, { coordinates: coordinatesOf(memberCity()) }), GuildError.INVALID_PARAMS)
      sites.push({
        id: 'site-1',
        kind: 'public',
        cell_id: memberCity().cell_id,
        spawned_at: 0,
        expires_at: null,
        depleted_at: null,
        visits_left: 3,
      })
      const expedition = await validate(GuildServiceCode.COMMISSIONED_EXPEDITION, { coordinates: coordinatesOf(memberCity()) })
      assert.equal((expedition.params as { site_id: string }).site_id, 'site-1')

      await rejects(validate(GuildServiceCode.SCOUTING, {
        coordinates: target,
        radius: 11,
      }), GuildError.INVALID_PARAMS)
      const salvage = await validate(GuildServiceCode.SALVAGE, {
        city_id: requesterCity().id,
        cell: coordinatesOf(foeCity()),
      })
      assert.deepEqual(salvage.waiting_for, {
        stage: 'pickup',
        cell_id: foeCity().cell_id,
        city_id: requesterCity().id,
      })
      assert.equal(cellAt(coordinatesOf(memberCity()))?.id, memberCity().cell_id)
    })
  })

  describe('taking and direct deliveries', () => {
    const post = async (service_code: GuildServiceCode, guild_code: GuildCode, params: Record<string, unknown>, reward = 3_000): Promise<GuildJob> => postGuildJob({
      player_id: requester_id,
      guild_code,
      service_code,
      params,
      reward,
      city_id: requesterCity().id,
    })

    it('escrows the held goods from their own city and refuses unknown guilds, services and system players', async () => {
      await rejects(post(GuildServiceCode.ORDER, 'pirates' as GuildCode, {}), GuildError.UNKNOWN_GUILD)
      await rejects(post('merchants.smuggling' as GuildServiceCode, GuildCode.MERCHANTS, {}), GuildError.UNKNOWN_SERVICE)
      const fortification = await post(GuildServiceCode.FORTIFICATION, GuildCode.WARDENS, {
        city_id: requesterCity().id,
        defense_code: DefenseCode.TURRET,
        count: 1,
      })
      assert.equal(fortification.escrow.water >= 3_000, true)
      assert.equal(world.stockOf(requesterCity()).water, 100_000 - fortification.escrow.water)

      world.memberships.get(requester_id)!.system_controlled = true
      await rejects(post(GuildServiceCode.ORDER, GuildCode.MERCHANTS, {
        city_id: requesterCity().id,
        resources: { plastic: 1 },
      }), GuildError.SYSTEM_PLAYER)
    })

    it('raises the requester building when the member delivers a « Surélévation », keeping the Atelier busy', async () => {
      setBuilding(requesterCity(), BuildingCode.RELIQUARY, 5)
      const job = await post(GuildServiceCode.RAISE, GuildCode.BUILDERS, {
        city_id: requesterCity().id,
        building_code: BuildingCode.RELIQUARY,
      })
      await rejects(takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      }), GuildError.SERVICE_REQUIREMENT)
      setBuilding(memberCity(), BuildingCode.BUILDERS_WORKSHOP, 1)
      await takeGuildJob({
        player_id: member_id,
        job_id: job.id,
        city_id: memberCity().id,
      })
      assert.equal(world.jobs.get(job.id)?.waiting_for.payout_city_id, memberCity().id)

      await rejects(deliverGuildJob({
        player_id: requester_id,
        job_id: job.id,
      }), GuildError.NOT_TAKER)
      const delivered = await deliverGuildJob({
        player_id: member_id,
        job_id: job.id,
      })

      assert.equal(delivered.status, 'delivered')
      assert.equal(buildings.get(`${requesterCity().id}:${BuildingCode.RELIQUARY}`)?.level, 6)
      assert.deepEqual(raised.get(requesterCity().id), [ BuildingCode.RELIQUARY ])
      assert.ok((world.memberships.get(member_id)?.state.raise_busy_until ?? 0) > AT)
      await rejects(deliverGuildJob({
        player_id: member_id,
        job_id: job.id,
      }), GuildError.JOB_NOT_TAKEN)
    })

    it('transfers one technology level from a scholar two levels ahead, once a week', async () => {
      world.memberships.get(member_id)!.guild_code = GuildCode.SCHOLARS
      setTechnology(requester_id, TechnologyCode.ARCHITECTURE, 3)
      setTechnology(member_id, TechnologyCode.ARCHITECTURE, 4)
      const job = await post(GuildServiceCode.KNOWLEDGE_TRANSFER, GuildCode.SCHOLARS, { technology_code: TechnologyCode.ARCHITECTURE })

      setBuilding(memberCity(), BuildingCode.SCHOLARS_LIBRARY, 5)
      await rejects(takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      }), GuildError.SERVICE_REQUIREMENT)
      setTechnology(member_id, TechnologyCode.ARCHITECTURE, 5)
      world.memberships.get(member_id)!.state.transfer_used_at = AT - scaleGameDurationMs(TRANSFER_COOLDOWN_MS) + 1
      await rejects(takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      }), GuildError.SERVICE_REQUIREMENT)
      world.memberships.get(member_id)!.state.transfer_used_at = AT - scaleGameDurationMs(TRANSFER_COOLDOWN_MS)
      await takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      })

      await deliverGuildJob({
        player_id: member_id,
        job_id: job.id,
      })

      assert.equal(technologies.get(`${requester_id}:${TechnologyCode.ARCHITECTURE}`)?.level, 4)
      assert.equal(world.memberships.get(member_id)?.state.transfer_used_at, AT)
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
    })

    it('grants a research agreement at 2 % per Bibliothèque level for the days asked', async () => {
      world.memberships.get(member_id)!.guild_code = GuildCode.SCHOLARS
      const job = await post(GuildServiceCode.RESEARCH_AGREEMENT, GuildCode.SCHOLARS, { days: 3 })
      await rejects(takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      }), GuildError.SERVICE_REQUIREMENT)
      setBuilding(memberCity(), BuildingCode.SCHOLARS_LIBRARY, 4)
      await takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      })

      await deliverGuildJob({
        player_id: member_id,
        job_id: job.id,
      })

      assert.deepEqual(world.memberships.get(requester_id)?.state.research_agreement, {
        percent: 8,
        until: AT + scaleGameDurationMs(3 * DAY),
      })
    })

    it('fixes the expected output of a conversion at the taker Maison de négoce rate', async () => {
      world.memberships.get(member_id)!.guild_code = GuildCode.MERCHANTS
      const job = await post(GuildServiceCode.CONVERSION, GuildCode.MERCHANTS, {
        city_id: requesterCity().id,
        from: 'plastic',
        to: 'plasma',
        amount: 1_000,
      })
      await rejects(takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      }), GuildError.SERVICE_REQUIREMENT)
      setBuilding(memberCity(), BuildingCode.MERCHANTS_HOUSE, 10)
      const taken = await takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      })
      // (60 + 30) % of 1 000 plastic, plasma worth 4: 225.
      assert.deepEqual(taken.waiting_for.expected, { plasma: 225 })
      await rejects(deliverGuildJob({
        player_id: member_id,
        job_id: job.id,
      }), GuildError.NOT_DIRECT)
    })

    it('maps the raid target for the taker', async () => {
      world.memberships.get(member_id)!.guild_code = GuildCode.ARMY
      const job = await post(GuildServiceCode.COMMISSIONED_RAID, GuildCode.ARMY, { target: coordinatesOf(foeCity()) })
      await takeGuildJob({
        player_id: member_id,
        job_id: job.id,
      })
      assert.deepEqual(reveals, [ {
        player_id: member_id,
        cells: [ coordinatesOf(foeCity()) ],
        at: AT,
        source: 'guild',
      } ])
    })
  })

  describe('exclusives', () => {
    it('converts in the Maison de négoce within the daily limit', async () => {
      world.memberships.get(member_id)!.guild_code = GuildCode.MERCHANTS
      const convert = (amount: number) => convertInHouse({
        player_id: member_id,
        city_id: memberCity().id,
        from: 'plasma',
        to: 'mushroom',
        amount,
      })
      await rejects(convert(10), GuildError.BUILDING_REQUIRED)
      setBuilding(memberCity(), BuildingCode.MERCHANTS_HOUSE, 1)

      // 63 % of 100 plasma worth 4 each: 252 mushroom.
      assert.deepEqual(await convert(100), { received: 252 })
      assert.equal(world.stockOf(memberCity()).plasma, 1_000_000 - 100)
      assert.equal(world.stockOf(memberCity()).mushroom, 1_000_000 + 252)
      await rejects(convert(19_901), GuildError.CONVERSION_LIMIT)
      await rejects(convertInHouse({
        player_id: member_id,
        city_id: memberCity().id,
        from: 'plasma',
        to: 'plasma',
        amount: 1,
      }), GuildError.INVALID_PARAMS)
      await rejects(convertInHouse({
        player_id: requester_id,
        city_id: requesterCity().id,
        from: 'plasma',
        to: 'mushroom',
        amount: 1,
      }), GuildError.NOT_MEMBER)
    })

    it('raises an own building at 3 × the cost of its last level, within the Atelier limits', async () => {
      setBuilding(memberCity(), BuildingCode.RELIQUARY, 5)
      const raise = () => raiseOwnBuilding({
        player_id: member_id,
        city_id: memberCity().id,
        building_code: BuildingCode.RELIQUARY,
      })
      await rejects(raise(), GuildError.BUILDING_REQUIRED)
      setBuilding(memberCity(), BuildingCode.BUILDERS_WORKSHOP, 1)

      await raise()

      const { resource: cost } = PricingService.getBuildingLevelCost({
        code: BuildingCode.RELIQUARY,
        level: 5,
        architecture_level: 0,
      })
      assert.equal(world.stockOf(memberCity()).plastic, 1_000_000 - cost.plastic * 3)
      assert.equal(buildings.get(`${memberCity().id}:${BuildingCode.RELIQUARY}`)?.level, 6)
      await rejects(raise(), GuildError.ON_COOLDOWN)
      world.memberships.get(member_id)!.state.raise_busy_until = AT
      await rejects(raise(), GuildError.ALREADY_RAISED)
      setBuilding(memberCity(), BuildingCode.TERRAFORMING_STATION, 99)
      await rejects(raiseOwnBuilding({
        player_id: member_id,
        city_id: memberCity().id,
        building_code: BuildingCode.TERRAFORMING_STATION,
      }), GuildError.RAISE_LIMIT)
    })

    it('never raises the Agrandissement (slice 074)', async () => {
      setBuilding(memberCity(), BuildingCode.BUILDERS_WORKSHOP, 1)
      setBuilding(memberCity(), BuildingCode.CITY_EXTENSION, 6)
      await rejects(raiseOwnBuilding({
        player_id: member_id,
        city_id: memberCity().id,
        building_code: BuildingCode.CITY_EXTENSION,
      }), GuildError.INVALID_PARAMS)
      assert.equal(buildings.get(`${memberCity().id}:${BuildingCode.CITY_EXTENSION}`)?.level, 6)
    })

    it('reveals up to one hidden chain site per Cartothèque level, once a week', async () => {
      world.memberships.get(member_id)!.guild_code = GuildCode.DIGGERS
      const site = (id: string, x: number) => ({
        id,
        kind: 'private',
        owner_player_id: member_id,
        cell_id: `cell-${id}`,
        coordinates: {
          x,
          y: 3,
        },
        spawned_at: 0,
        expires_at: null,
        depleted_at: null,
        visits_left: 1,
      })
      sites.push(site('a', 1), site('b', 2), site('c', 3))
      known.add('3:3')
      const reveal = () => revealWithMapper({
        player_id: member_id,
        city_id: memberCity().id,
      })
      await rejects(reveal(), GuildError.BUILDING_REQUIRED)
      setBuilding(memberCity(), BuildingCode.DIGGERS_MAPPER, 1)

      assert.deepEqual(await reveal(), { revealed: 1 })
      assert.deepEqual((reveals[0] as { cells: Coordinates[] }).cells, [ {
        x: 1,
        y: 3,
      } ])
      await rejects(reveal(), GuildError.ON_COOLDOWN)
    })
  })
})
