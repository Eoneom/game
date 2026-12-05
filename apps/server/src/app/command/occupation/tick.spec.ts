import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { runOccupationTick } from '#app/command/occupation/tick'
import { OccupationWorld } from '#app/test-support/occupation-world'
import { AppEvent } from '#core/events'
import {
  OCCUPATION_IMMUNITY_MS,
  OCCUPATION_TICK_MS,
  SABOTAGE_REPORT_INTERVAL_MS,
} from '#core/occupation/constant'
import { TroopCode } from '#core/troop/constant/code'
import {
  gameTimeScale,
  scaleGameDurationMs,
} from '#shared/game-time-scale'

vi.mock('#app/command/combat/apply-battle-outcomes', () => ({
  creditMilitaryValue: vi.fn(async () => undefined),
  recordBattleStats: vi.fn(async () => []),
  notifyBattleObjectives: vi.fn(async () => undefined),
}))

vi.mock('#app/command/communication/report/create-battle', () => ({
  createBattleReports: vi.fn(async () => ({
    attacker_report_id: 'report-attacker',
    defender_report_id: 'report-defender',
    reinforcement_reports: [],
  })),
}))

const T0 = 10_000_000
/** One game hour in real time. */
const HOUR = 60 * 60 * 1000 / gameTimeScale
const CITY = {
  kind: 'city' as const,
  id: 'city-owner',
}
const HOME = {
  x: 10,
  y: 10,
}
const OCCUPIER_HOME = {
  x: 20,
  y: 10,
}

