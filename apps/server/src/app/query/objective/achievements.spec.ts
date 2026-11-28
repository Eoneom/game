import { setPlayerTitle } from '#app/command/objective/set-title'
import { listOwnAchievements } from '#app/query/objective/own-achievements'
import { listPublicAchievements } from '#app/query/objective/public-achievements'
import {
  ObjectiveWorld,
  PLAYER_ID,
  SYSTEM_PLAYER_ID
} from '#app/test-support/objective-world'
import { ObjectiveError } from '#core/objective/error'

describe('achievement views and titles (slice 052)', () => {
  let world: ObjectiveWorld

  beforeEach(() => {
    world = new ObjectiveWorld().install()
    world.achievements.push(
      {
        player_id: PLAYER_ID,
        code: 'builder',
        tier: 'bronze',
        earned_at: 1000,
        backfilled: true,
      },
      {
        player_id: PLAYER_ID,
        code: 'archivist',
        tier: 'gold',
        earned_at: 3000,
        backfilled: false,
      },
      {
        player_id: PLAYER_ID,
        code: 'builder',
        tier: 'silver',
        earned_at: 2000,
        backfilled: false,
      },
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('omits private codes from the public view, newest first', async () => {
    world.titles.set(PLAYER_ID, 'archivist')
    expect(await listPublicAchievements({ player_id: PLAYER_ID })).toEqual({
      // A private achievement's title shows as text only.
      title_code: 'archivist',
      achievements: [
        {
          code: 'builder',
          tier: 'silver',
          earned_at: 2000,
          backfilled: false,
        },
        {
          code: 'builder',
          tier: 'bronze',
          earned_at: 1000,
          backfilled: true,
        },
      ],
    })
  })

  it('answers an empty list for a system player', async () => {
    expect(await listPublicAchievements({ player_id: SYSTEM_PLAYER_ID })).toEqual({
      title_code: null,
      achievements: [],
    })
  })

  it('lists every catalogue code for the owner with progress and the next tier', async () => {
    world.setCounter(PLAYER_ID, 'buildings_finished', 312)
    const own = await listOwnAchievements({ player_id: PLAYER_ID })
    expect(own.achievements).toHaveLength(24)
    expect(own.achievements.find(row => row.code === 'builder')).toEqual({
      code: 'builder',
      tiers: [
        {
          tier: 'bronze',
          earned_at: 1000,
          backfilled: true,
        },
        {
          tier: 'silver',
          earned_at: 2000,
          backfilled: false,
        },
      ],
      current: 312,
      next: {
        tier: 'gold',
        threshold: 2500,
      },
    })
    expect(own.achievements.find(row => row.code === 'archivist')?.next).toBeNull()
  })

  it('sets a title only when its gold tier is earned, and clears it', async () => {
    await expect(setPlayerTitle({
      player_id: PLAYER_ID,
      achievement_code: 'builder',
    })).rejects.toThrow(ObjectiveError.TITLE_LOCKED)
    await expect(setPlayerTitle({
      player_id: PLAYER_ID,
      achievement_code: 'nope',
    })).rejects.toThrow(ObjectiveError.TITLE_LOCKED)

    expect(await setPlayerTitle({
      player_id: PLAYER_ID,
      achievement_code: 'archivist',
    })).toEqual({ title_code: 'archivist' })
    expect(world.titles.get(PLAYER_ID)).toBe('archivist')

    expect(await setPlayerTitle({
      player_id: PLAYER_ID,
      achievement_code: null,
    })).toEqual({ title_code: null })
    expect(world.titles.get(PLAYER_ID)).toBeNull()
  })
})
