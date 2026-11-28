import { Factory } from '#adapter/factory'
import {
  adminCreateWorldEvent, adminCancelWorldEvent, adminStartWorldEventNow 
} from '#app/command/world-event/admin'
import {
  finishWorldEventEarly, transitionWorldEvent 
} from '#app/command/world-event/lifecycle'
import { planWorldEvents } from '#app/command/world-event/plan'
import {
  checkStoryTriggers, triggerStoryEvent 
} from '#app/command/world-event/story'
import { tickWorldEvents } from '#app/command/world-event/tick'
import { spawnHordeWave } from '#app/command/world-event/horde'
import { finishTroopCaravanMovement } from '#app/command/troop/movement/finish/caravan'
import { postWorldEventAnnouncement } from '#app/command/communication/chat/post'
import { createCommunicationAbuseReport } from '#app/command/communication/abuse-report/create'
import { spawnSite } from '#app/command/site/spawn'
import { sizeHordeFor } from '#app/query/world-event/horde-sizing'
import { WorldEventWorld } from '#app/test-support/world-event-world'
import type { ObjectiveRecorder } from '#app/port/objective-recorder'
import type { RelicWorldPort } from '#app/port/relic-world'
import type { Repository } from '#app/port/repository/generic'
import { AbuseReportKind } from '#core/communication/abuse-report/kind'
import { CommunicationError } from '#core/communication/error'
import { ChatMessageEntity } from '#core/communication/chat/entity'
import { AppEvent } from '#core/events'
import { ExchangeResource } from '#core/exchange/value/resource'
import { FactionCode } from '#core/faction/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { WorldEventError } from '#core/world-event/error'
import type { WorldEventRecord } from '#core/world-event/type'

vi.mock('#app/command/site/spawn', () => ({ spawnSite: vi.fn(async () => []) }))
vi.mock('#app/query/world-event/horde-sizing', () => ({
  sizeHordeFor: vi.fn(async () => ({
    city_power: 400,
    horde_power: 200,
    troops: [
      {
        code: 'penitent_horde',
        count: 4,
      },
    ],
    defender_stacks: [],
  })),
}))
vi.mock('#app/command/troop/movement/create', () => ({ notifyIncomingAttack: vi.fn(async () => undefined) }))
vi.mock('#app/command/troop/movement/shared', () => ({
  createReturnBaseTrip: vi.fn(async ({ resources }: { resources: unknown }) => ({
    base_movement: {
      id: 'return-id',
      resources,
    },
    base_arrive_at: 9_999_999_999_999,
  })),
}))

const AT = Date.UTC(2026, 10, 28, 12, 0)
const HOUR = 3_600_000

