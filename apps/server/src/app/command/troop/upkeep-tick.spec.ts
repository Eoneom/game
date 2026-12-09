import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import type { JobQueue } from '#app/port/job-queue'
import type { PlayerUpkeepReading } from '#app/service/upkeep'
import { gameHourMs } from '#app/service/upkeep'
import { UpkeepWorld } from '#app/test-support/upkeep-world'
import {
  runUpkeepTick,
  tickUpkeep,
} from '#app/command/troop/upkeep-tick'
import { upkeepTickIntervalMs } from '#app/scheduling/intervals'
import { AppEvent } from '#core/events'
import { TroopCode } from '#core/troop/constant/code'
import { UPKEEP_FREE_PERIOD_MS } from '#core/troop/constant/upkeep'
import {
  EMPTY_DESERTION_PENDING,
  initialUpkeepState,
  type PlayerUpkeepState,
} from '#core/troop/upkeep'
import type { UpkeepUpdatedPayload } from '#core/troop/view'

const upkeep = vi.hoisted(() => ({ readings: new Map<string, PlayerUpkeepReading>() }))

vi.mock('#app/service/upkeep', async importOriginal => ({
  ...await importOriginal<typeof import('#app/service/upkeep')>(),
  readUpkeep: vi.fn(async () => upkeep.readings),
}))

const T0 = 50_000_000_000
const HOME = {
  x: 10,
  y: 10,
}
const SECOND_HOME = {
  x: 14,
  y: 10,
}

/** A row charged up to `T0`, past its grace period. */
const charging = (overrides: Partial<PlayerUpkeepState> = {}): PlayerUpkeepState => ({
  ...initialUpkeepState({
    player_id: 'p1',
    at: T0 - 100 * gameHourMs(),
    free_period_ms: 0,
  }),
  charged_at: T0,
  hour_started_at: T0,
  ...overrides,
})

