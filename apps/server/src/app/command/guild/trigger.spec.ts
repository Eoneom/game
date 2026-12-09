import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import {
  guildAllowsEmptyTransport,
  guildAllowsReinforce,
  guildAttackFinished,
  guildCollected,
  guildDefensesLost,
  guildDeliveryLost,
  guildExpeditionResolved,
  guildExploreArrived,
  guildIsDelivery,
  guildSpySucceeded,
  guildStationed,
  guildTransportArrived,
} from '#app/command/guild/trigger'
import { AppService } from '#app/service'
import { GuildWorld } from '#app/test-support/guild-world'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import {
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import { REPAIR_SERVICE_WINDOW_MS } from '#core/guild/constant/rules'
import type {
  GuildJob,
  GuildJobParams,
  GuildJobWaiting,
} from '#core/guild/type'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import type { Resource } from '#shared/resource'

const AT = 5_000_000
const REWARD = 2_000
const NOTHING: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

type Extra = Record<string, Record<string, unknown>>

describe('guild completion triggers (slice 056 §3, §5)', () => {
  let world: GuildWorld
  let requester_id: string
  let member_id: string
  let other_id: string
  const movements: MovementEntity[] = []
  const troops = new Map<string, TroopEntity>()
  const fog_reveals: unknown[] = []
  const spy_copies: unknown[] = []
  const fragments: unknown[] = []
  const defense_added: unknown[] = []
  let repair_level = 0

  const requesterCity = () => [ ...world.cities.values() ].find(city => city.player_id === requester_id)!
  const otherRequesterCity = () => [ ...world.cities.values() ].filter(city => city.player_id === requester_id)[1]
  const memberCity = () => [ ...world.cities.values() ].find(city => city.player_id === member_id)!
  const cellOf = (city: { cell_id: string }) => world.cells.get(city.cell_id)!
  const water = (city: { cell_id: string }) => world.stocks.get(city.cell_id)!.water

  /** Merges extra repository members into the world's repository. */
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

  const takenJob = (service_code: GuildServiceCode, params: GuildJobParams, waiting_for: GuildJobWaiting, guild_code = GuildCode.MERCHANTS): GuildJob => {
    const job: GuildJob = {
      id: `job-${world.jobs.size + 1}`,
      faction_code: FactionCode.THE_CONFEDERATION,
      guild_code,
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
      posted_at: AT - 1_000,
      taken_at: AT - 500,
      deadline_at: AT + 1_000_000,
      resolved_at: null,
      waiting_for,
    }
    world.jobs.set(job.id, job)
    return job
  }

  const arriving = ({
    destination,
    resources = NOTHING,
    carriers = 1,
  }: { destination: Coordinates, resources?: Resource, carriers?: number }) => {
    const movement = MovementEntity.create({
      id: `move-${movements.length + 1}`,
      player_id: member_id,
      action: MovementAction.TRANSPORT,
      origin: cellOf(memberCity()).coordinates,
      destination,
      started_at: AT - 1_000,
      arrive_at: AT,
      resources,
    })
    movements.push(movement)
    const troop = TroopEntity.create({
      id: `troop-${movement.id}`,
      player_id: member_id,
      cell_id: null,
      code: TroopCode.LIGHT_TRANSPORTER,
      count: carriers,
      movement_id: movement.id,
    })
    troops.set(troop.id, troop)
    return {
      movement,
      troops: [ troop ],
    }
  }

  beforeEach(() => {
    movements.length = 0
    troops.clear()
    fog_reveals.length = 0
    spy_copies.length = 0
    fragments.length = 0
    defense_added.length = 0
    repair_level = 0
    world = new GuildWorld()
    requester_id = world.addPlayer({ name: 'Requester' })
    member_id = world.addPlayer({
      name: 'Member',
      guild_code: GuildCode.MERCHANTS,
    })
    other_id = world.addPlayer({
      name: 'Other',
      faction_code: FactionCode.THE_ASH_LITURGY,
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
      stock: { water: 0 },
    })
    world.addCity({
      player_id: requester_id,
      coordinates: {
        x: 15,
        y: 5,
      },
    })
    world.addCity({
      player_id: other_id,
      coordinates: {
        x: 30,
        y: 30,
      },
    })
    world.install()
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1,
    })
    vi.spyOn(AppService, 'getRelicSpeedMultiplier').mockResolvedValue(1)
    vi.spyOn(AppService, 'getGuildSpeedMultiplier').mockResolvedValue(1)
    extend({
      movement: {
        create: async (movement: MovementEntity) => {
          movements.push(movement)
        },
        delete: async (movement_id: string) => {
          const index = movements.findIndex(movement => movement.id === movement_id)
          if (index >= 0) {
            movements.splice(index, 1)
          }
        },
      },
      troop: {
        updateOne: async (troop: TroopEntity) => {
          troops.set(troop.id, troop)
        },
      },
      report: {
        createSpyReports: async (entries: unknown[]) => {
          spy_copies.push(...entries)
        },
      },
      journal: {
        getFragment: async ({ fragment_id }: { fragment_id: string }) => fragment_id === 'missing'
          ? null
          : {
            player_id: member_id,
            fragment_id,
            acquired_at: AT - 10,
            read_at: AT - 5,
          },
        addFragment: async (fragment: unknown) => {
          fragments.push(fragment)
          return true
        },
      },
      defense: {
        addCount: async (entry: unknown) => {
          defense_added.push(entry)
        },
      },
      building: { getLevel: async () => repair_level },
    })
    Factory.setFogPort({
      reveal: async (args: unknown) => {
        fog_reveals.push(args)
      },
      // Slice 064: onward convoys plan their path with what the member knows; here, everything.
      knownCells: async () => null,
    } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('convoys', () => {
    it('delivers an order when the convoy brings the goods: the requester gets them, the member 95 % of the reward', async () => {
      const job = takenJob(GuildServiceCode.ORDER, {
        service: GuildServiceCode.ORDER,
        city_id: requesterCity().id,
        resources: {
          plastic: 500,
          mushroom: 0,
          plasma: 0,
        },
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
      })
      const { movement } = arriving({
        destination: cellOf(requesterCity()).coordinates,
        resources: {
          ...NOTHING,
          plastic: 700,
          water: 30,
        },
      })

      const outcome = await guildTransportArrived({
        player_id: member_id,
        movement,
        troops: [],
        arrived_at: AT,
      })

      assert.deepEqual(outcome, {
        kind: 'delivered',
        deposited: {
          plastic: 500,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
        remaining: {
          plastic: 200,
          mushroom: 0,
          plasma: 0,
          water: 30,
        },
      })
      assert.equal(world.stockOf(requesterCity()).plastic, 500)
      assert.equal(water(memberCity()), 1_900)
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
      assert.equal(world.memberships.get(member_id)?.state.delivered, 1)
      assert.equal(world.memberships.get(requester_id)?.state.requested_delivered, 1)
    })

    it('ignores a convoy that falls short of the order or arrives elsewhere, and members without a taken job', async () => {
      takenJob(GuildServiceCode.ORDER, {
        service: GuildServiceCode.ORDER,
        city_id: requesterCity().id,
        resources: {
          plastic: 500,
          mushroom: 0,
          plasma: 0,
        },
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
      })
      const short = arriving({
        destination: cellOf(requesterCity()).coordinates,
        resources: {
          ...NOTHING,
          plastic: 499,
        },
      })
      assert.equal(await guildTransportArrived({
        player_id: member_id,
        movement: short.movement,
        troops: [],
        arrived_at: AT,
      }), null)
      const elsewhere = arriving({
        destination: cellOf(otherRequesterCity()).coordinates,
        resources: {
          ...NOTHING,
          plastic: 900,
        },
      })
      assert.equal(await guildTransportArrived({
        player_id: member_id,
        movement: elsewhere.movement,
        troops: [],
        arrived_at: AT,
      }), null)
      assert.equal(await guildTransportArrived({
        player_id: requester_id,
        movement: elsewhere.movement,
        troops: [],
        arrived_at: AT,
      }), null)
      assert.equal(world.stockOf(requesterCity()).plastic, 0)
    })

    it('delivers a conversion with the expected output and hands the held goods to the member', async () => {
      const job = takenJob(GuildServiceCode.CONVERSION, {
        service: GuildServiceCode.CONVERSION,
        city_id: requesterCity().id,
        from: 'plastic',
        amount: 1_000,
        to: 'mushroom',
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        expected: { mushroom: 630 },
      })
      const { movement } = arriving({
        destination: cellOf(requesterCity()).coordinates,
        resources: {
          ...NOTHING,
          mushroom: 650,
        },
      })

      const outcome = await guildTransportArrived({
        player_id: member_id,
        movement,
        troops: [],
        arrived_at: AT,
      })

      assert.equal(outcome?.kind, 'delivered')
      assert.equal(world.stockOf(requesterCity()).mushroom, 630)
      assert.deepEqual(outcome && 'remaining' in outcome ? outcome.remaining : null, {
        plastic: 1_000,
        mushroom: 20,
        plasma: 0,
        water: 0,
      })
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
    })

    it('picks up a transport at the origin, sends it on to the destination, then delivers it there', async () => {
      const origin = requesterCity()
      const destination = otherRequesterCity()
      const job = takenJob(GuildServiceCode.TRANSPORT, {
        service: GuildServiceCode.TRANSPORT,
        origin_city_id: origin.id,
        destination_city_id: destination.id,
        resources: {
          plastic: 4_000,
          mushroom: 0,
          plasma: 0,
        },
      }, {
        stage: 'pickup',
        cell_id: origin.cell_id,
        city_id: destination.id,
      }, GuildCode.HAULERS)
      const inbound = arriving({ destination: cellOf(origin).coordinates })

      assert.deepEqual(await guildAllowsEmptyTransport({
        player_id: member_id,
        destination: cellOf(origin).coordinates,
      }), true)
      assert.deepEqual(await guildTransportArrived({
        player_id: member_id,
        movement: inbound.movement,
        troops: inbound.troops,
        arrived_at: AT,
      }), { kind: 'picked_up' })

      assert.equal(movements.length, 1)
      const onward = movements[0]
      assert.notEqual(onward.id, inbound.movement.id)
      assert.deepEqual(onward.destination, cellOf(destination).coordinates)
      assert.equal(onward.resources.plastic, 4_000)
      assert.equal(troops.get(inbound.troops[0].id)?.movement_id, onward.id)
      const saved = world.jobs.get(job.id)!
      assert.equal(saved.waiting_for.stage, 'delivery')
      assert.equal(saved.waiting_for.movement_id, onward.id)
      assert.equal(saved.waiting_for.cell_id, destination.cell_id)
      assert.equal(await guildIsDelivery({
        player_id: member_id,
        movement_id: onward.id,
      }), true)

      const outcome = await guildTransportArrived({
        player_id: member_id,
        movement: onward,
        troops: inbound.troops,
        arrived_at: AT + 10_000,
      })
      assert.equal(outcome?.kind, 'delivered')
      assert.equal(world.stockOf(destination).plastic, 4_000)
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
    })

    it('leaves a transport at the origin when the carriers cannot hold the goods', async () => {
      const origin = requesterCity()
      takenJob(GuildServiceCode.TRANSPORT, {
        service: GuildServiceCode.TRANSPORT,
        origin_city_id: origin.id,
        destination_city_id: otherRequesterCity().id,
        resources: {
          plastic: 40_000,
          mushroom: 0,
          plasma: 0,
        },
      }, {
        stage: 'pickup',
        cell_id: origin.cell_id,
        city_id: otherRequesterCity().id,
      }, GuildCode.HAULERS)
      const inbound = arriving({ destination: cellOf(origin).coordinates })

      assert.equal(await guildTransportArrived({
        player_id: member_id,
        movement: inbound.movement,
        troops: inbound.troops,
        arrived_at: AT,
      }), null)
      assert.deepEqual(movements.map(movement => movement.id), [ inbound.movement.id ])
    })

    it('a lost delivery reopens the job with a strike for the member', async () => {
      const job = takenJob(GuildServiceCode.TRANSPORT, {
        service: GuildServiceCode.TRANSPORT,
        origin_city_id: requesterCity().id,
        destination_city_id: otherRequesterCity().id,
        resources: {
          plastic: 10,
          mushroom: 0,
          plasma: 0,
        },
      }, {
        stage: 'delivery',
        movement_id: 'convoy',
        cell_id: otherRequesterCity().cell_id,
        city_id: otherRequesterCity().id,
      }, GuildCode.HAULERS)

      await guildDeliveryLost({
        player_id: member_id,
        movement_id: 'another',
        at: AT,
      })
      assert.equal(world.jobs.get(job.id)?.status, 'taken')

      await guildDeliveryLost({
        player_id: member_id,
        movement_id: 'convoy',
        at: AT,
      })
      const reopened = world.jobs.get(job.id)!
      assert.equal(reopened.status, 'open')
      assert.equal(reopened.taker_id, null)
      assert.equal(reopened.waiting_for.stage, 'pickup')
      assert.deepEqual(world.memberships.get(member_id)?.strikes.at, [ AT ])
      assert.equal(world.memberships.get(member_id)?.state.failed, 1)
      assert.equal(world.memberships.get(requester_id)?.state.requested_failed, 1)
    })

    it('collects wreckage for « Récupération » and sends it on to the requester city', async () => {
      const wreck = {
        x: 20,
        y: 20,
      }
      world.addCity({
        player_id: other_id,
        coordinates: wreck,
      })
      const wreck_cell = [ ...world.cells.values() ].find(cell => cell.coordinates.x === 20 && cell.coordinates.y === 20)!
      const job = takenJob(GuildServiceCode.SALVAGE, {
        service: GuildServiceCode.SALVAGE,
        cell: wreck,
        city_id: requesterCity().id,
      }, {
        stage: 'pickup',
        cell_id: wreck_cell.id,
        city_id: requesterCity().id,
      }, GuildCode.SHADOWS)
      const inbound = arriving({ destination: wreck })
      const collected = {
        ...NOTHING,
        plastic: 80,
        plasma: 5,
      }

      assert.equal(await guildCollected({
        player_id: requester_id,
        movement: inbound.movement,
        troops: inbound.troops,
        collected,
        arrived_at: AT,
      }), false)
      assert.equal(await guildCollected({
        player_id: member_id,
        movement: inbound.movement,
        troops: inbound.troops,
        collected,
        arrived_at: AT,
      }), true)
      const [ onward ] = movements
      assert.deepEqual(onward.resources, collected)
      assert.deepEqual(onward.destination, cellOf(requesterCity()).coordinates)
      assert.equal(world.jobs.get(job.id)?.waiting_for.stage, 'delivery')
    })
  })

  describe('stays, attacks, spies, expeditions and scouting', () => {
    it('times a fortification from the arrival and starts the stay of an assisted build', async () => {
      const fortification = takenJob(GuildServiceCode.FORTIFICATION, {
        service: GuildServiceCode.FORTIFICATION,
        city_id: requesterCity().id,
        defense_code: DefenseCode.TURRET,
        count: 2,
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        complete_at: null,
      }, GuildCode.WARDENS)
      vi.spyOn(AppService, 'getGuildBonuses').mockResolvedValue({ defense_duration: 0.5 } as never)
      extend({
        troop: {
          listInCell: async () => [ TroopEntity.create({
            id: 'engineers',
            player_id: member_id,
            cell_id: requesterCity().cell_id,
            code: TroopCode.BUILDERS_ENGINEER,
            count: 3,
            movement_id: null,
          }) ],
        },
      })
      const build = takenJob(GuildServiceCode.ASSISTED_BUILD, {
        service: GuildServiceCode.ASSISTED_BUILD,
        city_id: requesterCity().id,
        hours: 6,
        engineers: 3,
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        stay_since: null,
      }, GuildCode.BUILDERS)

      await guildStationed({
        player_id: member_id,
        city_id: requesterCity().id,
        arrived_at: AT,
      })

      const complete_at = world.jobs.get(fortification.id)?.waiting_for.complete_at
      assert.ok(typeof complete_at === 'number' && complete_at > AT)
      assert.equal(world.jobs.get(build.id)?.waiting_for.stay_since, AT)
      assert.equal(await guildAllowsReinforce({
        player_id: member_id,
        city_id: requesterCity().id,
      }), false)
    })

    it('allows a paid reinforcement into the requester city only', async () => {
      takenJob(GuildServiceCode.PAID_REINFORCEMENT, {
        service: GuildServiceCode.PAID_REINFORCEMENT,
        city_id: requesterCity().id,
        min_power: 100,
        hours: 6,
      }, {
        city_id: requesterCity().id,
        cell_id: requesterCity().cell_id,
        stay_since: null,
      }, GuildCode.ARMY)

      assert.equal(await guildAllowsReinforce({
        player_id: member_id,
        city_id: requesterCity().id,
      }), true)
      assert.equal(await guildAllowsReinforce({
        player_id: member_id,
        city_id: otherRequesterCity().id,
      }), false)
      assert.equal(await guildAllowsEmptyTransport({
        player_id: member_id,
        destination: cellOf(requesterCity()).coordinates,
      }), false)
    })

    it('delivers a commissioned raid on a victorious attack on the target only', async () => {
      const target = [ ...world.cities.values() ].find(city => city.player_id === other_id)!
      const job = takenJob(GuildServiceCode.COMMISSIONED_RAID, {
        service: GuildServiceCode.COMMISSIONED_RAID,
        target_city_id: target.id,
      }, {
        city_id: target.id,
        cell_id: target.cell_id,
        target_player_id: other_id,
      }, GuildCode.ARMY)

      await guildAttackFinished({
        player_id: member_id,
        target_city_id: target.id,
        winner: BattleWinner.DEFENDER,
        at: AT,
      })
      await guildAttackFinished({
        player_id: member_id,
        target_city_id: null,
        winner: BattleWinner.ATTACKER,
        at: AT,
      })
      await guildAttackFinished({
        player_id: member_id,
        target_city_id: requesterCity().id,
        winner: BattleWinner.ATTACKER,
        at: AT,
      })
      assert.equal(world.jobs.get(job.id)?.status, 'taken')

      await guildAttackFinished({
        player_id: member_id,
        target_city_id: target.id,
        winner: BattleWinner.ATTACKER,
        at: AT,
      })
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
    })

    it('copies a successful spy report to the requester as an unread report of their own', async () => {
      const target = [ ...world.cities.values() ].find(city => city.player_id === other_id)!
      const job = takenJob(GuildServiceCode.COMMISSIONED_SPY, {
        service: GuildServiceCode.COMMISSIONED_SPY,
        target: cellOf(target).coordinates,
        target_player_id: other_id,
      }, {
        cell_id: target.cell_id,
        target_player_id: other_id,
      }, GuildCode.SHADOWS)
      const entry = {
        report: ReportEntity.create({
          id: 'spy-report',
          type: ReportType.SPY,
          was_read: true,
          player_id: member_id,
          troops: [],
          recorded_at: AT,
          origin: cellOf(memberCity()).coordinates,
          destination: cellOf(target).coordinates,
        }),
      }

      await guildSpySucceeded({
        player_id: member_id,
        target_cell_id: requesterCity().cell_id,
        entry: entry as never,
        at: AT,
      })
      assert.equal(spy_copies.length, 0)

      await guildSpySucceeded({
        player_id: member_id,
        target_cell_id: target.cell_id,
        entry: entry as never,
        at: AT,
      })
      const [ copy ] = spy_copies as { report: ReportEntity }[]
      assert.equal(copy.report.player_id, requester_id)
      assert.equal(copy.report.was_read, false)
      assert.notEqual(copy.report.id, 'spy-report')
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
    })

    it('copies every fragment the expedition found into the requester Journal', async () => {
      const job = takenJob(GuildServiceCode.COMMISSIONED_EXPEDITION, {
        service: GuildServiceCode.COMMISSIONED_EXPEDITION,
        site_id: 'site-1',
        coordinates: {
          x: 12,
          y: 12,
        },
      }, {}, GuildCode.DIGGERS)

      await guildExpeditionResolved({
        player_id: member_id,
        site_id: 'site-other',
        fragment_ids: [ 'f1' ],
        at: AT,
      })
      assert.equal(world.jobs.get(job.id)?.status, 'taken')

      await guildExpeditionResolved({
        player_id: member_id,
        site_id: 'site-1',
        fragment_ids: [
          'f1',
          'missing',
        ],
        at: AT,
      })
      assert.deepEqual(fragments, [ {
        player_id: requester_id,
        fragment_id: 'f1',
        acquired_at: AT,
        read_at: null,
      } ])
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
      const report = world.reports.find(entry => entry.metadata.event === 'delivered' && entry.metadata.role === 'requester')
      assert.equal(report?.metadata.detail, '1 fragment(s) copié(s) dans votre Journal.')
    })

    it('reveals the scouted area to the requester through the fog', async () => {
      const center = cellOf(memberCity()).coordinates
      extend({
        cell: {
          getByBounds: async () => [
            cellOf(memberCity()),
            cellOf(requesterCity()),
          ],
        },
      })
      const job = takenJob(GuildServiceCode.SCOUTING, {
        service: GuildServiceCode.SCOUTING,
        coordinates: center,
        radius: 2,
      }, { cell_id: memberCity().cell_id }, GuildCode.DIGGERS)

      await guildExploreArrived({
        player_id: member_id,
        destination: cellOf(requesterCity()).coordinates,
        at: AT,
      })
      assert.equal(fog_reveals.length, 0)

      await guildExploreArrived({
        player_id: member_id,
        destination: center,
        at: AT,
      })
      const [ reveal ] = fog_reveals as { player_id: string, cells: Coordinates[], source: string }[]
      assert.equal(reveal.player_id, requester_id)
      assert.equal(reveal.cells.length, 2)
      assert.equal(reveal.source, 'guild')
      assert.equal(world.jobs.get(job.id)?.status, 'delivered')
    })
  })

  describe('defense losses', () => {
    it('remembers the losses of the last 72 h for « Réparation », dropping older ones', async () => {
      const window = scaleGameDurationMs(REPAIR_SERVICE_WINDOW_MS)
      const membership = world.memberships.get(requester_id)!
      membership.state.defense_losses = [
        {
          city_id: requesterCity().id,
          at: AT - window - 1,
          lost: { [DefenseCode.TURRET]: 9 },
        },
        {
          city_id: requesterCity().id,
          at: AT - 10,
          lost: { [DefenseCode.TURRET]: 1 },
        },
      ]

      const restored = await guildDefensesLost({
        player_id: requester_id,
        city_id: requesterCity().id,
        lost: { [DefenseCode.RAMPART]: 4 },
        at: AT,
      })

      assert.deepEqual(restored, {})
      assert.deepEqual(world.memberships.get(requester_id)?.state.defense_losses, [
        {
          city_id: requesterCity().id,
          at: AT - 10,
          lost: { [DefenseCode.TURRET]: 1 },
        },
        {
          city_id: requesterCity().id,
          at: AT,
          lost: { [DefenseCode.RAMPART]: 4 },
        },
      ])
      assert.deepEqual(await guildDefensesLost({
        player_id: requester_id,
        city_id: requesterCity().id,
        lost: { [DefenseCode.RAMPART]: 0 },
        at: AT,
      }), {})
    })

    it('restores 5 % per Atelier de réparation level for a Gardien', async () => {
      const membership = world.memberships.get(member_id)!
      membership.guild_code = GuildCode.WARDENS
      repair_level = 4

      const restored = await guildDefensesLost({
        player_id: member_id,
        city_id: memberCity().id,
        lost: {
          [DefenseCode.TURRET]: 10,
          [DefenseCode.RAMPART]: 1,
        },
        at: AT,
      })

      assert.deepEqual(restored, { [DefenseCode.TURRET]: 2 })
      assert.deepEqual(defense_added, [ {
        player_id: member_id,
        city_id: memberCity().id,
        code: DefenseCode.TURRET,
        count: 2,
      } ])

      repair_level = 0
      assert.deepEqual(await guildDefensesLost({
        player_id: member_id,
        city_id: memberCity().id,
        lost: { [DefenseCode.TURRET]: 10 },
        at: AT,
      }), {})
    })

    it('records nothing for a system player', async () => {
      world.memberships.get(requester_id)!.system_controlled = true
      await guildDefensesLost({
        player_id: requester_id,
        city_id: requesterCity().id,
        lost: { [DefenseCode.TURRET]: 3 },
        at: AT,
      })
      assert.equal(world.memberships.get(requester_id)?.state.defense_losses, undefined)
    })
  })
})
