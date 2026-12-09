import { Factory } from '#app/factory'
import { adminCreateWorldEvent } from '#app/command/world-event/admin'
import { transitionWorldEvent } from '#app/command/world-event/lifecycle'
import { tickWorldEvents } from '#app/command/world-event/tick'
import { notifyIncomingAttack } from '#app/command/troop/movement/create'
import { WorldEventWorld } from '#app/test-support/world-event-world'
import { toWorldEventView } from '#app/query/world-event/view'
import { WorldEventService } from '#app/service/world-event'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { WorldEventError } from '#core/world-event/error'
import type { ReportWorldEventMetadata, WorldEventRecord } from '#core/world-event/type'

vi.mock('#app/command/troop/movement/create', () => ({ notifyIncomingAttack: vi.fn(async () => undefined) }))

const AT = Date.UTC(2026, 11, 3, 9, 0)
const HOUR = 3_600_000
const STARTS_AT = AT + HOUR

/** Lets the after-commit work (mist reveal) run. */
const flush = async () => {
  for (let index = 0; index < 5; index += 1) {
    await new Promise(resolve => setTimeout(resolve, 0))
  }
}

describe('drifting storms and mists (slice 071) — commands', () => {
  let world: WorldEventWorld
  let emit: ReturnType<typeof vi.fn>

  beforeEach(() => {
    world = new WorldEventWorld().install()
    world.settings.anchor_at = AT
    world.settings.scheduler_enabled = false
    emit = vi.fn()
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as never)
    vi.spyOn(Factory.getWorldEventService(), 'reloadModifiers').mockResolvedValue(undefined)
    vi.mocked(notifyIncomingAttack).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /**
   * A track along y = 15 from (9, 15) to (21, 15): a radius-5 region at 2 cells per hour for 6 h, centred on (15, 15).
   * West sits under the cloud at the start, east at the end, north never; the system city is ignored.
   */
  const setup = async (code: 'radioactive_storm' | 'mist' = 'radioactive_storm') => {
    const west = world.addPlayer({ name: 'Joueur Ouest' })
    const east = world.addPlayer({ name: 'Joueur Est' })
    const north = world.addPlayer({ name: 'Joueur Nord' })
    const system = world.addPlayer({
      name: 'Système',
      faction_code: FactionCode.THE_ASH_LITURGY,
      system_controlled: true,
    })
    const west_city = world.addCity({
      player_id: west.id,
      at: {
        x: 9,
        y: 15,
      },
      name: 'Couchant',
    })
    const east_city = world.addCity({
      player_id: east.id,
      at: {
        x: 21,
        y: 15,
      },
      name: 'Levant',
    })
    world.addCity({
      player_id: north.id,
      at: {
        x: 15,
        y: 29,
      },
      name: 'Septentrion',
    })
    world.addCity({
      player_id: system.id,
      at: {
        x: 15,
        y: 15,
      },
    })
    const event = await adminCreateWorldEvent({
      input: {
        code,
        starts_at: STARTS_AT,
        duration_minutes: 6 * 60,
        announce_lead_minutes: 30,
        region: {
          center: {
            x: 15,
            y: 15,
          },
          radius: 5,
        },
        drift: {
          heading: 90,
          speed: 2,
        },
      },
      admin_player_id: 'admin',
      at: AT,
    })
    return {
      event,
      west,
      east,
      north,
      west_city,
      east_city,
    }
  }

  const coverageEmits = () => emit.mock.calls.filter(([ name ]) => name === AppEvent.WorldEventCoverage).map(([ , payload ]) => payload)

  describe('admin', () => {
    it('centres the track on the given heart, with the imposed heading and speed', async () => {
      const { event } = await setup()
      expect(event.region).toEqual({
        center: {
          x: 9,
          y: 15,
        },
        radius: 5,
      })
      expect(event.params.drift).toEqual({
        heading: 90,
        speed: 2,
      })
    })

    it('keeps a static event with speed 0, and refuses an invalid drift', async () => {
      world.addCity({
        player_id: world.addPlayer().id,
        at: {
          x: 15,
          y: 15,
        },
      })
      const still = await adminCreateWorldEvent({
        input: {
          code: 'mist',
          region: {
            center: {
              x: 15,
              y: 15,
            },
            radius: 5,
          },
          drift: { speed: 0 },
        },
        admin_player_id: 'admin',
        at: AT,
      })
      expect(still.region?.center).toEqual({
        x: 15,
        y: 15,
      })
      expect(still.params.drift).toEqual({
        heading: 0,
        speed: 0,
      })
      for (const drift of [
        { speed: 21 },
        { speed: -1 },
        { heading: Number.NaN },
        { heading: '90' as unknown as number },
      ]) {
        await expect(adminCreateWorldEvent({
          input: {
            code: 'mist',
            region: {
              center: {
                x: 15,
                y: 15,
              },
              radius: 5,
            },
            drift,
            force: true,
          },
          admin_player_id: 'admin',
          at: AT,
        })).rejects.toThrow(WorldEventError.INVALID_DRIFT)
      }
    })

    it('picks the best heading for the admin heart when none is imposed', async () => {
      const player = world.addPlayer()
      for (let x = 5; x <= 25; x += 4) {
        world.addCity({
          player_id: player.id,
          at: {
            x,
            y: 15,
          },
        })
      }
      const event = await adminCreateWorldEvent({
        input: {
          code: 'mist',
          duration_minutes: 6 * 60,
          region: {
            center: {
              x: 15,
              y: 15,
            },
            radius: 5,
          },
        },
        admin_player_id: 'admin',
        at: AT,
      })
      // Along the line of cities, not across it (several near-horizontal candidates may sweep them all: ties go to the
      // first in seeded order).
      expect(Math.abs(((event.params.drift?.heading ?? 0) % 180) - 90)).toBeLessThanOrEqual(45)
      // A 6 h mist travels 13 to 23 cells: the whole track fits around (15, 15), whatever the heading.
      expect(event.params.drift?.speed).toBeGreaterThanOrEqual(2.25)
    })
  })

  describe('start report and tick', () => {
    it('reports the settlements on the track with their windows, then radios each reach and leave once', async () => {
      const { event, west, east, north, west_city, east_city } = await setup()
      await transitionWorldEvent({
        world_event_id: event.id,
        to: 'active',
        at: STARTS_AT,
      })
      const reports = world.reports.map(entry => ({
        player_id: entry.report.player_id,
        metadata: entry.metadata as Extract<ReportWorldEventMetadata, { kind: 'environment' }>,
      }))
      expect(reports.map(entry => entry.player_id).sort()).toEqual([
        west.id,
        east.id,
      ].sort())
      expect(reports.some(entry => entry.player_id === north.id)).toBe(false)
      const west_report = reports.find(entry => entry.player_id === west.id)?.metadata
      expect(west_report?.heading).toBe(90)
      expect(west_report?.locations[0]).toMatchObject({
        name: 'Couchant',
        from: STARTS_AT,
      })
      const east_window = reports.find(entry => entry.player_id === east.id)?.metadata.locations[0]
      expect(east_window?.from).toBeGreaterThan(STARTS_AT + 2 * HOUR)
      expect(east_window?.to).toBe(STARTS_AT + 6 * HOUR)
      // Filled at the start, without radio: the report stands for it.
      expect(world.events.get(event.id)?.state.covered).toEqual([ `city:${west_city.id}` ])
      expect(coverageEmits()).toEqual([])

      // Ticks missed until near the end: the diff against the stored list catches up.
      await tickWorldEvents({
        at: STARTS_AT + 5.9 * HOUR,
        reschedule: false,
      })
      expect(coverageEmits()).toEqual(expect.arrayContaining([
        expect.objectContaining({
          player_id: east.id,
          change: 'reached',
          location: expect.objectContaining({ id: east_city.id }),
        }),
        expect.objectContaining({
          player_id: west.id,
          change: 'left',
          location: expect.objectContaining({ id: west_city.id }),
        }),
      ]))
      expect(coverageEmits()).toHaveLength(2)
      expect(world.events.get(event.id)?.state.covered).toEqual([ `city:${east_city.id}` ])
      await tickWorldEvents({
        at: STARTS_AT + 5.95 * HOUR,
        reschedule: false,
      })
      expect(coverageEmits()).toHaveLength(2)
    })

    it('pushes the incoming attacks a leaving mist uncovers, and those still under it at the end', async () => {
      const { event, west, east, west_city, east_city } = await setup('mist')
      const attack = (id: string, destination: { x: number, y: number }) => ({
        id,
        destination,
        arrive_at: STARTS_AT + 10 * HOUR,
      })
      const incoming: Record<string, ReturnType<typeof attack>[]> = {
        [west.id]: [ attack('to-west', west_city.coordinates) ],
        [east.id]: [ attack('to-east', east_city.coordinates) ],
      }
      Object.assign(world.repository.movement, { listIncomingAttacks: vi.fn(async ({ player_id }: { player_id: string }) => incoming[player_id] ?? []) })
      await transitionWorldEvent({
        world_event_id: event.id,
        to: 'active',
        at: STARTS_AT,
      })
      await tickWorldEvents({
        at: STARTS_AT + 5.9 * HOUR,
        reschedule: false,
      })
      await flush()
      expect(vi.mocked(notifyIncomingAttack).mock.calls.map(([ args ]) => args.movement_id)).toEqual([ 'to-west' ])
      expect(vi.mocked(notifyIncomingAttack).mock.calls[0][0]).toMatchObject({
        defender_player_id: west.id,
        target_city_id: west_city.id,
      })
      await transitionWorldEvent({
        world_event_id: event.id,
        to: 'finished',
        at: STARTS_AT + 6 * HOUR,
      })
      await flush()
      expect(vi.mocked(notifyIncomingAttack).mock.calls.map(([ args ]) => args.movement_id)).toEqual([
        'to-west',
        'to-east',
      ])
    })
  })

  describe('rows at deploy', () => {
    const legacy = (status: WorldEventRecord['status'], starts_at: number): WorldEventRecord => ({
      id: `legacy-${status}`,
      kind: 'environment',
      code: 'radioactive_storm',
      status,
      source: 'scheduler',
      announce_at: starts_at - 2 * HOUR,
      starts_at,
      ends_at: starts_at + 6 * HOUR,
      finished_at: null,
      region: {
        center: {
          x: 200,
          y: 200,
        },
        radius: 13,
      },
      point: null,
      params: {},
      state: {},
      created_by_player_id: null,
      created_at: 0,
    })

    it('keeps announced and active rows without a drift static, and gives a scheduled one a track around its centre', async () => {
      world.addCity({
        player_id: world.addPlayer().id,
        at: {
          x: 20,
          y: 20,
        },
      })
      const active = legacy('active', AT - HOUR)
      const scheduled = {
        ...legacy('scheduled', AT + 3 * 24 * HOUR),
        region: {
          center: {
            x: 300,
            y: 100,
          },
          radius: 13,
        },
      }
      world.events.set(active.id, active)
      world.events.set(scheduled.id, scheduled)
      await tickWorldEvents({
        at: AT,
        reschedule: false,
      })
      expect(world.events.get(active.id)?.params.drift).toBeUndefined()
      expect(world.events.get(active.id)?.region?.center).toEqual(active.region?.center)
      const tracked = world.events.get(scheduled.id)
      expect(tracked?.params.drift?.speed).toBeGreaterThan(0)
      // Its stored centre is the heart: the track passes it at mid-event.
      const length = (tracked?.params.drift?.speed ?? 0) * 6
      const heading = ((tracked?.params.drift?.heading ?? 0) * Math.PI) / 180
      expect(Math.abs((tracked?.region?.center.x ?? 0) + (Math.sin(heading) * length) / 2 - 300)).toBeLessThanOrEqual(1)
      expect(Math.abs((tracked?.region?.center.y ?? 0) + (Math.cos(heading) * length) / 2 - 100)).toBeLessThanOrEqual(1)
      // The cache keeps the active one where it is.
      const service = new WorldEventService({} as never)
      service.loadModifiers([ active ], 1)
      expect(service.getProductionModifiers({
        x: 200,
        y: 200,
      }, AT + 4 * HOUR).storm).toBe(true)
    })
  })

  describe('effects through the cache', () => {
    it('follows the cloud: storm production, mist, spy tier and movement multiplier at the instant read', async () => {
      const { event } = await setup()
      const active = {
        ...(world.events.get(event.id) as WorldEventRecord),
        status: 'active' as const,
      }
      const service = new WorldEventService({} as never)
      service.loadModifiers([ active ], 1)
      const west = {
        x: 9,
        y: 15,
      }
      const east = {
        x: 21,
        y: 15,
      }
      expect(service.getProductionModifiers(west, STARTS_AT + 60_000).storm).toBe(true)
      expect(service.getProductionModifiers(east, STARTS_AT + 60_000).storm).toBe(false)
      expect(service.getProductionModifiers(west, STARTS_AT + 5.9 * HOUR).storm).toBe(false)
      expect(service.getProductionModifiers(east, STARTS_AT + 5.9 * HOUR).storm).toBe(true)
      expect(service.getMovementDurationMultiplier({
        x: 1,
        y: 1,
      }, east, STARTS_AT + 60_000)).toBe(1)
      expect(service.getMovementDurationMultiplier({
        x: 1,
        y: 1,
      }, east, STARTS_AT + 5.9 * HOUR)).toBe(1.25)

      const mist = {
        ...active,
        id: 'mist',
        code: 'mist' as const,
      }
      service.loadModifiers([ mist ], 1)
      expect(service.isMisted(west, STARTS_AT + 60_000)).toBe(true)
      expect(service.getEspionagePenalty(west, STARTS_AT + 60_000)).toBe(1)
      expect(service.isMisted(west, STARTS_AT + 5.9 * HOUR)).toBe(false)
      expect(service.getEspionagePenalty(west, STARTS_AT + 5.9 * HOUR)).toBe(0)
      expect(service.isMisted(east, STARTS_AT + 5.9 * HOUR)).toBe(true)
    })

    it('exposes the real-time drift and the current centre in the view', async () => {
      const { event } = await setup()
      const view = await toWorldEventView({
        ...(world.events.get(event.id) as WorldEventRecord),
        status: 'active',
      }, { faction_code: FactionCode.THE_CONFEDERATION }, STARTS_AT + 3 * HOUR)
      expect(view.region).toMatchObject({
        center: {
          x: 9,
          y: 15,
        },
        radius: 5,
        drift: {
          heading: 90,
          cells_per_hour: 2,
        },
      })
      expect(Math.abs((view.region?.current_center.x ?? 0) - 15)).toBeLessThanOrEqual(2)
    })
  })
})
