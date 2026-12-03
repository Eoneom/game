import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { WorldCellCache } from '#app/query/world/world-cells'
import {
  resetSightingsCache,
  WorldSightingsQuery,
} from '#app/query/world/sightings'
import {
  fakeViewer,
  stubViewer,
} from '#app/test-support/fog'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { TroopCode } from '#core/troop/constant/code'
import { encodePath } from '#core/world/path/encoding'
import { Coordinates } from '#core/world/value/coordinates'

const VIEWER = 'viewer'
const T = 1_000_000_000

const line = (from: number, to: number, y: number): Coordinates[] => Array.from({ length: to - from + 1 }, (_, index) => ({
  x: from + index,
  y
}))

const player = (id: string, faction_code: FactionCode) => PlayerEntity.create({
  id,
  name: `name-${id}`,
  faction_code,
  system_controlled: false
})

/** Slice 064 §7: foreign stacks on En vue cells and the visible stretches of foreign movements. */
describe('WorldSightingsQuery (slice 064)', () => {
  let movements: Record<string, unknown>[]
  let movement_troops: { movement_id: string, code: TroopCode, count: number }[]
  let field_troops: { player_id: string, code: TroopCode, count: number, coordinates: Coordinates }[]
  let posts: { player_id: string, kind: string, coordinates: Coordinates }[]

  const movement = (id: string, player_id: string, code = TroopCode.EXPLORER) => {
    movements.push({
      id,
      player_id,
      concealed: false,
      origin: {
        x: 1,
        y: 5
      },
      destination: {
        x: 10,
        y: 5
      },
      path: encodePath(line(1, 10, 5)),
      started_at: T - 1_000,
      arrive_at: T + 8_000,
    })
    movement_troops.push({
      movement_id: id,
      code,
      count: 3
    })
  }

  const viewer = (detection_level = 0) => stubViewer(fakeViewer({
    player_id: VIEWER,
    member_ids: [
      VIEWER,
      'ally'
    ],
    known: line(1, 10, 5),
    in_view: line(5, 6, 5),
    detection_level,
  }))

  beforeEach(() => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    vi.setSystemTime(T)
    resetSightingsCache()
    WorldCellCache.reset()
    movements = []
    movement_troops = []
    field_troops = []
    posts = []
    const players = [
      player(VIEWER, FactionCode.THE_CONFEDERATION),
      player('ally', FactionCode.THE_CONFEDERATION),
      player('enemy', FactionCode.THE_TECHNOLOGICAL_SINGULARITY),
    ]
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      cell: { getByBounds: vi.fn(async () => []) },
      world: { get: vi.fn(async () => null) },
      movement: { listInFlight: vi.fn(async () => movements) },
      troop: {
        listFieldStacks: vi.fn(async () => field_troops),
        listByMovementIds: vi.fn(async ({ movement_ids }: { movement_ids: string[] }) => movement_troops.filter(troop => movement_ids.includes(troop.movement_id))),
      },
      field_post: { listInBounds: vi.fn(async () => posts) },
      player: { listByIds: vi.fn(async (ids: string[]) => players.filter(entry => ids.includes(entry.id))) },
      alliance: {
        listTagsByPlayerIds: vi.fn(async (ids: string[]) => [
          {
            player_id: VIEWER,
            alliance_id: 'a1',
            tag: 'ABC'
          },
          {
            player_id: 'ally',
            alliance_id: 'a1',
            tag: 'ABC'
          },
        ].filter(entry => ids.includes(entry.player_id)))
      },
    } as unknown as Repository)
    vi.spyOn(Factory.getWorldEventService(), 'isMisted').mockReturnValue(false)
  })

  afterEach(() => {
    vi.useRealTimers()
    resetSightingsCache()
  })

  it('gives a foreign movement only the stretch inside the vision, never its origin or destination', async () => {
    movement('m1', 'enemy')
    viewer()

    const result = await new WorldSightingsQuery().run({ player_id: VIEWER })

    expect(result.movements).toHaveLength(1)
    expect(result.movements[0]).toMatchObject({
      id: 'm1',
      relation: 'enemy',
      owner: {
        player_id: 'enemy',
        name: 'name-enemy'
      },
    })
    expect(result.movements[0].stretches).toHaveLength(1)
    expect(result.movements[0].stretches[0].points).toEqual([
      [
        5,
        5
      ],
      [
        6,
        5
      ]
    ])
    expect(result.movements[0].stretches[0].enter_at).toBeGreaterThan(T)
  })

  it('leaves out the members\' own movements and stacks', async () => {
    movement('m1', 'ally')
    field_troops.push({
      player_id: 'ally',
      code: TroopCode.EXPLORER,
      count: 2,
      coordinates: {
        x: 5,
        y: 5
      }
    })
    viewer()

    expect(await new WorldSightingsQuery().run({ player_id: VIEWER })).toEqual({
      stacks: [],
      movements: [],
    })
  })

  it('shows foreign stacks on En vue cells only, flagged when they hold a reconnaissance', async () => {
    field_troops.push(
      {
        player_id: 'enemy',
        code: TroopCode.EXPLORER,
        count: 2,
        coordinates: {
          x: 6,
          y: 5
        }
      },
      {
        player_id: 'enemy',
        code: TroopCode.EXPLORER,
        count: 2,
        coordinates: {
          x: 9,
          y: 5
        }
      }
    )
    posts.push({
      player_id: 'enemy',
      kind: 'reconnaissance',
      coordinates: {
        x: 6,
        y: 5
      }
    })
    viewer()

    const { stacks } = await new WorldSightingsQuery().run({ player_id: VIEWER })

    expect(stacks).toEqual([
      expect.objectContaining({
        coordinates: {
          x: 6,
          y: 5
        },
        relation: 'enemy',
        reconnaissance: true,
      })
    ])
  })

  it('hides Ombre-only movements below Détection 5 and shows them from it', async () => {
    movement('shade', 'enemy', TroopCode.SHADOWS_SHADE)

    viewer(4)
    expect((await new WorldSightingsQuery().run({ player_id: VIEWER })).movements).toEqual([])

    viewer(5)
    expect((await new WorldSightingsQuery().run({ player_id: VIEWER })).movements.map(entry => entry.id)).toEqual([ 'shade' ])
  })

  it('never sights a concealed attack, and reads the world once per 5 seconds', async () => {
    movement('m1', 'enemy')
    movements[0].concealed = true
    viewer()

    expect((await new WorldSightingsQuery().run({ player_id: VIEWER })).movements).toEqual([])
    await new WorldSightingsQuery().run({ player_id: VIEWER })
    expect(Factory.getRepository().movement.listInFlight).toHaveBeenCalledTimes(1)
  })
})