describe('troop.upkeep tick (slice 077 §2, §3)', () => {
  let world: UpkeepWorld
  const HOUR = gameHourMs()
  const MINUTE = HOUR / 60

  const notices = (): (UpkeepUpdatedPayload & { player_id: string })[] =>
    world.eventsNamed(AppEvent.UpkeepUpdated) as (UpkeepUpdatedPayload & { player_id: string })[]
  const row = (player_id = 'p1'): PlayerUpkeepState => world.upkeep_rows.get(player_id) as PlayerUpkeepState
  const kinds = (): string[] => world.upkeep_reports.map(entry => entry.metadata.kind)

  beforeEach(() => {
    world = new UpkeepWorld()
    world.addPlayer('p1')
    world.addPlayer('ai', { system_controlled: true })
    world.addCity('c1', 'p1', HOME)
    world.addCity('c2', 'p1', SECOND_HOME)
    world.addCity('c-ai', 'ai', {
      x: 30,
      y: 30,
    })
    world.install()
    upkeep.readings = new Map()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const read = (player_id: string, rate: number, cities: { city_id: string, production_per_hour: number, mushroom: number }[]) => {
    upkeep.readings.set(player_id, world.reading({
      player_id,
      rate,
      raw: rate * 2,
      cities,
    }))
  }

  it('creates a missing row 72 h ahead, stores the rates and charges nothing before charge_from', async () => {
    read('p1', 1_000, [ {
      city_id: 'c1',
      production_per_hour: 2_000,
      mushroom: 5_000,
    } ])

    const result = await tickUpkeep({ at: T0 })

    assert.equal(row().charge_from, T0 + UPKEEP_FREE_PERIOD_MS)
    assert.equal(row().rate_per_hour, 1_000)
    assert.equal(row().raw_rate_per_hour, 2_000)
    assert.equal(row().mushroom_production_per_hour, 2_000)
    assert.equal(row().carry, 0)
    assert.deepEqual(world.debits, [ [] ])
    assert.equal(result.debited, 0)
    assert.deepEqual(notices(), [])
  })

  it('charges the game time elapsed with the carry, spread by production', async () => {
    world.upkeep_rows.set('p1', charging({ carry: 0.4 }))
    read('p1', 1_000, [
      {
        city_id: 'c1',
        production_per_hour: 1_500,
        mushroom: 5_000,
      },
      {
        city_id: 'c2',
        production_per_hour: 500,
        mushroom: 5_000,
      },
    ])

    await tickUpkeep({ at: T0 + MINUTE })

    // 1 000 / 60 + 0.4 = 17.07: 17 whole units, 0.07 carried.
    const debits = world.debits[0]
    assert.equal(debits.reduce((sum, debit) => sum + debit.amount, 0), 17)
    assert.deepEqual(debits.map(debit => debit.amount), [
      13,
      4,
    ])
    assert.ok(Math.abs(row().carry - 1 / 15) < 1e-9)
    assert.equal(row().hour_owed, 17)
    assert.equal(row().hour_paid, 17)
    assert.equal(row().charged_at, T0 + MINUTE)
  })

  it('tells a real Player on the first charged tick', async () => {
    world.upkeep_rows.set('p1', charging({
      charge_from: T0 + MINUTE / 2,
    }))
    read('p1', 6_000, [ {
      city_id: 'c1',
      production_per_hour: 10_000,
      mushroom: 5_000,
    } ])

    await tickUpkeep({ at: T0 + MINUTE })

    // Only the half minute after charge_from is owed.
    assert.equal(world.debits[0][0].amount, 50)
    assert.deepEqual(notices().map(notice => notice.alert), [ 'charged' ])
    assert.equal(notices()[0].player_id, 'p1')
    assert.equal(notices()[0].status, 'fed')
  })

  it('starts a Shortage when the stocks cannot pay, with the first possible desertion 6 h later', async () => {
    world.upkeep_rows.set('p1', charging())
    read('p1', 6_000, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 40,
    } ])

    await tickUpkeep({ at: T0 + MINUTE })

    assert.equal(row().shortage_since, T0 + MINUTE)
    assert.equal(row().hour_owed, 100)
    assert.equal(row().hour_paid, 40)
    assert.deepEqual(kinds(), [ 'shortage' ])
    assert.equal(world.upkeep_reports[0].metadata.desertion_from, T0 + MINUTE + 6 * HOUR)
    assert.deepEqual(notices().map(notice => notice.alert), [ 'shortage' ])
    assert.equal(notices()[0].status, 'shortage')
  })

  it('warns once of low reserves, and re-arms the warning above 24 h of reserves', async () => {
    world.upkeep_rows.set('p1', charging())
    // Deficit 2 000/h on 20 000 mushroom: 10 h of reserves.
    read('p1', 3_000, [ {
      city_id: 'c1',
      production_per_hour: 1_000,
      mushroom: 20_000,
    } ])

    await tickUpkeep({ at: T0 + MINUTE })
    await tickUpkeep({ at: T0 + 2 * MINUTE })

    assert.deepEqual(kinds(), [ 'low_reserves' ])
    assert.equal(world.upkeep_reports[0].metadata.reserves_hours, 10)
    assert.equal(world.upkeep_reports[0].metadata.deficit_per_hour, 2_000)
    assert.equal(row().low_reserves_warned, true)
    assert.deepEqual(notices().map(notice => notice.alert), [ 'low_reserves' ])

    read('p1', 3_000, [ {
      city_id: 'c1',
      production_per_hour: 1_000,
      mushroom: 60_000,
    } ])
    await tickUpkeep({ at: T0 + 3 * MINUTE })
    assert.equal(row().low_reserves_warned, false)
  })

  it('charges System-controlled Players without any report or event', async () => {
    world.upkeep_rows.set('ai', charging({ player_id: 'ai' }))
    read('ai', 6_000, [ {
      city_id: 'c-ai',
      production_per_hour: 0,
      mushroom: 10,
    } ])

    await tickUpkeep({ at: T0 + MINUTE })

    assert.equal(row('ai').shortage_since, T0 + MINUTE)
    assert.deepEqual(world.upkeep_reports, [])
    assert.deepEqual(notices(), [])
  })

  it('tells a status change without a radio line', async () => {
    world.upkeep_rows.set('p1', charging({
      rate_per_hour: 1_000,
      mushroom_production_per_hour: 2_000,
      low_reserves_warned: true,
    }))
    read('p1', 3_000, [ {
      city_id: 'c1',
      production_per_hour: 1_000,
      mushroom: 1_000_000,
    } ])

    await tickUpkeep({ at: T0 + MINUTE })

    assert.deepEqual(notices().map(notice => [
      notice.status,
      notice.alert,
    ]), [ [
      'deficit',
      null,
    ] ])
  })

  it('keeps the grace period: no desertion in the first 6 game hours of a Shortage', async () => {
    world.addTroops('p1', HOME, TroopCode.LEGIONNAIRE, 1_000)
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 2 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 25,
    }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])

    const result = await tickUpkeep({ at: T0 })

    assert.equal(result.evaluated, 1)
    assert.equal(world.stackAt('p1', HOME)[TroopCode.LEGIONNAIRE], 1_000)
    assert.equal(row().desertion_pending.last_coverage, 0.25)
    assert.equal(row().hour_owed, 0)
    assert.equal(row().hour_started_at, T0)
    assert.deepEqual(kinds(), [])
  })

  it('makes units desert after the grace, reports the first desertion at once and keeps home rows at 0', async () => {
    world.addTroops('p1', HOME, TroopCode.LEGIONNAIRE, 1_000)
    world.addTroops('p1', SECOND_HOME, TroopCode.EXPLORER, 1)
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 7 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 0,
    }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])

    await tickUpkeep({ at: T0 })

    // 4 % of 1 001 stationed units at 0 % coverage: 40 deserters, the larger stack first.
    const losses = world.upkeep_reports[0].metadata.losses
    assert.deepEqual(kinds(), [ 'desertion' ])
    assert.equal(losses.reduce((sum, loss) => sum + loss.count, 0), 40)
    assert.equal(world.upkeep_reports[0].metadata.desertion_rate_per_hour, 0.04)
    const deserted = 1_000 - (world.stackAt('p1', HOME)[TroopCode.LEGIONNAIRE] ?? 0) + 1 - (world.stackAt('p1', SECOND_HOME)[TroopCode.EXPLORER] ?? 0)
    assert.equal(deserted, 40)
    assert.equal(row().desertion_pending.first_reported, true)
    assert.equal(row().desertion_reported_at, T0)
    assert.deepEqual(notices().map(notice => [
      notice.alert,
      notice.deserted,
    ]), [ [
      'desertion',
      40,
    ] ])
    // A desertion is not a battle loss: no objective counter.
    assert.deepEqual(world.counters.filter(entry => entry.counter === 'units_lost'), [])
  })

  it('sends a desertion summary every 6 game hours while the Shortage lasts', async () => {
    world.addTroops('p1', HOME, TroopCode.LEGIONNAIRE, 1_000)
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 20 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 50,
      desertion_reported_at: T0 - 6 * HOUR,
      desertion_pending: {
        ...EMPTY_DESERTION_PENDING,
        first_reported: true,
        total: 100,
        losses: [ {
          code: TroopCode.LEGIONNAIRE,
          count: 100,
          coordinates: HOME,
        } ],
        coverages: [ 0.5 ],
      },
    }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])

    await tickUpkeep({ at: T0 })

    assert.deepEqual(kinds(), [ 'desertion' ])
    const summary = world.upkeep_reports[0].metadata
    assert.equal(summary.losses[0].count, 120)
    assert.deepEqual(summary.coverages, [
      0.5,
      0.5,
    ])
    assert.equal(summary.total_deserted, 120)
    assert.equal(summary.period_start, T0 - 6 * HOUR)
    assert.deepEqual(row().desertion_pending.losses, [])
    assert.deepEqual(notices().map(notice => notice.alert), [ null ])
  })

  it('ends the Shortage on a fully paid hour, with the last summary and « Ravitaillement rétabli »', async () => {
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 10 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 100,
      desertion_reported_at: T0 - 2 * HOUR,
      desertion_pending: {
        ...EMPTY_DESERTION_PENDING,
        first_reported: true,
        total: 60,
        losses: [ {
          code: TroopCode.LEGIONNAIRE,
          count: 20,
          coordinates: HOME,
        } ],
        coverages: [ 0.8 ],
        last_coverage: 0.8,
      },
    }))
    read('p1', 1_000, [ {
      city_id: 'c1',
      production_per_hour: 5_000,
      mushroom: 1_000,
    } ])

    await tickUpkeep({ at: T0 })

    assert.deepEqual(kinds(), [
      'desertion',
      'restored',
    ])
    assert.equal(world.upkeep_reports[1].metadata.total_deserted, 60)
    assert.equal(world.upkeep_reports[1].metadata.period_start, T0 - 10 * HOUR)
    assert.equal(row().shortage_since, null)
    assert.deepEqual(row().desertion_pending, EMPTY_DESERTION_PENDING)
    assert.deepEqual(notices().map(notice => notice.alert), [ 'restored' ])
  })

  it('spares units in a battle and carriers reserved by an Order', async () => {
    world.addTroops('p1', HOME, TroopCode.LEGIONNAIRE, 500)
    world.addTroops('p1', SECOND_HOME, TroopCode.LIGHT_TRANSPORTER, 500)
    world.battle_cells = [ world.cellAt(HOME).id ]
    world.reserve(SECOND_HOME, TroopCode.LIGHT_TRANSPORTER, 480)
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 7 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 0,
    }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])

    await tickUpkeep({ at: T0 })

    assert.equal(world.stackAt('p1', HOME)[TroopCode.LEGIONNAIRE], 500)
    // 40 owed, only 20 transporters are free.
    assert.equal(world.stackAt('p1', SECOND_HOME)[TroopCode.LIGHT_TRANSPORTER], 480)
  })

  it('leaves an emptied Field post\'s cargo as Wreckage and closes the post', async () => {
    const field = {
      x: 20,
      y: 20,
    }
    const post = world.addPost({
      id: 'post-1',
      player_id: 'p1',
      coordinates: field,
      troops: [ {
        code: TroopCode.EXPLORER,
        count: 1,
      } ],
      at: T0 - 8 * HOUR,
    })
    world.posts.set(post.id, {
      ...post,
      cargo: {
        plastic: 30,
        mushroom: 20,
        plasma: 0,
        water: 0,
      },
    })
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 7 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 0,
      // A carried fraction: the single unit deserts this hour.
      desertion_carry: 0.97,
    }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])

    await tickUpkeep({ at: T0 })

    assert.deepEqual(world.stackAt('p1', field), {})
    assert.equal([ ...world.troops.values() ].some(troop => troop.cell_id === world.cellAt(field).id), false)
    assert.deepEqual(world.wreckage_added, [ {
      cell_id: world.cellAt(field).id,
      amounts: {
        plastic: 30,
        mushroom: 20,
        plasma: 0,
      },
    } ])
    assert.equal(world.posts.has('post-1'), false)
  })

  it('ends an Occupation whose garrison loses its last combat unit', async () => {
    world.addPlayer('owner')
    world.addCity('c-owner', 'owner', {
      x: 40,
      y: 40,
    })
    world.addTroops('p1', {
      x: 40,
      y: 40,
    }, TroopCode.LEGIONNAIRE, 1)
    world.occupy({
      id: 'occ-1',
      place: {
        kind: 'city',
        id: 'c-owner',
      },
      occupier_player_id: 'p1',
      at: T0 - 50 * HOUR,
    })
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 7 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 0,
      // A carried fraction: the single unit deserts this hour.
      desertion_carry: 0.97,
    }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])

    await tickUpkeep({ at: T0 })

    assert.equal(world.occupations.get('occ-1')?.end_reason, 'abandoned')
  })

  it('logs a failed hourly evaluation and goes on', async () => {
    world.upkeep_rows.set('p1', charging({
      shortage_since: T0 - 7 * HOUR,
      hour_started_at: T0 - HOUR,
      hour_owed: 100,
      hour_paid: 0,
    }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])
    vi.mocked(world.repository.player_upkeep.listStationed).mockRejectedValueOnce(new Error('database:lost'))

    const result = await tickUpkeep({ at: T0 })

    assert.equal(result.evaluated, 0)
  })

  it('skips the evaluation of a row that disappeared', async () => {
    world.upkeep_rows.set('p1', charging({ hour_started_at: T0 - HOUR }))
    read('p1', 0, [ {
      city_id: 'c1',
      production_per_hour: 0,
      mushroom: 0,
    } ])
    vi.mocked(world.repository.player_upkeep.get).mockResolvedValueOnce(null)

    const result = await tickUpkeep({ at: T0 })

    assert.equal(result.evaluated, 1)
  })

  it('reschedules itself a game minute later, even after a failure', async () => {
    const scheduleTroopUpkeep = vi.fn(async () => 'job')
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleTroopUpkeep } as unknown as JobQueue)
    vi.mocked(world.repository.player_upkeep.listAll).mockRejectedValueOnce(new Error('database:lost'))

    await runUpkeepTick({ at: T0 })
    await runUpkeepTick({ at: T0 + 1 })

    assert.deepEqual(scheduleTroopUpkeep.mock.calls, [
      [ { execute_at: T0 + upkeepTickIntervalMs() } ],
      [ { execute_at: T0 + 1 + upkeepTickIntervalMs() } ],
    ])
  })
})
