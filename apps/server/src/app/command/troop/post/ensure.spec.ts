import { ensureFieldPosts } from '#app/command/troop/post/ensure'
import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import { FIELD_POSTS_BACKFILL_KEY } from '#app/port/repository/data-backfill'
import { FieldWorld } from '#app/test-support/field-world'
import { TroopCode } from '#core/troop/constant/code'

const AT = 5_000_000

/** Boot data step of slice 068 §14: human field stacks become halt posts, once. */
describe('ensureFieldPosts (slice 068 §14)', () => {
  let world: FieldWorld
  let backfill: Map<string, { done_at: number | null }>

  beforeEach(() => {
    world = new FieldWorld().install()
    backfill = new Map()
    const repository = Factory.getRepository()
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      ...repository,
      data_backfill: {
        getForUpdate: vi.fn(async ({ key }: { key: string }) => backfill.get(key) ?? null),
        markDone: vi.fn(async ({
          key,
          at,
        }: { key: string, at: number }) => {
          backfill.set(key, { done_at: at })
        }),
      },
    } as unknown as Repository)
    world.addPlayer('human')
    world.addPlayer('other-human')
    world.addPlayer('ai', { system_controlled: true })
    world.addCity('home', 'human', {
      x: 2,
      y: 2,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('gives each human stack on an open cell a halt post, skipping AIs, settlements and existing posts', async () => {
    world.addTroops('human', {
      x: 5,
      y: 5,
    }, TroopCode.LEGIONNAIRE, 3)
    world.addTroops('human', {
      x: 5,
      y: 5,
    }, TroopCode.HAULER, 1)
    world.addTroops('human', {
      x: 2,
      y: 2,
    }, TroopCode.LEGIONNAIRE, 9)
    world.addTroops('ai', {
      x: 7,
      y: 7,
    }, TroopCode.LEGIONNAIRE, 4)
    world.addPost({
      id: 'existing',
      player_id: 'other-human',
      coordinates: {
        x: 9,
        y: 9,
      },
      troops: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 2,
        },
      ],
      at: AT - 1,
    })

    expect(await ensureFieldPosts({ at: AT })).toEqual({
      created: 1,
      ran: true,
    })

    const created = [ ...world.posts.values() ].filter(post => post.id !== 'existing')
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      player_id: 'human',
      coordinates: {
        x: 5,
        y: 5,
      },
      kind: 'halt',
      resume: null,
    })
    expect(world.jobsNamed('field-post.expire')).toEqual([
      {
        post_id: created[0].id,
        execute_at: created[0].expires_at,
      },
    ])
    expect(backfill.get(FIELD_POSTS_BACKFILL_KEY)).toEqual({ done_at: AT })
  })

  it('runs only once', async () => {
    backfill.set(FIELD_POSTS_BACKFILL_KEY, { done_at: AT - 10 })
    world.addTroops('human', {
      x: 5,
      y: 5,
    }, TroopCode.LEGIONNAIRE, 3)

    expect(await ensureFieldPosts({ at: AT })).toEqual({
      created: 0,
      ran: false,
    })
    expect(world.posts.size).toBe(0)
  })
})
