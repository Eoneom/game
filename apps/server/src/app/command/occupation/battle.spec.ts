import assert from 'node:assert/strict'
import { afterSettlementBattle } from '#app/command/occupation/battle'
import {
  checkAbandoned,
  endOccupation,
  freezeDefenseBuildIfOccupied,
} from '#app/command/occupation/end'
import { OccupationWorld } from '#app/test-support/occupation-world'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { AppEvent } from '#core/events'
import {
  OCCUPATION_IMMUNITY_MS,
  OCCUPATION_TICK_MS,
  RESISTANCE_START,
} from '#core/occupation/constant'
import { OutpostType } from '#core/outpost/constant/type'
import { TroopCode } from '#core/troop/constant/code'
import { scaleGameDurationMs } from '#shared/game-time-scale'

const T0 = 10_000_000
const AT = T0 + 5 * 60 * 60 * 1000
const CITY = {
  kind: 'city' as const,
  id: 'city-owner',
}
const OUTPOST = {
  kind: 'outpost' as const,
  id: 'outpost-owner',
}
const PLACE = {
  x: 10,
  y: 10,
}
const OUTPOST_PLACE = {
  x: 10,
  y: 20,
}
const OWNER_HOME = {
  x: 4,
  y: 10,
}
const ALLY_HOME = {
  x: 4,
  y: 4,
}
const HAUL = {
  plastic: 120,
  mushroom: 30,
  plasma: 0,
  water: 0,
}
const NOTHING = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

