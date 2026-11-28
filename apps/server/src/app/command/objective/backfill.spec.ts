import { ensureObjectiveBackfill } from '#app/command/objective/backfill'
import {
  ObjectiveWorld,
  OTHER_PLAYER_ID,
  PLAYER_ID
} from '#app/test-support/objective-world'
import { BuildingCode } from '#core/building/constant/code'
import { AppEvent } from '#core/events'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const AT = Date.UTC(2026, 10, 28, 9, 0)

/** A veteran whose first 9 shipped steps hold (scouts and cloning factory, no exploration yet). */
const makeVeteran = (world: ObjectiveWorld) => {
  Object.assign(world.building_levels, {
    [BuildingCode.RECYCLING_PLANT]: 5,
    [BuildingCode.MUSHROOM_FARM]: 5,
    [BuildingCode.SOLAR_PANEL]: 4,
    [BuildingCode.PLASTIC_WAREHOUSE]: 2,
    [BuildingCode.MUSHROOM_WAREHOUSE]: 2,
    [BuildingCode.RESEARCH_LAB]: 1,
    [BuildingCode.CLONING_FACTORY]: 1,
  })
  world.technology_levels[TechnologyCode.ARCHITECTURE] = 2
  world.troops[TroopCode.EXPLORER] = 3
}

describe('ensureObjectiveBackfill (slice 052)', () => {
  let world: ObjectiveWorld

  beforeEach(() => {
    world = new ObjectiveWorld().install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('waits for the battle record backfill of slice 054', async () => {
    world.battle_backfill_done = false
    expect(await ensureObjectiveBackfill({ at: AT })).toEqual({
      players: 0,
      waiting: true,
    })
    expect(world.objectives).toEqual([])
  })

  it('rebuilds non-battle counters from existing data and stores reached achievements as backfilled, without toast', async () => {
    world.backfill_sources = {
      ...world.backfill_sources,
      building_levels: 63,
      cities_owned: 2,
      technology_levels: 12,
      troops_owned: 140,
      trades_filled: 11,
      water_earned: 12_000,
      transport_reports: 4,
      spy_reports: 2,
      exploration_reports: 9,
      reinforcement_reports: 1,
    }
    world.battle_record = {
      ...world.battle_record,
      defenses_held: 6,
    }
    expect(await ensureObjectiveBackfill({ at: AT })).toEqual({
      players: 2,
      waiting: false,
    })

    expect(world.counter(PLAYER_ID, 'buildings_finished')).toBe(63 - 6)
    expect(world.counter(PLAYER_ID, 'research_finished')).toBe(12)
    expect(world.counter(PLAYER_ID, 'troops_recruited')).toBe(140)
    expect(world.counter(PLAYER_ID, 'cities_founded')).toBe(1)
    expect(world.counter(PLAYER_ID, 'trades_filled')).toBe(11)
    expect(world.counter(PLAYER_ID, 'water_earned')).toBe(12_000)
    expect(world.counter(PLAYER_ID, 'explorations_finished')).toBe(9)
    expect(world.counter(PLAYER_ID, 'meta:backfill_version')).toBe(1)

    const own = world.achievements.filter(row => row.player_id === PLAYER_ID)
    expect(own.map(row => `${row.code}:${row.tier}`).sort()).toEqual([
      'builder:bronze',
      'bulwark:bronze',
      'founder:bronze',
      'recruiter:bronze',
      'scholar:bronze',
      'trader:bronze',
      'water_baron:bronze',
    ])
    expect(own.every(row => row.backfilled && row.earned_at === AT)).toBe(true)
    expect(world.emitted(AppEvent.ObjectiveCompleted)).toEqual([])
    expect(world.emitted(AppEvent.ObjectiveUpdated).length).toBeGreaterThan(0)
  })

  it('closes a veteran\'s satisfied Guide steps without reward and opens the first unsatisfied one', async () => {
    makeVeteran(world)
    await ensureObjectiveBackfill({ at: AT })

    const guide = world.rows({ kind: 'guide' }).filter(row => row.player_id === PLAYER_ID)
    expect(guide.map(row => `${row.code}:${row.status}`)).toEqual([
      'guide_recycling:claimed',
      'guide_farm:claimed',
      'guide_energy:claimed',
      'guide_storage:claimed',
      'guide_lab:claimed',
      'guide_architecture:claimed',
      'guide_architecture_2:claimed',
      'guide_cloning:claimed',
      'guide_scouts:claimed',
      'guide_explore:active',
    ])
    expect(guide.filter(row => row.status === 'claimed').every(row => row.backfilled && Object.keys(row.reward).length === 0)).toBe(true)
  })

  it('keeps the rewards of a newcomer with fewer than 8 satisfied steps, claimable one by one', async () => {
    world.building_levels[BuildingCode.RECYCLING_PLANT] = 3
    world.building_levels[BuildingCode.MUSHROOM_FARM] = 3
    await ensureObjectiveBackfill({ at: AT })
    const guide = world.rows({ kind: 'guide' }).filter(row => row.player_id === PLAYER_ID)
    expect(guide.map(row => `${row.code}:${row.status}`)).toEqual([ 'guide_recycling:completed' ])
    expect(guide[0].reward).toEqual({
      plastic: 300,
      mushroom: 200,
    })
  })

  it('is a no-op at the second boot', async () => {
    makeVeteran(world)
    await ensureObjectiveBackfill({ at: AT })
    const rows = JSON.stringify(world.objectives)
    const achievements = world.achievements.length

    expect(await ensureObjectiveBackfill({ at: AT + 60_000 })).toEqual({
      players: 0,
      waiting: false,
    })
    expect(JSON.stringify(world.objectives)).toBe(rows)
    expect(world.achievements).toHaveLength(achievements)
    expect(world.counter(OTHER_PLAYER_ID, 'meta:backfill_version')).toBe(1)
  })
})