describe('occupation tick (slice 070 §5.1, §5.2)', () => {
  let world: OccupationWorld

  beforeEach(() => {
    world = new OccupationWorld()
    world.addPlayer('owner')
    world.addPlayer('occupier')
    world.addPlayer('ally')
    world.addCity(CITY.id, 'owner', HOME)
    world.addCity('city-occupier', 'occupier', OCCUPIER_HOME)
    world.addCity('city-ally', 'ally', {
      x: 30,
      y: 10,
    })
    world.install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const occupation = () => [ ...world.occupations.values() ][0]

  it('raises the resistance by 2 an hour under « Normale » with a garrison at the requirement, and carries the sabotage fraction', async () => {
    // 12 shock troopers: 12 × (14 + 6) = 240 = the full militia (10) × 24, coverage 1.
    world.addTroops('occupier', HOME, TroopCode.SHOCK_TROOPER, 12)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
    })

    await runOccupationTick({ at: T0 + HOUR })

    assert.ok(Math.abs(occupation().resistance - 12) < 1e-6)
    assert.equal(occupation().resistance_at, T0 + HOUR)
    // 0.5 % of 12 units an hour: 0.06 unit owed, no unit lost yet.
    assert.ok(Math.abs(occupation().sabotage_carry - 0.06) < 1e-9)
    assert.deepEqual(world.stackAt('occupier', HOME), { [TroopCode.SHOCK_TROOPER]: 12 })
    assert.deepEqual(world.jobsNamed('occupation.tick'), [ { execute_at: T0 + HOUR + scaleGameDurationMs(OCCUPATION_TICK_MS) } ])
    const updated = world.eventsNamed(AppEvent.OccupationUpdated) as { player_id: string, alert: string | null }[]
    assert.deepEqual(updated.map(event => event.player_id).sort(), [
      'occupier',
      'owner',
    ])
    assert.ok(updated.every(event => event.alert === null))
  })

  it('angers the population at +7 an hour when the garrison covers half the requirement', async () => {
    world.addTroops('occupier', HOME, TroopCode.SHOCK_TROOPER, 6)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
    })

    await runOccupationTick({ at: T0 + HOUR })

    assert.ok(Math.abs(occupation().resistance - 17) < 1e-6)
  })

  it('sabotages combat units from the largest stacks first, allies included, carriers spared, counted as units lost', async () => {
    world.ally('alliance-1', [
      'occupier',
      'ally',
    ])
    world.addTroops('occupier', HOME, TroopCode.LEGIONNAIRE, 100)
    world.addTroops('ally', HOME, TroopCode.LEGIONNAIRE, 100)
    world.addTroops('occupier', HOME, TroopCode.SHOCK_TROOPER, 50)
    world.addTroops('occupier', HOME, TroopCode.LIGHT_TRANSPORTER, 20)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      resistance: 50,
    })

    await runOccupationTick({ at: T0 + HOUR })

    // Resistance 50: 2 % an hour of 250 combat units = 5, taken one at a time from the largest stacks.
    assert.deepEqual(world.stackAt('occupier', HOME), {
      [TroopCode.LEGIONNAIRE]: 97,
      [TroopCode.SHOCK_TROOPER]: 50,
      [TroopCode.LIGHT_TRANSPORTER]: 20,
    })
    assert.deepEqual(world.stackAt('ally', HOME), { [TroopCode.LEGIONNAIRE]: 98 })
    const lost = Object.fromEntries(world.battle_record_deltas.map(delta => [
      delta.player_id,
      delta.units_lost,
    ]))
    assert.deepEqual(lost, {
      occupier: 3,
      ally: 2,
    })
    assert.deepEqual(occupation().sabotage_pending, { [TroopCode.LEGIONNAIRE]: 5 })
    // The report waits for the end of the 6 h period.
    assert.equal(world.sabotage_reports.length, 0)
  })

  it('reports the sabotage of the period every 6 hours to both sides, then starts a new period', async () => {
    world.addTroops('occupier', HOME, TroopCode.LEGIONNAIRE, 100)
    const reported_at = T0 + HOUR - scaleGameDurationMs(SABOTAGE_REPORT_INTERVAL_MS)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      resistance: 50,
      sabotage_pending: { [TroopCode.LEGIONNAIRE]: 4 },
      sabotage_reported_at: reported_at,
      sabotage_reported_resistance: 30,
    })

    await runOccupationTick({ at: T0 + HOUR })

    assert.equal(world.sabotage_reports.length, 2)
    const receivers = world.reports.filter(report => world.sabotage_reports.some(entry => entry.report_id === report.id)).map(report => report.player_id)
    assert.deepEqual(receivers.sort(), [
      'occupier',
      'owner',
    ])
    const metadata = world.sabotage_reports[0].metadata
    assert.deepEqual(metadata.losses, [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 6,
      },
    ])
    assert.equal(metadata.resistance_from, 30)
    assert.equal(metadata.period_start, reported_at)
    assert.equal(metadata.period_end, T0 + HOUR)
    assert.deepEqual(occupation().sabotage_pending, {})
    assert.equal(occupation().sabotage_reported_at, T0 + HOUR)
  })

  it('abandons the occupation when sabotage kills the last combat unit: carriers go home, the répit starts', async () => {
    world.addTroops('occupier', HOME, TroopCode.LEGIONNAIRE, 1)
    world.addTroops('occupier', HOME, TroopCode.LIGHT_TRANSPORTER, 3)
    world.stocks.set(world.cellAt(HOME).id, {
      plastic: 100,
      mushroom: 0,
      plasma: 0,
      water: 0,
    })
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      resistance: 50,
      tribute: {
        plastic: 40.7,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
    })

    // 2 % an hour for 50 hours: the single legionnaire is owed.
    const at = T0 + 50 * HOUR
    await runOccupationTick({ at })

    assert.equal(occupation().end_reason, 'abandoned')
    assert.equal(occupation().ended_at, at)
    assert.deepEqual(occupation().tribute, {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    })
    // The tribute returns to the place, whole units.
    assert.equal(world.stockAt(HOME).plastic, 140)
    assert.equal(world.stateOf(CITY).immune_until, at + OCCUPATION_IMMUNITY_MS)
    assert.deepEqual(world.stackAt('occupier', HOME), {})
    const [ trip ] = world.movementsOf('occupier')
    assert.deepEqual(trip.destination, OCCUPIER_HOME)
    assert.deepEqual(world.cargoTroops(trip.id), { [TroopCode.LIGHT_TRANSPORTER]: 3 })
    const ended = world.eventsNamed(AppEvent.OccupationEnded) as { player_id: string, reason: string }[]
    assert.deepEqual(ended.map(event => event.player_id).sort(), [
      'occupier',
      'owner',
    ])
    assert.ok(ended.every(event => event.reason === 'abandoned'))
  })

  it('starts the revolt by itself in the tick that fills the gauge', async () => {
    world.addTroops('occupier', HOME, TroopCode.SHOCK_TROOPER, 5)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      resistance: 99,
    })

    await runOccupationTick({ at: T0 + HOUR })

    // 10 militia doubled at resistance 100 against 5 shock troopers: the population wins.
    assert.equal(world.battles.length, 1)
    assert.equal(world.battles[0].context, 'revolt')
    assert.equal(world.battles[0].attacker_player_id, 'owner')
    assert.equal(occupation().end_reason, 'revolt')
    assert.deepEqual(world.stackAt('occupier', HOME), {})
  })

  it('alerts the occupier alone when the resistance reaches 75', async () => {
    world.addTroops('occupier', HOME, TroopCode.SHOCK_TROOPER, 12)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      resistance: 74,
    })

    await runOccupationTick({ at: T0 + HOUR })

    const alerts = (world.eventsNamed(AppEvent.OccupationUpdated) as { player_id: string, alert: string | null }[])
      .filter(event => event.alert !== null)
    assert.deepEqual(alerts.map(event => [
      event.player_id,
      event.alert,
    ]), [ [
      'occupier',
      'resistance_high',
    ] ])
  })

  it('alerts the occupier when sabotage takes the coverage below 1', async () => {
    // 10 legionnaires: 260 power for 240 required; one lost leaves 234.
    world.addTroops('occupier', HOME, TroopCode.LEGIONNAIRE, 10)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      resistance: 50,
      sabotage_carry: 0.9,
    })

    await runOccupationTick({ at: T0 + HOUR })

    assert.deepEqual(world.stackAt('occupier', HOME), { [TroopCode.LEGIONNAIRE]: 9 })
    const alerts = (world.eventsNamed(AppEvent.OccupationUpdated) as { player_id: string, alert: string | null }[])
      .filter(event => event.alert !== null)
    assert.deepEqual(alerts.map(event => event.alert), [ 'coverage_low' ])
  })

  it('ticks every open occupation in its own transaction: one failure does not stop the others', async () => {
    world.addCity('city-2', 'owner', {
      x: 10,
      y: 20,
    })
    world.addTroops('occupier', HOME, TroopCode.SHOCK_TROOPER, 12)
    world.addTroops('occupier', {
      x: 10,
      y: 20,
    }, TroopCode.SHOCK_TROOPER, 12)
    world.occupy({
      id: 'occ-broken',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
    })
    world.occupy({
      id: 'occ-2',
      place: {
        kind: 'city',
        id: 'city-2',
      },
      occupier_player_id: 'occupier',
      at: T0,
    })
    const repository = Factory.getRepository()
    const findByIdForUpdate = repository.occupation.findByIdForUpdate
    vi.mocked(findByIdForUpdate).mockImplementation(async (occupation_id: string) => {
      if (occupation_id === 'occ-broken') {
        throw new Error('database:lost')
      }
      return structuredClone(world.occupations.get(occupation_id) ?? null)
    })

    await runOccupationTick({ at: T0 + HOUR })

    assert.equal(world.occupations.get('occ-broken')?.resistance_at, T0)
    assert.equal(world.occupations.get('occ-2')?.resistance_at, T0 + HOUR)
    assert.equal(world.jobsNamed('occupation.tick').length, 1)
  })

  it('skips an occupation that ended before its turn and still schedules the next sweep when the listing fails', async () => {
    world.addTroops('occupier', HOME, TroopCode.SHOCK_TROOPER, 12)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
    })
    const repository = Factory.getRepository()
    vi.mocked(repository.occupation.findByIdForUpdate).mockImplementation(async (occupation_id: string) => ({
      ...structuredClone(world.occupations.get(occupation_id)!),
      ended_at: T0,
      end_reason: 'withdrawn',
    }))

    await runOccupationTick({ at: T0 + HOUR })
    assert.equal(occupation().resistance_at, T0)

    vi.mocked(repository.occupation.listOpen).mockRejectedValue(new Error('database:lost'))
    await runOccupationTick({ at: T0 + 2 * HOUR })
    assert.equal(world.jobsNamed('occupation.tick').length, 2)
  })
})