describe('world events (slice 053) — commands', () => {
  let world: WorldEventWorld
  let counted: { player_id: string, counter: string, delta?: number }[]
  let emit: ReturnType<typeof vi.fn>

  beforeEach(() => {
    world = new WorldEventWorld().install()
    vi.mocked(sizeHordeFor).mockClear()
    world.settings.anchor_at = AT - 10 * 24 * HOUR
    counted = []
    Factory.setObjectiveRecorder({
      count: async (args: { player_id: string, counter: string, delta?: number }) => {
        counted.push(args)
      },
      notify: async () => undefined,
    } as unknown as ObjectiveRecorder)
    emit = vi.fn()
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as never)
    vi.spyOn(Factory.getWorldEventService(), 'reloadModifiers').mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(spawnSite).mockClear()
  })

  const humans = (count: number) => Array.from({ length: count }, (_, index) => {
    const player = world.addPlayer({ name: `Joueur ${index}` })
    world.addCity({
      player_id: player.id,
      at: {
        x: 10 + index,
        y: 10,
      },
    })
    return player
  })

  describe('lifecycle', () => {
    it('creates an admin storm with calendar defaults, announces it once, starts and finishes it, even when job and tick both run', async () => {
      humans(3)
      const event = await adminCreateWorldEvent({
        input: {
          code: 'radioactive_storm',
          announce_lead_minutes: 60,
        },
        admin_player_id: 'admin',
        at: AT,
      })
      expect(event.status).toBe('scheduled')
      expect(event.region?.radius).toBeGreaterThanOrEqual(5)
      expect(world.jobs.filter(job => job.queue === 'transition').map(job => job.args.to)).toEqual([
        'announced',
        'active',
        'finished',
      ])

      expect(await transitionWorldEvent({
        world_event_id: event.id,
        to: 'announced',
        at: event.announce_at,
      })).toBe('announced')
      expect(await transitionWorldEvent({
        world_event_id: event.id,
        to: 'announced',
        at: event.announce_at,
      })).toBeNull()
      expect(world.chat.filter(message => message.kind === 'system')).toHaveLength(1)

      await tickWorldEvents({
        at: event.starts_at,
        reschedule: false,
      })
      expect(world.events.get(event.id)?.status).toBe('active')
      // The players with a city inside the region got a notice.
      expect(world.reports.some(entry => 'kind' in entry.metadata && entry.metadata.kind === 'environment')).toBe(true)
      expect(await transitionWorldEvent({
        world_event_id: event.id,
        to: 'active',
        at: event.starts_at,
      })).toBeNull()

      await transitionWorldEvent({
        world_event_id: event.id,
        to: 'finished',
        at: event.ends_at,
      })
      expect(world.events.get(event.id)?.status).toBe('finished')
      expect(world.chat.map(message => message.body)).toContain('La tempête radioactive s\'est dissipée.')
      expect(emit).toHaveBeenCalledWith(AppEvent.WorldEventUpdated, expect.objectContaining({
        world_event_id: event.id,
        status: 'finished',
      }))
    })

    it('refuses an overlapping horde unless forced, and a horde without the Liturgy player', async () => {
      humans(3)
      await expect(adminCreateWorldEvent({
        input: { code: 'ash_night' },
        admin_player_id: 'admin',
        at: AT,
      })).rejects.toThrow(WorldEventError.INVALID_SCHEDULE)
      world.addPlayer({
        name: 'Harrow',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      await adminCreateWorldEvent({
        input: { code: 'ash_night' },
        admin_player_id: 'admin',
        at: AT,
      })
      await expect(adminCreateWorldEvent({
        input: { code: 'ash_night' },
        admin_player_id: 'admin',
        at: AT,
      })).rejects.toThrow(WorldEventError.OVERLAP)
      // A storm cannot start while the horde is announced.
      await expect(adminCreateWorldEvent({
        input: { code: 'radioactive_storm' },
        admin_player_id: 'admin',
        at: AT,
      })).rejects.toThrow(WorldEventError.OVERLAP)
      const forced = await adminCreateWorldEvent({
        input: {
          code: 'radioactive_storm',
          force: true,
        },
        admin_player_id: 'admin',
        at: AT,
      })
      expect(forced.status).toBe('scheduled')
    })

    it('cancels a horde: pending horde movements and their jobs go, no reward, « Événement annulé »', async () => {
      const [ player ] = humans(1)
      const harrow = world.addPlayer({
        name: 'Harrow',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      const event = await adminCreateWorldEvent({
        input: {
          code: 'ash_night',
          announce_lead_minutes: 0,
        },
        admin_player_id: 'admin',
        at: AT,
      })
      await adminStartWorldEventNow({
        world_event_id: event.id,
        at: AT,
      })
      expect(world.jobs.filter(job => job.queue === 'wave')).toHaveLength(6)
      await spawnHordeWave({
        world_event_id: event.id,
        wave: 0,
        at: AT,
      })
      const movements = [ ...world.movements.values() ]
      expect(movements).toHaveLength(1)
      expect(movements[0].player_id).toBe(harrow.id)
      expect(movements[0].world_event_id).toBe(event.id)
      expect(movements[0].destination).toEqual({
        x: 10,
        y: 10,
      })
      expect(player).toBeTruthy()

      await adminCancelWorldEvent({
        world_event_id: event.id,
        at: AT + HOUR,
      })
      expect(world.events.get(event.id)?.status).toBe('cancelled')
      expect(world.movements.size).toBe(0)
      expect(world.troops.size).toBe(0)
      expect(world.cancelled_jobs).toEqual([ movements[0].id ])
      expect(world.chat.map(message => message.body).some(body => body.startsWith('Événement annulé'))).toBe(true)
    })
  })

  describe('horde waves', () => {
    it('attacks every human city once per wave, never system cities, with an arrival after the warning lead', async () => {
      humans(2)
      const harrow = world.addPlayer({
        name: 'Harrow',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      world.addCity({
        player_id: harrow.id,
        at: {
          x: 25,
          y: 25,
        },
      })
      const event = await adminCreateWorldEvent({
        input: {
          code: 'ash_night',
          announce_lead_minutes: 0,
        },
        admin_player_id: 'admin',
        at: AT,
      })
      await adminStartWorldEventNow({
        world_event_id: event.id,
        at: AT,
      })
      await spawnHordeWave({
        world_event_id: event.id,
        wave: 0,
        at: AT,
      })
      // A retried job spawns nothing more.
      await spawnHordeWave({
        world_event_id: event.id,
        wave: 0,
        at: AT,
      })
      expect(world.movements.size).toBe(2)
      expect(vi.mocked(sizeHordeFor)).toHaveBeenCalledTimes(2)
      for (const movement of world.movements.values()) {
        expect(movement.action).toBe(MovementAction.ATTACK)
        expect(movement.destination).not.toEqual({
          x: 25,
          y: 25,
        })
      }
      const finishes = world.jobs.filter(job => job.queue === 'movement-finish')
      expect(finishes.every(job => (job.args.execute_at as number) > AT)).toBe(true)
      const state = world.events.get(event.id)?.state
      expect(state?.waves?.[0]).toMatchObject({
        wave: 1,
        cities: 2,
      })
      expect(state?.horde_value_sent).toBeGreaterThan(0)
      expect(emit).toHaveBeenCalledWith(AppEvent.WorldEventHordeWave, expect.objectContaining({
        wave: 1,
        wave_count: 6,
      }))
    })
  })

  describe('story events', () => {
    it('fires a relic story event once, refuses a mismatched relic or power, and applies its effects', async () => {
      humans(2)
      expect(await triggerStoryEvent({
        code: 'story_resonance',
        relic_code: 'ostrel_prism',
        power_id: 'prism.focus',
        at: AT,
      })).toEqual({ fired: false })
      expect(await triggerStoryEvent({
        code: 'story_resonance',
        relic_code: 'ostrel_prism',
        power_id: 'prism.resonance',
        at: AT,
      })).toEqual({ fired: true })
      expect(await triggerStoryEvent({
        code: 'story_resonance',
        relic_code: 'ostrel_prism',
        power_id: 'prism.resonance',
        at: AT,
      })).toEqual({ fired: false })

      const event = [ ...world.events.values() ][0]
      expect(event).toMatchObject({
        kind: 'story',
        source: 'story',
        status: 'scheduled',
        announce_at: AT,
        starts_at: AT,
      })
      await transitionWorldEvent({
        world_event_id: event.id,
        to: 'active',
        at: AT,
      })
      expect(world.unlocked).toEqual([ 'frag.world.4' ])
      expect(vi.mocked(spawnSite)).toHaveBeenCalledWith(expect.objectContaining({
        type: 'laboratory',
        count: 3,
      }))
      const story_reports = world.reports.filter(entry => 'kind' in entry.metadata && entry.metadata.kind === 'story')
      expect(story_reports).toHaveLength(2)
      expect(world.chat.map(message => message.body)).toContain('La note : Cette nuit, à la même seconde, tous les inducteurs du monde vacillent.')
    })

    it('fires `after_days` and `server_counter` triggers from the tick, once', async () => {
      humans(1)
      world.settings.anchor_at = AT - 4 * 24 * HOUR
      world.counters.fragments_found = 300
      const fired = await checkStoryTriggers({ at: AT })
      expect(fired).toContain('story_first_ruins')
      expect(fired).toContain('story_emergency_broadcast')
      expect(fired).not.toContain('story_ash_bells')
      expect(await checkStoryTriggers({ at: AT })).toEqual([])
    })

    it('starts the Nuit des cendres 48 h after the bells', async () => {
      humans(3)
      world.addPlayer({
        name: 'Harrow',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      world.counters.site_events_resolved = 1000
      await checkStoryTriggers({ at: AT })
      const bells = [ ...world.events.values() ].find(event => event.code === 'story_ash_bells') as WorldEventRecord
      await transitionWorldEvent({
        world_event_id: bells.id,
        to: 'active',
        at: bells.starts_at,
      })
      const horde = [ ...world.events.values() ].find(event => event.code === 'ash_night')
      expect(horde?.source).toBe('story')
      expect(horde!.starts_at - bells.starts_at).toBeGreaterThan(0)
      expect(world.unlocked).toContain('frag.world.3')
    })
  })

  describe('caravan', () => {
    const caravanAt = async (resource: ExchangeResource) => {
      const event = await adminCreateWorldEvent({
        input: {
          code: 'merchant_caravan',
          announce_lead_minutes: 0,
          point: {
            x: 20,
            y: 20,
          },
          params: { resource },
        },
        admin_player_id: 'admin',
        at: AT,
      })
      await adminStartWorldEventNow({
        world_event_id: event.id,
        at: AT,
      })
      return world.events.get(event.id) as WorldEventRecord
    }

    const send = (player_id: string, plastic: number) => {
      const movement = MovementEntity.create({
        id: `caravan-${plastic}-${player_id}`,
        player_id,
        action: MovementAction.CARAVAN,
        origin: {
          x: 10,
          y: 10,
        },
        destination: {
          x: 20,
          y: 20,
        },
        resources: {
          plastic,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
      })
      world.movements.set(movement.id, movement)
      const troop = TroopEntity.create({
        id: `troop-${movement.id}`,
        player_id,
        cell_id: null,
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 10,
        movement_id: movement.id,
      })
      world.troops.set(troop.id, troop)
      return movement
    }

    it('fixes prices from the fallback and demand from active players, sells within the player cap and counts', async () => {
      const [ seller ] = humans(2)
      const caravan = await caravanAt(ExchangeResource.PLASTIC)
      expect(caravan.params.prices?.[FactionCode.THE_CONFEDERATION]).toBe(10)
      expect(caravan.params.total_lots).toBe(60)
      expect(caravan.params.player_cap).toBe(10)

      const movement = send(seller.id, 1500)
      const { base_movement } = await finishTroopCaravanMovement({
        player_id: seller.id,
        movement_id: movement.id,
        arrived_at: AT + HOUR,
      })
      expect((base_movement as unknown as { resources: { plastic: number, water: number } }).resources).toEqual({
        plastic: 500,
        mushroom: 0,
        plasma: 0,
        water: 100,
      })
      expect(world.events.get(caravan.id)?.state.sold_lots).toBe(10)
      const report = world.reports.find(entry => 'lots_sold' in entry.metadata)?.metadata
      expect(report).toMatchObject({
        lots_sold: 10,
        price: 10,
        water: 100,
        unsold_lots: 5,
      })
      expect(counted).toEqual(expect.arrayContaining([
        {
          player_id: seller.id,
          counter: 'caravan_sales',
        },
        {
          player_id: seller.id,
          counter: 'water_earned',
          delta: 100,
        },
        {
          player_id: seller.id,
          counter: 'world_events_participated',
        },
      ]))

      // The cap is spent: a second trip sells nothing and brings everything back.
      const again = send(seller.id, 300)
      await finishTroopCaravanMovement({
        player_id: seller.id,
        movement_id: again.id,
        arrived_at: AT + 2 * HOUR,
      })
      expect(world.events.get(caravan.id)?.state.sold_lots).toBe(10)
    })

    it('sells nothing after the caravan left', async () => {
      const [ seller ] = humans(1)
      const caravan = await caravanAt(ExchangeResource.PLASTIC)
      const movement = send(seller.id, 500)
      await finishTroopCaravanMovement({
        player_id: seller.id,
        movement_id: movement.id,
        arrived_at: caravan.ends_at + 1,
      })
      expect(world.events.get(caravan.id)?.state.sold_lots ?? 0).toBe(0)
      expect(counted).toEqual([])
    })
  })

  describe('crashed convoy and « Résurgence »', () => {
    it('places a visible stash on a cell without wreckage, finishes early when emptied and removes the rest at the end', async () => {
      humans(3)
      const event = await adminCreateWorldEvent({
        input: {
          code: 'crashed_convoy',
          announce_lead_minutes: 0,
        },
        admin_player_id: 'admin',
        at: AT,
      })
      await adminStartWorldEventNow({
        world_event_id: event.id,
        at: AT,
      })
      const started = world.events.get(event.id) as WorldEventRecord
      expect(started.point).not.toBeNull()
      const rows = [ ...world.wreckage.storage.values() ]
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        visible: true,
        world_event_id: event.id,
      })
      await Factory.getWorldEventPort().onWreckageEmptied({
        world_event_id: event.id,
        at: AT + HOUR,
      })
      expect(world.events.get(event.id)?.status).toBe('finished')
      expect(world.wreckage.storage.size).toBe(0)
      expect(world.chat.map(message => message.body)).toContain('Le convoi écrasé a été entièrement vidé.')
    })

    it('asks slice 050 for the surfacing site and ends it without a winner', async () => {
      humans(3)
      const surfaceSite = vi.fn(async ({
        relic_code,
        cell,
        world_event_id,
      }: { relic_code: string, cell: { x: number, y: number }, world_event_id: string }) => ({
        id: 'site-id',
        coordinates: cell,
        relic_code,
        world_event_id,
      }))
      const endSurfacing = vi.fn(async () => undefined)
      vi.spyOn(Factory, 'getRelicWorldPort').mockReturnValue({
        pickSurfacingCandidate: vi.fn(async () => 'strain_heart'),
        surfaceSite,
        endSurfacing,
      } as unknown as RelicWorldPort)
      const event = await adminCreateWorldEvent({
        input: {
          code: 'relic_surfacing',
          announce_lead_minutes: 0,
        },
        admin_player_id: 'admin',
        at: AT,
      })
      await adminStartWorldEventNow({
        world_event_id: event.id,
        at: AT,
      })
      expect(surfaceSite).toHaveBeenCalledWith(expect.objectContaining({
        relic_code: 'strain_heart',
        world_event_id: event.id,
      }))
      expect(world.events.get(event.id)?.state.relic_code).toBe('strain_heart')
      const ends_at = world.events.get(event.id)!.ends_at
      await transitionWorldEvent({
        world_event_id: event.id,
        to: 'finished',
        at: ends_at,
      })
      expect(endSurfacing).toHaveBeenCalledWith({
        world_event_id: event.id,
        at: ends_at,
      })
    })

    it('ignores an early finish of an unknown or inactive event', async () => {
      await finishWorldEventEarly({
        world_event_id: '00000000-0000-4000-8000-000000000000',
        at: AT,
      })
      expect(world.chat).toEqual([])
    })
  })

  describe('scheduler', () => {
    it('plans one event per code from the anchor, and nothing while paused', async () => {
      humans(3)
      world.addPlayer({
        name: 'Harrow',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      vi.spyOn(Factory, 'getRelicWorldPort').mockReturnValue({ pickSurfacingCandidate: vi.fn(async () => null) } as unknown as RelicWorldPort)
      world.settings.scheduler_enabled = false
      expect(await planWorldEvents({ at: AT })).toEqual([])
      world.settings.scheduler_enabled = true
      const planned = await planWorldEvents({ at: AT })
      const codes = planned.map(event => event.code)
      expect(codes).toEqual(expect.arrayContaining([
        'ash_night',
        'radioactive_storm',
        'mist',
        'merchant_caravan',
        'crashed_convoy',
      ]))
      expect(codes).not.toContain('relic_surfacing')
      // Nothing environmental or opportunistic starts during the horde.
      const horde = planned.find(event => event.code === 'ash_night')!
      for (const event of planned.filter(candidate => candidate.code !== 'ash_night')) {
        expect(event.starts_at < horde.announce_at || event.starts_at >= horde.ends_at).toBe(true)
      }
      expect(await planWorldEvents({ at: AT })).toEqual([])
    })
  })

  describe('chat announcements', () => {
    it('stores a system message without author and fans it out to everyone', async () => {
      const message = await postWorldEventAnnouncement({
        body: 'La caravane est repartie.',
        at: AT,
      })
      expect(message).toMatchObject({
        kind: 'system',
        author: null,
      })
      expect(world.chat[0]).toMatchObject({
        author_id: null,
        kind: 'system',
        channel: 'global',
      })
      expect(emit).toHaveBeenCalledWith(AppEvent.ChatMessage, expect.objectContaining({
        excluded_player_ids: [],
        message,
      }))
    })

    it('refuses to report a system message', async () => {
      const [ reporter ] = humans(1)
      const repository = world.repository as unknown as Record<string, unknown>
      repository.chat_message = {
        getById: vi.fn(async () => ChatMessageEntity.create({
          id: 'm1',
          channel: 'global',
          author_id: null,
          body: 'La caravane est repartie.',
          created_at: AT,
          kind: 'system',
        })),
      }
      repository.alliance = { findMembership: vi.fn(async () => null) }
      vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
      await expect(createCommunicationAbuseReport({
        reporter_id: reporter.id,
        kind: AbuseReportKind.CHAT,
        message_id: 'm1',
      })).rejects.toThrow(CommunicationError.REPORT_INVALID)
    })
  })
})
