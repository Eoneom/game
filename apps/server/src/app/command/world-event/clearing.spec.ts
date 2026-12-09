import { Factory } from '#app/factory'
import { adminCreateWorldEvent } from '#app/command/world-event/admin'
import { launchClearing } from '#app/command/world-event/clearing'
import { closeEndedClearings } from '#app/command/world-event/environment'
import { transitionWorldEvent } from '#app/command/world-event/lifecycle'
import { tickWorldEvents } from '#app/command/world-event/tick'
import { notifyIncomingAttack } from '#app/command/troop/movement/create'
import type { ObjectiveRecorder } from '#app/port/objective-recorder'
import { getClearingOptions } from '#app/query/world-event/clearing-options'
import { getWorldEvent } from '#app/query/world-event/overview'
import { ProductionService } from '#app/service/production'
import { WorldEventService } from '#app/service/world-event'
import { WorldEventWorld } from '#app/test-support/world-event-world'
import { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import { WorldEventError } from '#core/world-event/error'
import type { HumanSettlement } from '#app/port/repository/world-event'
import type { ReportWorldEventMetadata, WorldEventRecord } from '#core/world-event/type'
import type { Coordinates } from '#core/world/value/coordinates'

vi.mock('#app/command/troop/movement/create', () => ({ notifyIncomingAttack: vi.fn(async () => undefined) }))

const AT = Date.UTC(2026, 11, 3, 9, 0)
const HOUR = 3_600_000
const STARTS_AT = AT + HOUR
const LAUNCH_AT = STARTS_AT + 10 * 60_000

/** Lets the after-commit work run. */
const flush = async () => {
  for (let index = 0; index < 10; index += 1) {
    await new Promise(resolve => setTimeout(resolve, 0))
  }
}

const manhattan = (a: Coordinates, b: Coordinates) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

describe('Ensemencement (slice 076)', () => {
  let world: WorldEventWorld
  let emit: ReturnType<typeof vi.fn>
  let counted: { player_id: string, counter: string }[]
  let meteorology: Record<string, number>
  let members: Record<string, string>
  let occupied: string[]
  let stocks: Map<string, ResourceStockEntity>
  let outposts: OutpostEntity[]

  beforeEach(() => {
    world = new WorldEventWorld().install()
    world.settings.anchor_at = AT
    world.settings.scheduler_enabled = false
    emit = vi.fn()
    counted = []
    meteorology = {}
    members = {}
    occupied = []
    stocks = new Map()
    outposts = []
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as never)
    vi.spyOn(Factory.getWorldEventService(), 'reloadModifiers').mockResolvedValue(undefined)
    vi.spyOn(Factory, 'getOccupationPort').mockReturnValue({ openAt: vi.fn(async ({ id }: { id: string }) => occupied.includes(id) ? { id: 'occupation' } : null) } as never)
    Factory.setObjectiveRecorder({
      count: async (args: { player_id: string, counter: string }) => {
        counted.push({
          player_id: args.player_id,
          counter: args.counter,
        })
      },
      notify: async () => undefined,
    } as unknown as ObjectiveRecorder)
    // One second of base production: one game hour is 3600 plastic, 3600 mushroom and 360 plasma.
    vi.spyOn(ProductionService, 'getCityEarningsBySecond').mockResolvedValue({
      plastic: 1,
      mushroom: 1,
      plasma: 0.1,
      water: 0,
    })
    vi.spyOn(ProductionService, 'getOutpostEarningsBySecond').mockResolvedValue({
      plastic: 0.5,
      mushroom: 0.5,
      plasma: 0,
      water: 0,
    })
    const cityOf = (settlement: HumanSettlement) => CityEntity.create({
      id: settlement.id,
      player_id: settlement.player_id,
      name: settlement.name ?? '',
      cell_id: settlement.cell_id,
    })
    const cities = () => world.settlements.filter(settlement => settlement.kind === 'city')
    const inBounds = (coordinates: Coordinates, bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => coordinates.x >= bounds.min_x
      && coordinates.x <= bounds.max_x && coordinates.y >= bounds.min_y && coordinates.y <= bounds.max_y
    const cellById = (cell_id: string) => {
      const cell = world.cells.find(candidate => candidate.id === cell_id)
      if (!cell) {
        throw new Error('cell:not-found')
      }
      return cell
    }
    Object.assign(world.repository, {
      technology: {
        getLevel: vi.fn(async ({
          player_id,
          code,
        }: { player_id: string, code: string }) => code === TechnologyCode.METEOROLOGY ? meteorology[player_id] ?? 0 : 0),
      },
      city: {
        list: vi.fn(async () => []),
        get: vi.fn(async (city_id: string) => {
          const settlement = cities().find(candidate => candidate.id === city_id)
          if (!settlement) {
            throw new Error(CityError.NOT_FOUND)
          }
          return cityOf(settlement)
        }),
        listInBounds: vi.fn(async (bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => cities()
          .filter(settlement => inBounds(settlement.coordinates, bounds))
          .map(settlement => ({
            city: cityOf(settlement),
            coordinates: settlement.coordinates,
          }))),
      },
      outpost: {
        list: vi.fn(async () => []),
        getById: vi.fn(async (outpost_id: string) => {
          const outpost = outposts.find(candidate => candidate.id === outpost_id)
          if (!outpost) {
            throw new Error('outpost:not-found')
          }
          return outpost
        }),
        listInBounds: vi.fn(async (bounds: { min_x: number, max_x: number, min_y: number, max_y: number }) => outposts
          .map(outpost => ({
            outpost,
            coordinates: cellById(outpost.cell_id).coordinates,
          }))
          .filter(entry => inBounds(entry.coordinates, bounds))),
      },
      cell: {
        ...world.repository.cell,
        getById: vi.fn(async (cell_id: string) => cellById(cell_id)),
      },
      resource_stock: {
        getByCellId: vi.fn(async ({ cell_id }: { cell_id: string }) => {
          const stock = stocks.get(cell_id)
          if (!stock) {
            throw new Error('resource-stock:not-found')
          }
          return stock
        }),
        updateOne: vi.fn(async (stock: ResourceStockEntity) => {
          stocks.set(stock.cell_id, stock)
        }),
      },
      alliance: {
        findMembership: vi.fn(async (player_id: string) => members[player_id]
          ? {
            alliance_id: members[player_id],
            player_id,
            role: 'member',
            joined_at: 0,
          }
          : null),
        listMembers: vi.fn(async (alliance_id: string) => Object.entries(members)
          .filter(([ , alliance ]) => alliance === alliance_id)
          .map(([ player_id ]) => ({
            alliance_id,
            player_id,
            role: 'member',
            joined_at: 0,
          }))),
        listTagsByPlayerIds: vi.fn(async () => []),
      },
    })
    Object.assign(world.repository.movement, { listIncomingAttacks: vi.fn(async () => []) })
    vi.mocked(notifyIncomingAttack).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const stockFor = (settlement: HumanSettlement, amount = 100_000) => {
    stocks.set(settlement.cell_id, ResourceStockEntity.create({
      id: `stock-${settlement.id}`,
      cell_id: settlement.cell_id,
      plastic: amount,
      mushroom: amount,
      plasma: amount,
      water: 0,
      last_plastic_gather: LAUNCH_AT,
      last_mushroom_gather: LAUNCH_AT,
      last_plasma_gather: LAUNCH_AT,
      last_water_gather: LAUNCH_AT,
    }))
  }

  /**
   * The drift spec's track: along y = 15 from (9, 15) to (21, 15), radius 5, 2 cells per hour for 6 h. The seeder's city
   * sits under the cloud at the start; an ally's city 3 cells east too; a stranger's city between them; the seeder's
   * other city 10 cells east is reached only after 2 h.
   */
  const setup = async (code: 'radioactive_storm' | 'mist' = 'radioactive_storm', { activate = true } = {}) => {
    const seeder = world.addPlayer({ name: 'Joueur Semeur' })
    const ally = world.addPlayer({ name: 'Joueur Allié' })
    const stranger = world.addPlayer({ name: 'Joueur Étranger' })
    members[seeder.id] = 'alliance-1'
    members[ally.id] = 'alliance-1'
    meteorology[seeder.id] = 1
    const home = world.addCity({
      player_id: seeder.id,
      at: {
        x: 9,
        y: 15,
      },
      name: 'Couchant',
    })
    const allied = world.addCity({
      player_id: ally.id,
      at: {
        x: 12,
        y: 15,
      },
      name: 'Alliée',
    })
    const foreign = world.addCity({
      player_id: stranger.id,
      at: {
        x: 10,
        y: 16,
      },
      name: 'Étrangère',
    })
    const later = world.addCity({
      player_id: seeder.id,
      at: {
        x: 19,
        y: 15,
      },
      name: 'Levant',
    })
    for (const settlement of [
      home,
      allied,
      foreign,
      later,
    ]) {
      stockFor(settlement)
    }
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
    if (activate) {
      await transitionWorldEvent({
        world_event_id: event.id,
        to: 'active',
        at: STARTS_AT,
      })
    }
    emit.mockClear()
    return {
      event,
      seeder,
      ally,
      stranger,
      home,
      allied,
      foreign,
      later,
    }
  }

  const launch = (args: { player_id: string, event: WorldEventRecord | { id: string }, from: HumanSettlement, target: { kind: string, id: string }, at?: number }) => launchClearing({
    player_id: args.player_id,
    world_event_id: args.event.id,
    city_id: args.from.id,
    target: args.target,
    at: args.at ?? LAUNCH_AT,
  })

  const city = (settlement: HumanSettlement) => ({
    kind: 'city',
    id: settlement.id,
  })

  it('opens a Trouée above the launching city: cost debited, radius 1, row, participation, counters, broadcast', async () => {
    const { event, seeder, home, allied } = await setup()
    const result = await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(home),
    })
    expect(result.cost).toEqual({
      plastic: 3600,
      mushroom: 3600,
      plasma: 360,
    })
    expect(result.clearing).toMatchObject({
      center: home.coordinates,
      radius: 1,
      starts_at: LAUNCH_AT,
      mine: true,
      player_name: 'Joueur Semeur',
    })
    // The Trouée ends when the cloud leaves the city, before the 8 h cap and the event's end.
    expect(result.clearing.ends_at).toBeGreaterThan(LAUNCH_AT)
    expect(result.clearing.ends_at).toBeLessThan(STARTS_AT + 4 * HOUR)
    expect(stocks.get(home.cell_id)).toMatchObject({
      plastic: 100_000 - 3600,
      mushroom: 100_000 - 3600,
      plasma: 100_000 - 360,
    })
    expect(world.clearings).toEqual([
      expect.objectContaining({
        world_event_id: event.id,
        player_id: seeder.id,
        launch_city_id: home.id,
        target_kind: 'city',
        target_id: home.id,
        radius: 1,
        cost: result.cost,
      }),
    ])
    expect([ ...world.participants.values() ].find(row => row.player_id === seeder.id && row.world_event_id === event.id)).toBeDefined()
    expect(counted).toEqual([
      {
        player_id: seeder.id,
        counter: 'world_events_participated',
      },
      {
        player_id: seeder.id,
        counter: 'clearings_launched',
      },
    ])
    // No report for one's own place.
    expect(world.reports.filter(entry => entry.metadata.kind === 'clearing')).toEqual([])
    await flush()
    expect(Factory.getWorldEventService().reloadModifiers).toHaveBeenCalled()
    expect(emit).toHaveBeenCalledWith(AppEvent.WorldEventClearing, expect.objectContaining({
      world_event_id: event.id,
      center: home.coordinates,
      radius: 1,
    }))
    expect(emit.mock.calls.filter(([ name ]) => name === AppEvent.WorldEventClearingNotice).map(([ , payload ]) => payload)).toEqual([
      expect.objectContaining({
        player_id: seeder.id,
        change: 'opened',
        by_player_name: null,
      }),
    ])

    // A second one counts the Ensemencement, not the participation again.
    counted = []
    await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(allied),
    })
    expect(counted).toEqual([
      {
        player_id: seeder.id,
        counter: 'clearings_launched',
      },
    ])
  })

  it('above an ally\'s city: radius 2 from Météorologie 2, a report and a notice to the ally', async () => {
    const { event, seeder, ally, home, allied } = await setup()
    meteorology[seeder.id] = 2
    const result = await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(allied),
    })
    expect(result.clearing.radius).toBe(2)
    const reports = world.reports.filter(entry => entry.metadata.kind === 'clearing')
    expect(reports).toHaveLength(1)
    expect(reports[0].report.player_id).toBe(ally.id)
    expect(reports[0].metadata as Extract<ReportWorldEventMetadata, { kind: 'clearing' }>).toMatchObject({
      kind: 'clearing',
      code: 'radioactive_storm',
      by_player_name: 'Joueur Semeur',
      target: {
        kind: 'city',
        name: 'Alliée',
        coordinates: allied.coordinates,
      },
      radius: 2,
      starts_at: LAUNCH_AT,
    })
    await flush()
    expect(emit.mock.calls.filter(([ name ]) => name === AppEvent.WorldEventClearingNotice).map(([ , payload ]) => payload)).toEqual([
      expect.objectContaining({
        player_id: seeder.id,
        by_player_name: null,
      }),
      expect.objectContaining({
        player_id: ally.id,
        by_player_name: 'Joueur Semeur',
        target: expect.objectContaining({ name: 'Alliée' }),
      }),
    ])
  })

  it('costs a quarter less at Météorologie 3, half for a mist, an outpost\'s production for a permanent outpost', async () => {
    const { event, seeder, home } = await setup('mist')
    meteorology[seeder.id] = 3
    const result = await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(home),
    })
    expect(result.cost).toEqual({
      plastic: 1350,
      mushroom: 1350,
      plasma: 135,
    })
    const outpost = OutpostEntity.create({
      id: 'outpost-1',
      player_id: seeder.id,
      cell_id: world.cellAt({
        x: 11,
        y: 14,
      }).id,
      type: OutpostType.PERMANENT,
    })
    outposts.push(outpost)
    const on_outpost = await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: {
        kind: 'outpost',
        id: outpost.id,
      },
    })
    // 1800 × 0.5 × 0.75 = 675 plastic and mushroom; the minima hold the plasma.
    expect(on_outpost.cost).toEqual({
      plastic: 675,
      mushroom: 675,
      plasma: 30,
    })
  })

  describe('refusals, in the spec\'s order', () => {
    it('refuses the wrong event, the locked technology, another\'s or an occupied launching city', async () => {
      const { event, seeder, stranger, home, foreign } = await setup()
      // Past its end.
      await expect(launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(home),
        at: STARTS_AT + 6 * HOUR,
      })).rejects.toThrow(WorldEventError.CLEARING_WRONG_EVENT)
      await expect(launch({
        player_id: stranger.id,
        event,
        from: foreign,
        target: city(foreign),
      })).rejects.toThrow(WorldEventError.CLEARING_LOCKED)
      await expect(launch({
        player_id: seeder.id,
        event,
        from: foreign,
        target: city(home),
      })).rejects.toThrow(CityError.NOT_FOUND)
      occupied.push(home.id)
      await expect(launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(home),
      })).rejects.toThrow(WorldEventError.CLEARING_CITY_OCCUPIED)
    })

    it('refuses a stranger\'s city, a temporary camp, a target out of range or not covered within the hour', async () => {
      const { event, seeder, home, foreign, later } = await setup()
      await expect(launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(foreign),
      })).rejects.toThrow(WorldEventError.CLEARING_TARGET_INVALID)
      outposts.push(OutpostEntity.create({
        id: 'camp',
        player_id: seeder.id,
        cell_id: world.cellAt({
          x: 10,
          y: 15,
        }).id,
        type: OutpostType.TEMPORARY,
      }))
      await expect(launch({
        player_id: seeder.id,
        event,
        from: home,
        target: {
          kind: 'outpost',
          id: 'camp',
        },
      })).rejects.toThrow(WorldEventError.CLEARING_TARGET_INVALID)
      const far = world.addCity({
        player_id: seeder.id,
        at: {
          x: 21,
          y: 15,
        },
        name: 'Lointaine',
      })
      expect(manhattan(far.coordinates, home.coordinates)).toBe(12)
      await expect(launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(far),
      })).rejects.toThrow(WorldEventError.CLEARING_OUT_OF_RANGE)
      await expect(launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(later),
      })).rejects.toThrow(WorldEventError.CLEARING_NOT_COVERED)
      expect(world.clearings).toEqual([])
      expect(counted).toEqual([])
    })

    it('refuses a second Trouée on the same place, a fourth one, and an empty stock', async () => {
      const { event, seeder, ally, home, allied } = await setup()
      meteorology[ally.id] = 1
      await launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(home),
      })
      // Even by an ally.
      await expect(launch({
        player_id: ally.id,
        event,
        from: allied,
        target: city(home),
      })).rejects.toThrow(WorldEventError.CLEARING_EXISTS)
      await launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(allied),
      })
      const third = world.addCity({
        player_id: seeder.id,
        at: {
          x: 11,
          y: 13,
        },
        name: 'Troisième',
      })
      const fourth = world.addCity({
        player_id: seeder.id,
        at: {
          x: 13,
          y: 16,
        },
        name: 'Quatrième',
      })
      await launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(third),
      })
      await expect(launch({
        player_id: seeder.id,
        event,
        from: home,
        target: city(fourth),
      })).rejects.toThrow(WorldEventError.CLEARING_LIMIT)
      // The ally has their own three; their stock is empty.
      stockFor(allied, 100)
      await expect(launch({
        player_id: ally.id,
        event,
        from: allied,
        target: city(fourth),
      })).rejects.toThrow(CityError.NOT_ENOUGH_RESOURCES)
    })
  })

  it('in a mist, pushes the attacks the Trouée uncovers into the disc', async () => {
    const { event, seeder, home } = await setup('mist')
    vi.mocked(notifyIncomingAttack).mockClear()
    Object.assign(world.repository.movement, {
      listIncomingAttacks: vi.fn(async () => [
        {
          id: 'to-home',
          destination: home.coordinates,
          arrive_at: STARTS_AT + 10 * HOUR,
        },
      ]),
    })
    await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(home),
    })
    await flush()
    expect(notifyIncomingAttack).toHaveBeenCalledWith(expect.objectContaining({
      defender_player_id: seeder.id,
      movement_id: 'to-home',
      target_city_id: home.id,
    }))
  })

  it('a cancelled storm refunds every Trouée to its launching city; a finished one refunds nothing', async () => {
    const { event, seeder, home, allied } = await setup()
    await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(home),
    })
    await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(allied),
    })
    expect(stocks.get(home.cell_id)?.plastic).toBe(100_000 - 7200)
    await transitionWorldEvent({
      world_event_id: event.id,
      to: 'cancelled',
      at: LAUNCH_AT + HOUR,
    })
    expect(stocks.get(home.cell_id)?.plastic).toBe(100_000)
    expect(world.clearings.every(clearing => clearing.refunded_at === LAUNCH_AT + HOUR)).toBe(true)
    // Not twice.
    await transitionWorldEvent({
      world_event_id: event.id,
      to: 'cancelled',
      at: LAUNCH_AT + 2 * HOUR,
    })
    expect(stocks.get(home.cell_id)?.plastic).toBe(100_000)

    const second = await setup()
    await launch({
      player_id: second.seeder.id,
      event: second.event,
      from: second.home,
      target: city(second.home),
    })
    await transitionWorldEvent({
      world_event_id: second.event.id,
      to: 'finished',
      at: STARTS_AT + 6 * HOUR,
    })
    expect(stocks.get(second.home.cell_id)?.plastic).toBe(100_000 - 3600)
  })

  it('closes ended Trouées once, with a notice only when the cloud still covers the place', async () => {
    const { event, seeder, home, allied } = await setup()
    const base = {
      world_event_id: event.id,
      player_id: seeder.id,
      launch_city_id: home.id,
      target_kind: 'city' as const,
      radius: 1,
      starts_at: LAUNCH_AT,
      cost: {
        plastic: 1,
        mushroom: 1,
        plasma: 1,
      },
      end_notified_at: null,
      refunded_at: null,
      created_at: LAUNCH_AT,
    }
    world.clearings.push({
      ...base,
      id: 'still-covered',
      target_id: home.id,
      center: home.coordinates,
      ends_at: LAUNCH_AT + 10 * 60_000,
    }, {
      ...base,
      id: 'not-yet',
      target_id: allied.id,
      center: allied.coordinates,
      ends_at: STARTS_AT + 5 * HOUR,
    })
    await closeEndedClearings({ at: LAUNCH_AT + 15 * 60_000 })
    await flush()
    const notices = () => emit.mock.calls.filter(([ name ]) => name === AppEvent.WorldEventClearingNotice).map(([ , payload ]) => payload)
    expect(notices()).toEqual([
      expect.objectContaining({
        player_id: seeder.id,
        change: 'closed',
        target: expect.objectContaining({ id: home.id }),
      }),
    ])
    expect(world.clearings.find(clearing => clearing.id === 'still-covered')?.end_notified_at).toBe(LAUNCH_AT + 15 * 60_000)
    expect(world.clearings.find(clearing => clearing.id === 'not-yet')?.end_notified_at).toBeNull()
    await closeEndedClearings({ at: LAUNCH_AT + 20 * 60_000 })
    await flush()
    expect(notices()).toHaveLength(1)
    // After the cloud left the ally's city: closed silently.
    await closeEndedClearings({ at: STARTS_AT + 5.5 * HOUR })
    await flush()
    expect(notices()).toHaveLength(1)
    expect(world.clearings.find(clearing => clearing.id === 'not-yet')?.end_notified_at).toBe(STARTS_AT + 5.5 * HOUR)
  })

  it('the storm\'s reach line carries the Coupole\'s multiplier and the open Trouée\'s end', async () => {
    const { event, seeder, later } = await setup()
    world.buildings.push({
      city_id: later.id,
      code: BuildingCode.RADIATION_DOME,
      level: 3,
    })
    world.clearings.push({
      id: 'over-later',
      world_event_id: event.id,
      player_id: seeder.id,
      launch_city_id: later.id,
      target_kind: 'city',
      target_id: later.id,
      center: later.coordinates,
      radius: 1,
      starts_at: STARTS_AT + 2 * HOUR,
      ends_at: STARTS_AT + 5 * HOUR,
      cost: {
        plastic: 1,
        mushroom: 1,
        plasma: 1,
      },
      end_notified_at: null,
      refunded_at: null,
      created_at: STARTS_AT + 2 * HOUR,
    })
    await tickWorldEvents({
      at: STARTS_AT + 4 * HOUR,
      reschedule: false,
    })
    const reached = emit.mock.calls
      .filter(([ name, payload ]) => name === AppEvent.WorldEventCoverage && payload.change === 'reached')
      .map(([ , payload ]) => payload)
    expect(reached).toEqual([
      expect.objectContaining({
        player_id: seeder.id,
        location: expect.objectContaining({ id: later.id }),
        production_multiplier: 0.82,
        clearing_until: STARTS_AT + 5 * HOUR,
      }),
    ])
  })

  it('lists the own and allied places the cloud covers, with windows, costs and reasons', async () => {
    const { event, seeder, home, allied, later } = await setup('radioactive_storm', { activate: false })
    await transitionWorldEvent({
      world_event_id: event.id,
      to: 'announced',
      at: STARTS_AT - 30 * 60_000,
    })
    const options = await getClearingOptions({
      player_id: seeder.id,
      world_event_id: event.id,
      city_id: home.id,
      at: STARTS_AT - 10 * 60_000,
    })
    expect(options).toMatchObject({
      radius: 1,
      remaining: 3,
      max_duration_ms: 8 * HOUR,
    })
    expect(options.targets.map(target => [
      target.id,
      target.relation,
      target.available,
      target.reason,
    ])).toEqual([
      [
        home.id,
        'mine',
        true,
        null,
      ],
      [
        later.id,
        'mine',
        false,
        'not-covered-yet',
      ],
      [
        allied.id,
        'ally',
        true,
        null,
      ],
    ])
    expect(options.targets[0]).toMatchObject({
      owner_name: 'Joueur Semeur',
      cost: {
        plastic: 3600,
        mushroom: 3600,
        plasma: 360,
      },
    })
    expect(options.targets[0].window?.from).toBe(STARTS_AT)
    expect(options.targets[1].ends_at).toBeNull()
    meteorology[seeder.id] = 0
    await expect(getClearingOptions({
      player_id: seeder.id,
      world_event_id: event.id,
      city_id: home.id,
      at: STARTS_AT,
    })).rejects.toThrow(WorldEventError.CLEARING_LOCKED)
  })

  it('the event view lists the open Trouées, flagging the viewer\'s own, with the Embellie-ready effects', async () => {
    const { event, seeder, ally, home } = await setup()
    await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(home),
    })
    const mine = await getWorldEvent({
      player_id: seeder.id,
      world_event_id: event.id,
      at: LAUNCH_AT + 60_000,
    })
    expect(mine.clearings).toEqual([
      expect.objectContaining({
        center: home.coordinates,
        radius: 1,
        player_name: 'Joueur Semeur',
        mine: true,
      }),
    ])
    expect(mine.effects).toMatchObject({ polarity: 'harmful' })
    const theirs = await getWorldEvent({
      player_id: ally.id,
      world_event_id: event.id,
      at: LAUNCH_AT + 60_000,
    })
    expect(theirs.clearings.map(clearing => clearing.mine)).toEqual([ false ])
    // Ended: no longer listed.
    const later = await getWorldEvent({
      player_id: seeder.id,
      world_event_id: event.id,
      at: STARTS_AT + 5 * HOUR,
    })
    expect(later.clearings).toEqual([])
  })

  it('the modifier cache leaves the Trouée\'s cells out of the storm, and only them', async () => {
    const { event, seeder, home } = await setup()
    await launch({
      player_id: seeder.id,
      event,
      from: home,
      target: city(home),
    })
    const active = world.events.get(event.id) as WorldEventRecord
    const service = new WorldEventService({} as never)
    service.loadModifiers([ active ], 1, world.clearings)
    const neighbour = {
      x: 11,
      y: 15,
    }
    expect(service.getProductionModifiers(home.coordinates, LAUNCH_AT + 60_000).storm).toBe(false)
    expect(service.getProductionModifiers({
      x: 10,
      y: 15,
    }, LAUNCH_AT + 60_000).storm).toBe(false)
    expect(service.getProductionModifiers(neighbour, LAUNCH_AT + 60_000).storm).toBe(true)
    // Before it opened, the cell was stormed.
    expect(service.getProductionModifiers(home.coordinates, LAUNCH_AT - 60_000).storm).toBe(true)
    // The reload reads the Trouées of storms and mists; a refunded one no longer counts.
    const reloadClearings = vi.fn(async () => world.clearings.map(clearing => ({
      ...clearing,
      refunded_at: LAUNCH_AT,
    })))
    const reloaded = new WorldEventService({
      reload: async () => [ active ],
      reloadClearings,
    } as never)
    await reloaded.reloadModifiers()
    expect(reloadClearings).toHaveBeenCalledWith([ event.id ])
    expect(reloaded.getProductionModifiers(home.coordinates, LAUNCH_AT + 60_000).storm).toBe(true)
  })
})
