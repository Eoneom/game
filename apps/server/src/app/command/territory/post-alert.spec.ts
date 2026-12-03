import { Factory } from '#adapter/factory'
import {
  alertPostAppeared,
  alertPostsOnClaimedCells,
} from '#app/command/territory/post-alert'
import { runCommand } from '#command/run'
import { TerritoryWorld } from '#app/test-support/territory-world'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import { TERRITORY_POST_GROUP_MAX } from '#core/troop/post/constant'
import type { Coordinates } from '#core/world/value/coordinates'

const at = (x: number, y: number): Coordinates => ({
  x,
  y,
})

/** The stationing alert (slice 068 §4.4): a post on someone's territory tells the territory owner. */
describe('territory post alerts (slice 068 §4.4)', () => {
  let world: TerritoryWorld

  const post = ({
    id = 'post-1',
    player_id = 'p2',
    coordinates = at(21, 10),
    code = TroopCode.LEGIONNAIRE,
  }: {
    id?: string
    player_id?: string
    coordinates?: Coordinates
    code?: TroopCode
  } = {}): FieldPost => {
    const created = FieldPostService.create({
      id,
      player_id,
      cell_id: world.cellAt(coordinates).id,
      coordinates,
      at: 5_000,
    })
    world.posts.push(created)
    world.troops.push(TroopEntity.create({
      id: `troop-${id}`,
      player_id,
      cell_id: created.cell_id,
      code,
      count: 4,
      movement_id: null,
    }))
    return created
  }

  const appear = (entry: FieldPost, time = 10_000) => runCommand('test:post-alert', () => alertPostAppeared({
    post: entry,
    at: time,
  }))

  beforeEach(async () => {
    world = new TerritoryWorld().install()
    world.addPlayer('p1', { detection: 0 })
    world.addPlayer('p2')
    world.addPlayer('p3')
    world.addPlayer('bot', { system_controlled: true })
    world.tags.set('p2', 'TAG')
    // p1's land on row 10: x 17 to 23.
    world.addCity('c1', 'p1', at(20, 10), 1)
    await Factory.getTerritoryPort().onSettlementChanged({
      cell: { coordinates: at(20, 10) },
      kind: 'city',
      at: 1,
    })
    world.events = []
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('alerts the territory owner even at Détection 0: report, metadata and `territory:post`', async () => {
    const result = await appear(post())

    expect(result).toMatchObject({ grouped: false })
    expect(world.reports).toHaveLength(1)
    expect(world.reports[0]).toMatchObject({
      type: ReportType.TERRITORY_POST,
      player_id: 'p1',
      origin: at(21, 10),
    })
    expect(world.post_reports.get(world.reports[0].id)?.metadata).toEqual({
      post_owner: {
        id: 'p2',
        name: 'name-p2',
        alliance_tag: 'TAG',
        faction_code: world.players.get('p2')?.faction_code,
      },
      posts: [
        {
          post_id: 'post-1',
          x: 21,
          y: 10,
          at: 10_000,
        },
      ],
    })
    expect(world.events.filter(event => event.name === AppEvent.TerritoryPost).map(event => event.payload)).toEqual([
      expect.objectContaining({
        player_id: 'p1',
        post_id: 'post-1',
        coordinates: at(21, 10),
        post_count: 1,
        grouped: false,
      }),
    ])
  })

  it('stays silent off the territory, for the owner themself, an ally and a system owner', async () => {
    expect(await appear(post({ coordinates: at(5, 5) }))).toBeNull()
    expect(await appear(post({
      id: 'own',
      player_id: 'p1',
    }))).toBeNull()
    world.ally('a', [
      'p1',
      'p3',
    ])
    expect(await appear(post({
      id: 'ally',
      player_id: 'p3',
      coordinates: at(22, 10),
    }))).toBeNull()

    world.addCity('c-bot', 'bot', at(5, 30), 1)
    await Factory.getTerritoryPort().onSettlementChanged({
      cell: { coordinates: at(5, 30) },
      kind: 'city',
      at: 1,
    })
    expect(await appear(post({
      id: 'bot-land',
      coordinates: at(6, 30),
    }))).toBeNull()
    expect(world.reports).toHaveLength(0)
  })

  it('hides an Ombre-only post below Détection 5', async () => {
    expect(await appear(post({ code: TroopCode.SHADOWS_SHADE }))).toBeNull()

    world.detection.set('p1', 5)
    expect(await appear(post({
      id: 'post-2',
      code: TroopCode.SHADOWS_SHADE,
      coordinates: at(22, 10),
    }))).not.toBeNull()
  })

  it('groups the posts of one owner within 15 game minutes into the unread report, up to 20', async () => {
    await appear(post(), 10_000)
    const second = await appear(post({
      id: 'post-2',
      coordinates: at(22, 10),
    }), 11_000)

    expect(second).toMatchObject({ grouped: true })
    expect(world.reports).toHaveLength(1)
    expect(world.post_reports.get(world.reports[0].id)?.metadata.posts.map(entry => entry.post_id)).toEqual([
      'post-1',
      'post-2',
    ])

    const entry = world.post_reports.get(world.reports[0].id)!
    entry.metadata = {
      ...entry.metadata,
      posts: Array.from({ length: TERRITORY_POST_GROUP_MAX }, (_, index) => ({
        post_id: `filler-${index}`,
        x: 21,
        y: 10,
        at: 10_000,
      })),
    }
    expect(await appear(post({
      id: 'post-3',
      coordinates: at(23, 10),
    }), 12_000)).toMatchObject({ grouped: false })
    expect(world.reports).toHaveLength(2)

    world.post_reports.get(world.reports[1].id)!.was_read = true
    expect(await appear(post({
      id: 'post-4',
      coordinates: at(19, 10),
    }), 13_000)).toMatchObject({ grouped: false })
  })

  it('alerts the new owner when the territory grows under an existing post, never the former one again', async () => {
    const existing = post()

    const alerted = await runCommand('test:post-alert', () => alertPostsOnClaimedCells({
      cells: [ existing.coordinates ],
      previous: new Map([ [
        '21:10',
        null,
      ] ]),
      at: 20_000,
    }))
    expect(alerted).toBe(1)

    const again = await runCommand('test:post-alert', () => alertPostsOnClaimedCells({
      cells: [ existing.coordinates ],
      previous: new Map([ [
        '21:10',
        'p1',
      ] ]),
      at: 21_000,
    }))
    expect(again).toBe(0)
  })
})
