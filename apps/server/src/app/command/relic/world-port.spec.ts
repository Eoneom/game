import { Factory } from '#app/factory'
import * as resolve from '#app/command/expedition/resolve'
import {
  endSurfacing,
  surfaceSite,
} from '#app/command/relic/world-port'
import { RelicWorld } from '#app/test-support/relic-world'
import { AppEvent } from '#core/events'
import type { Repository } from '#app/port/repository/generic'

const AT = 5_000_000

/** « Résurgence » sites of an excavation relic (slice 050). */
describe('relic surfacing sites (slice 050)', () => {
  let world: RelicWorld
  let emitted: string[]
  let resolved: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    world = new RelicWorld()
    world.install()
    world.seedCopies()
    emitted = []
    resolved = vi.spyOn(resolve, 'resolveSiteEvent').mockResolvedValue({} as never)
    vi.spyOn(Factory.getEventBus(), 'emit').mockImplementation(((name: string) => {
      emitted.push(name)
      return true
    }) as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const surface = (cell = {
    x: 12,
    y: 12,
  }) => surfaceSite({
    relic_code: 'varga_eye',
    cell,
    world_event_id: 'we-1',
    expires_at: AT + 1_000,
    at: AT,
  })

  it('opens a dig site with the relic on the free cell and announces it', async () => {
    const site = await surface()

    expect(site).toMatchObject({
      kind: 'surfacing',
      type: 'dig',
      coordinates: {
        x: 12,
        y: 12,
      },
      relic_code: 'varga_eye',
      world_event_id: 'we-1',
      spawned_at: AT,
      expires_at: AT + 1_000,
      owner_player_id: null,
    })
    expect(world.sites.get(site!.id)).toEqual(site)
    expect(emitted).toEqual([ AppEvent.WorldSitesUpdated ])
  })

  it('moves to the nearest free cell when a city stands on the cell', async () => {
    const player = world.addPlayer()
    world.addCity({
      player_id: player.id,
      at: {
        x: 12,
        y: 12,
      },
    })

    const site = await surface()

    expect(site?.coordinates).not.toEqual({
      x: 12,
      y: 12,
    })
    expect(Math.max(Math.abs(site!.coordinates.x - 12), Math.abs(site!.coordinates.y - 12))).toBeLessThanOrEqual(2)
  })

  it('ends the surfacing: its pending events resolve « Le terrain a changé » and the site goes', async () => {
    const site = (await surface())!
    const other = (await surfaceSite({
      relic_code: 'strain_heart',
      cell: {
        x: 3,
        y: 3,
      },
      world_event_id: 'we-other',
      expires_at: AT + 1_000,
      at: AT,
    }))!
    const repository = Factory.getRepository()
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      ...repository,
      site_event: { listPendingBySite: vi.fn(async ({ site_id }: { site_id: string }) => site_id === site.id ? [ { id: 'event-1' } ] : []) },
    } as unknown as Repository)
    emitted = []

    await endSurfacing({
      world_event_id: 'we-1',
      at: AT + 500,
    })

    expect(resolved).toHaveBeenCalledWith({
      site_event_id: 'event-1',
      choice_id: null,
      by: 'timeout',
      at: AT + 500,
      terrain_changed: true,
    })
    expect(world.sites.has(site.id)).toBe(false)
    expect(world.sites.has(other.id)).toBe(true)
    expect(emitted).toEqual([ AppEvent.WorldSitesUpdated ])

    emitted = []
    await endSurfacing({
      world_event_id: 'we-gone',
      at: AT + 600,
    })
    expect(emitted).toEqual([])
  })
})
