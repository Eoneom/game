import { getOnboardingOverview } from '#app/query/onboarding/overview'
import {
  CREATED_AT,
  OnboardingWorld,
  PLAYER_ID,
  SYSTEM_PLAYER_ID
} from '#app/test-support/onboarding-world'
import { BuildingCode } from '#core/building/constant/code'
import { CONDITIONAL_DOCK_ENTRIES } from '#core/onboarding/constant'
import { TroopCode } from '#core/troop/constant/code'

const AT = Date.UTC(2026, 11, 3, 10, 0)

const entries = (dock: { entry: string }[]) => dock.map(row => row.entry)

describe('GET /player/onboarding (slice 066)', () => {
  let world: OnboardingWorld

  beforeEach(() => {
    world = new OnboardingWorld().install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers a new player with Ville, Bâtiments and Objectifs, the player and the pending tutorial', async () => {
    const overview = await getOnboardingOverview({
      player_id: PLAYER_ID,
      at: AT,
    })
    expect(overview.player).toEqual({
      id: PLAYER_ID,
      name: 'Rivet',
    })
    expect(overview.tutorial).toEqual({
      state: 'pending',
      closed_at: null,
      closed_step: null,
    })
    expect(overview.dock).toEqual([
      {
        entry: 'city',
        revealed_at: CREATED_AT,
        seen: true,
      },
      {
        entry: 'buildings',
        revealed_at: CREATED_AT,
        seen: true,
      },
      {
        entry: 'objectives',
        revealed_at: CREATED_AT,
        seen: true,
      },
    ])
    expect(world.rows()).toEqual([])
  })

  it('adds Événements while a world event is active', async () => {
    world.counts.world_events_now = 1
    const overview = await getOnboardingOverview({
      player_id: PLAYER_ID,
      at: AT,
    })
    expect(entries(overview.dock)).toEqual([
      'city',
      'buildings',
      'objectives',
      'events',
    ])
  })

  it('stores a new reveal unseen, in dock order, and keeps it after the lab is lost (sticky)', async () => {
    world.building_levels[BuildingCode.RESEARCH_LAB] = 1
    world.counts.reports = 2
    const overview = await getOnboardingOverview({
      player_id: PLAYER_ID,
      at: AT,
    })
    expect(entries(overview.dock)).toEqual([
      'city',
      'buildings',
      'technologies',
      'objectives',
      'reports',
    ])
    expect(overview.dock.find(row => row.entry === 'technologies')).toEqual({
      entry: 'technologies',
      revealed_at: AT,
      seen: false,
    })

    world.building_levels[BuildingCode.RESEARCH_LAB] = 0
    const later = await getOnboardingOverview({
      player_id: PLAYER_ID,
      at: AT + 60_000,
    })
    expect(entries(later.dock)).toContain('technologies')
  })

  it('evaluates only the entries not revealed yet, and reads no state once all are revealed', async () => {
    world.dock.set(PLAYER_ID, CONDITIONAL_DOCK_ENTRIES.filter(entry => entry !== 'events').map(entry => ({
      entry,
      revealed_at: AT,
      seen_at: AT,
    })))
    await getOnboardingOverview({
      player_id: PLAYER_ID,
      at: AT,
    })
    expect(world.reads).toEqual([ 'counts' ])

    world.reads = []
    world.dock.set(PLAYER_ID, CONDITIONAL_DOCK_ENTRIES.map(entry => ({
      entry,
      revealed_at: AT,
      seen_at: AT,
    })))
    const overview = await getOnboardingOverview({
      player_id: PLAYER_ID,
      at: AT,
    })
    expect(world.reads).toEqual([])
    expect(overview.dock).toHaveLength(14)
    expect(overview.dock.every(row => row.seen)).toBe(true)
  })

  it('inserts once when two calls race', async () => {
    world.troops[TroopCode.EXPLORER] = 2
    const [
      first,
      second,
    ] = await Promise.all([
      getOnboardingOverview({
        player_id: PLAYER_ID,
        at: AT,
      }),
      getOnboardingOverview({
        player_id: PLAYER_ID,
        at: AT + 1,
      }),
    ])
    expect(world.rows().map(row => row.entry)).toEqual([
      'troops',
      'movements',
    ])
    expect(entries(first.dock)).toEqual(entries(second.dock))
  })

  it('stores what an alpha player not yet backfilled already unlocked as seen', async () => {
    world.players[0].tutorial_state = 'preexisting'
    world.building_levels[BuildingCode.RESEARCH_LAB] = 1
    const overview = await getOnboardingOverview({
      player_id: PLAYER_ID,
      at: AT,
    })
    expect(overview.dock.find(row => row.entry === 'technologies')?.seen).toBe(true)
  })

  it('never evaluates a system player', async () => {
    world.building_levels[BuildingCode.RESEARCH_LAB] = 1
    const overview = await getOnboardingOverview({
      player_id: SYSTEM_PLAYER_ID,
      at: AT,
    })
    expect(entries(overview.dock)).toEqual([
      'city',
      'buildings',
      'objectives',
    ])
    expect(world.reads).toEqual([])
  })
})