describe('occupation start and end around a settlement battle (slice 070 §2.2, §3.1, §5.4, §6)', () => {
  let world: OccupationWorld

  beforeEach(() => {
    world = new OccupationWorld()
    world.addPlayer('owner')
    world.addPlayer('owner-ally')
    world.addPlayer('occupier')
    world.addPlayer('third')
    world.addCity(CITY.id, 'owner', PLACE)
    world.addCity('city-owner-home', 'owner', OWNER_HOME)
    world.addOutpost(OUTPOST.id, 'owner', OUTPOST_PLACE, OutpostType.PERMANENT)
    world.addCity('city-owner-ally', 'owner-ally', ALLY_HOME)
    world.addCity('city-occupier', 'occupier', {
      x: 20,
      y: 10,
    })
    world.addCity('city-third', 'third', {
      x: 30,
      y: 30,
    })
    world.install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const battle = (overrides: Partial<Parameters<typeof afterSettlementBattle>[0]> = {}) => afterSettlementBattle({
    settlement: CITY,
    reinforcement_home: [],
    garrison_occupation: null,
    attacker_wins: true,
    horde: false,
    mode: 'occupy',
    attacker_player_id: 'occupier',
    combat_strategy: CombatStrategy.HOLD_THE_LINE,
    tribute: HAUL,
    battle_id: 'battle-1',
    at: AT,
    ...overrides,
  })

  describe('afterSettlementBattle', () => {
    it('starts an occupation after a won « Occuper »: the haul is the first tribute, both sides get a report and an event', async () => {
      const result = await battle()

      const [ occupation ] = [ ...world.occupations.values() ]
      assert.deepEqual(result, {
        occupation_id: occupation.id,
        started: true,
      })
      assert.equal(occupation.owner_player_id, 'owner')
      assert.equal(occupation.occupier_player_id, 'occupier')
      assert.equal(occupation.resistance, RESISTANCE_START)
      assert.equal(occupation.policy, 'normal')
      assert.equal(occupation.combat_strategy, CombatStrategy.HOLD_THE_LINE)
      assert.deepEqual(occupation.tribute, HAUL)
      assert.equal(occupation.start_battle_id, 'battle-1')
      assert.deepEqual(occupation.coordinates, PLACE)
      assert.deepEqual(world.occupation_reports.map(entry => entry.metadata.event), [
        'started',
        'started',
      ])
      assert.deepEqual(world.reports.filter(report => world.occupation_reports.some(entry => entry.report_id === report.id)).map(report => report.player_id).sort(), [
        'occupier',
        'owner',
      ])
      const started = world.eventsNamed(AppEvent.OccupationStarted) as { player_id: string, report_id: string | null }[]
      assert.deepEqual(started.map(event => event.player_id).sort(), [
        'occupier',
        'owner',
      ])
      assert.ok(started.every(event => event.report_id !== null))
    })

    it('tells both alliances when an occupation starts', async () => {
      world.ally('alliance-owner', [
        'owner',
        'owner-ally',
      ])
      await battle()

      const started = world.eventsNamed(AppEvent.OccupationStarted) as { player_id: string, report_id: string | null }[]
      assert.deepEqual(started.map(event => event.player_id).sort(), [
        'occupier',
        'owner',
        'owner-ally',
      ])
      assert.equal(started.find(event => event.player_id === 'owner-ally')?.report_id, null)
    })

    it('pauses the improvement work of an occupied permanent outpost', async () => {
      world.terraform_works.set('work-1', {
        id: 'work-1',
        outpost_id: OUTPOST.id,
        player_id: 'owner',
        source_city_id: CITY.id,
        type: 'drainage' as never,
        tier: 1 as never,
        movement_id: null,
        duration_ms: 10_000_000,
        started_at: T0,
        finish_at: AT + 3_000,
        remaining_ms: null,
        status: 'working',
      })

      await battle({ settlement: OUTPOST })

      assert.deepEqual(world.terraform_works.get('work-1'), {
        ...world.terraform_works.get('work-1'),
        status: 'paused',
        remaining_ms: 3_000,
        finish_at: null,
      })
      assert.equal([ ...world.occupations.values() ][0].location_kind, 'outpost')
    })

    it('starts nothing after a raid, a horde or a lost battle, but sends allied reinforcements of a lost place home', async () => {
      world.addTroops('owner-ally', PLACE, TroopCode.LIGHT_TRANSPORTER, 3)

      assert.deepEqual(await battle({ mode: 'raid' }), {})
      assert.deepEqual(await battle({ horde: true }), {})
      assert.deepEqual(await battle({
        attacker_wins: false,
        reinforcement_home: [ 'owner-ally' ],
      }), {})

      assert.equal(world.occupations.size, 0)
      assert.deepEqual(world.stackAt('owner-ally', PLACE), {})
      const [ trip ] = world.movementsOf('owner-ally')
      assert.deepEqual(trip.destination, ALLY_HOME)
      assert.deepEqual(world.cargoTroops(trip.id), { [TroopCode.LIGHT_TRANSPORTER]: 3 })
    })

    it('a third faction occupying passes the occupation on: resistance kept, old tribute back to the place, no répit', async () => {
      const old = world.occupy({
        id: 'occ-old',
        place: CITY,
        occupier_player_id: 'occupier',
        at: T0,
        resistance: 63,
        tribute: {
          plastic: 500,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
      })

      const result = await battle({
        garrison_occupation: old,
        attacker_player_id: 'third',
      })

      assert.equal(world.occupations.get('occ-old')?.end_reason, 'replaced')
      assert.equal(result.ended, 'replaced')
      assert.equal(result.started, true)
      const current = world.occupations.get(result.occupation_id!)!
      assert.equal(current.occupier_player_id, 'third')
      assert.equal(current.resistance, 63)
      assert.deepEqual(current.tribute, HAUL)
      assert.equal(world.stockAt(PLACE).plastic, 500)
      assert.equal(world.stateOf(CITY).immune_until, null)
    })

    it('a raid or a horde beating the garrison frees the place as `garrison_destroyed`, with the répit', async () => {
      const old = world.occupy({
        id: 'occ-old',
        place: CITY,
        occupier_player_id: 'occupier',
        at: T0,
      })

      const result = await battle({
        garrison_occupation: old,
        attacker_player_id: 'third',
        mode: 'raid',
      })

      assert.deepEqual(result, {
        occupation_id: 'occ-old',
        ended: 'garrison_destroyed',
      })
      assert.equal(world.occupations.size, 1)
      assert.equal(world.stateOf(CITY).immune_until, AT + OCCUPATION_IMMUNITY_MS)

      const second = world.occupy({
        id: 'occ-2',
        place: CITY,
        occupier_player_id: 'occupier',
        at: AT,
      })
      assert.equal((await battle({
        garrison_occupation: second,
        horde: true,
        mode: null,
      })).ended, 'garrison_destroyed')
    })
  })

  describe('endOccupation', () => {
    it('resumes the frozen defense batch, shifted by the time it waited', async () => {
      const occupation = world.occupy({
        id: 'occ-1',
        place: CITY,
        occupier_player_id: 'occupier',
        at: T0,
      })
      world.pending_defense.set(CITY.id, {
        player_id: 'owner',
        city_id: CITY.id,
        defense_code: DefenseCode.TURRET,
        remaining_count: 4,
        finish_at: T0 + 10_000,
        started_at: T0 - 10_000,
        last_progress: T0,
        total_count: 9,
      })

      await endOccupation({
        occupation,
        reason: 'revolt',
        at: AT,
      })

      const waited = AT - T0
      const [ scheduled ] = world.jobsNamed('defense.build.progress') as { finish_at: number, started_at: number, last_progress: number, remaining_count: number, total_count?: number }[]
      // Slice 078: the resumed batch keeps its ordered count for its finish event.
      assert.equal(scheduled.total_count, 9)
      assert.equal(scheduled.finish_at, T0 + 10_000 + waited)
      assert.equal(scheduled.started_at, T0 - 10_000 + waited)
      assert.equal(scheduled.last_progress, AT)
      assert.equal(scheduled.remaining_count, 4)
      assert.equal(world.jobsNamed('defense.build.progress:cancel').length, 1)
    })

    it('extends the city terraforming project and relic study by the occupation length', async () => {
      const occupation = world.occupy({
        id: 'occ-1',
        place: CITY,
        occupier_player_id: 'occupier',
        at: T0,
      })
      world.terraform_projects.set('project-1', {
        id: 'project-1',
        city_id: CITY.id,
        track: 'soil' as never,
        tier: 1 as never,
        started_at: T0 - 1_000,
        finish_at: T0 + 2_000,
      })
      world.relic_studies.set('study-1', {
        id: 'study-1',
        copy_id: 'copy-1',
        city_id: CITY.id,
        player_id: 'owner',
        kind: 'study' as never,
        cost: NOTHING,
        started_at: T0 + 1_000,
        finishes_at: T0 + 9_000,
      })

      await endOccupation({
        occupation,
        reason: 'liberated',
        at: AT,
      })

      assert.equal(world.terraform_projects.get('project-1')?.finish_at, T0 + 2_000 + (AT - T0))
      assert.equal(world.relic_studies.get('study-1')?.finishes_at, T0 + 9_000 + (AT - T0 - 1_000))
      assert.deepEqual(world.jobsNamed('terraform'), [ {
        kind: 'project-finish',
        project_id: 'project-1',
        execute_at: T0 + 2_000 + (AT - T0),
      } ])
      assert.deepEqual(world.jobsNamed('relic'), [ {
        kind: 'study-finish',
        study_id: 'study-1',
        execute_at: T0 + 9_000 + (AT - T0 - 1_000),
      } ])
    })

    it('restarts the paused outpost work with the time it had left', async () => {
      const occupation = world.occupy({
        id: 'occ-1',
        place: OUTPOST,
        occupier_player_id: 'occupier',
        at: T0,
      })
      world.terraform_works.set('work-1', {
        id: 'work-1',
        outpost_id: OUTPOST.id,
        player_id: 'owner',
        source_city_id: CITY.id,
        type: 'drainage' as never,
        tier: 1 as never,
        movement_id: null,
        duration_ms: 10_000,
        started_at: T0 - 7_000,
        finish_at: null,
        remaining_ms: 3_000,
        status: 'paused',
      })

      await endOccupation({
        occupation,
        reason: 'abandoned',
        at: AT,
      })

      const work = world.terraform_works.get('work-1')!
      assert.equal(work.status, 'working')
      assert.equal(work.started_at, AT)
      assert.equal(work.finish_at, AT + 3_000)
      assert.equal(work.remaining_ms, null)
      assert.deepEqual(world.jobsNamed('terraform'), [ {
        kind: 'work-finish',
        work_id: 'work-1',
        execute_at: AT + 3_000,
      } ])
    })

    it('writes the end report with the duration and the tribute hauled and returned', async () => {
      const occupation = world.occupy({
        id: 'occ-1',
        place: CITY,
        occupier_player_id: 'occupier',
        at: T0,
        tribute: {
          plastic: 10.9,
          mushroom: 2,
          plasma: 0,
          water: 3,
        },
        tribute_hauled: 900,
      })

      const { tribute_returned } = await endOccupation({
        occupation,
        reason: 'revolt',
        at: AT,
        battle_id: 'battle-9',
      })

      assert.deepEqual(tribute_returned, {
        plastic: 10,
        mushroom: 2,
        plasma: 0,
        water: 3,
      })
      const [ report ] = world.occupation_reports
      assert.equal(report.metadata.event, 'ended')
      assert.equal(report.metadata.end_reason, 'revolt')
      assert.equal(report.metadata.battle_id, 'battle-9')
      assert.equal(report.metadata.duration_ms, AT - T0)
      assert.equal(report.metadata.tribute_hauled, 900)
      assert.deepEqual(report.metadata.tribute_returned, tribute_returned)
    })
  })

  describe('checkAbandoned and the frozen defense batch', () => {
    it('ends an occupation whose garrison has no combat unit left, and only then', async () => {
      world.occupy({
        id: 'occ-1',
        place: CITY,
        occupier_player_id: 'occupier',
        at: T0,
      })
      const cell_id = world.cellAt(PLACE).id
      const legionnaire = world.addTroops('occupier', PLACE, TroopCode.LEGIONNAIRE, 1)
      world.addTroops('occupier', PLACE, TroopCode.LIGHT_TRANSPORTER, 1)

      assert.equal(await checkAbandoned({
        cell_id,
        at: AT,
      }), false)
      assert.equal(world.occupations.get('occ-1')?.ended_at, null)

      world.troops.delete(legionnaire.id)
      assert.equal(await checkAbandoned({
        cell_id,
        at: AT,
      }), true)
      assert.equal(world.occupations.get('occ-1')?.end_reason, 'abandoned')
      assert.equal(await checkAbandoned({
        cell_id,
        at: AT,
      }), false)
    })

    it('freezes a defense batch of an occupied city for one occupation tick, and lets it run otherwise', async () => {
      const args = {
        player_id: 'owner',
        city_id: CITY.id,
        defense_code: DefenseCode.TURRET,
        remaining_count: 2,
        finish_at: T0 + 50_000,
        started_at: T0 - 50_000,
        last_progress: T0,
        total_count: 6,
        at: T0 + 20_000,
      }
      assert.equal(await freezeDefenseBuildIfOccupied(args), false)
      assert.equal(world.jobs.length, 0)

      world.occupy({
        id: 'occ-1',
        place: CITY,
        occupier_player_id: 'occupier',
        at: T0,
      })
      assert.equal(await freezeDefenseBuildIfOccupied(args), true)
      assert.deepEqual(world.jobsNamed('defense.build.progress'), [ {
        player_id: 'owner',
        city_id: CITY.id,
        defense_code: DefenseCode.TURRET,
        remaining_count: 2,
        finish_at: T0 + 70_000,
        started_at: T0 - 30_000,
        last_progress: T0 + 20_000,
        // Slice 078: the batch's ordered count goes through the freeze unchanged.
        total_count: 6,
        execute_at: T0 + 20_000 + scaleGameDurationMs(OCCUPATION_TICK_MS),
      } ])
    })
  })
})
