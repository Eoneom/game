import { ensureDockBackfill } from '#app/command/onboarding/backfill'
import {
  OnboardingWorld,
  OTHER_PLAYER_ID,
  PLAYER_ID,
  SYSTEM_PLAYER_ID
} from '#app/test-support/onboarding-world'
import { BuildingCode } from '#core/building/constant/code'
import { GUIDE_STEPS } from '#core/objective/constant/guide'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

const AT = Date.UTC(2026, 11, 3, 4, 0)

describe('ensureDockBackfill (slice 066)', () => {
  let world: OnboardingWorld

  beforeEach(() => {
    world = new OnboardingWorld().install()
    // The alpha player (Morn) went through the objective backfill; the newcomer (Rivet) signed up after the slice.
    world.setCounter(OTHER_PLAYER_ID, 'meta:backfill_version', 1)
    world.setCounter(PLAYER_ID, 'meta:backfill_version', 1)
    world.setCounter(PLAYER_ID, 'meta:dock_backfill_version', 1)
    Object.assign(world.building_levels, {
      [BuildingCode.RESEARCH_LAB]: 1,
      [BuildingCode.CLONING_FACTORY]: 1,
    })
    world.technology_levels[TechnologyCode.ARCHITECTURE] = 2
    world.troops[TroopCode.EXPLORER] = 3
    world.guide = [
      ...GUIDE_STEPS.slice(0, 10).map(step => ({
        code: step.code,
        status: 'claimed',
      })),
      {
        code: GUIDE_STEPS[10].code,
        status: 'active',
      },
    ]
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stores every entry an alpha player already satisfies as revealed and seen, nothing else', async () => {
    expect(await ensureDockBackfill({ at: AT })).toEqual({ players: 1 })
    expect(world.rows(OTHER_PLAYER_ID)).toEqual([
      'technologies',
      'troops',
      'defense',
      'movements',
      'ranking',
    ].map(entry => ({
      entry,
      revealed_at: AT,
      seen_at: AT,
    })))
    expect(world.counter(OTHER_PLAYER_ID, 'meta:dock_backfill_version')).toBe(1)
  })

  it('is a no-op at the second boot', async () => {
    await ensureDockBackfill({ at: AT })
    const rows = JSON.stringify(world.rows(OTHER_PLAYER_ID))
    expect(await ensureDockBackfill({ at: AT + 60_000 })).toEqual({ players: 0 })
    expect(JSON.stringify(world.rows(OTHER_PLAYER_ID))).toBe(rows)
  })

  it('leaves newcomers and system players untouched', async () => {
    world.setCounter(SYSTEM_PLAYER_ID, 'meta:backfill_version', 1)
    await ensureDockBackfill({ at: AT })
    expect(world.rows(PLAYER_ID)).toEqual([])
    expect(world.rows(SYSTEM_PLAYER_ID)).toEqual([])
  })

  it('waits for the player\'s objective backfill (it reads the Guide position)', async () => {
    world.counters.delete(OTHER_PLAYER_ID)
    expect(await ensureDockBackfill({ at: AT })).toEqual({ players: 0 })
    expect(world.rows(OTHER_PLAYER_ID)).toEqual([])
  })
})
