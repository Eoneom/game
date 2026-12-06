import { adminDeleteSite } from '#app/command/site/admin'
import { resolveSiteEvent } from '#app/command/expedition/resolve'
import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import { AppEvent } from '#core/events'
import { SiteError } from '#core/site/error'

vi.mock('#app/command/expedition/resolve')

const AT = 9_000

/** Admin removal of a site (slice 049). */
describe('adminDeleteSite (slice 049)', () => {
  let sites: Map<string, { id: string, owner_player_id: string | null }>
  let emitted: { name: string, payload: unknown }[]

  beforeEach(() => {
    sites = new Map([
      [ 'site-public', {
        id: 'site-public',
        owner_player_id: null,
      } ],
      [ 'site-owned', {
        id: 'site-owned',
        owner_player_id: 'player-1',
      } ],
    ])
    emitted = []
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      site: {
        getForUpdate: vi.fn(async (site_id: string) => sites.get(site_id) ?? null),
        delete: vi.fn(async (site_id: string) => {
          sites.delete(site_id)
        }),
      },
      site_event: {
        listPendingBySite: vi.fn(async ({ site_id }: { site_id: string }) => site_id === 'site-public'
          ? [ { id: 'event-1' }, { id: 'event-2' } ]
          : []),
      },
    } as unknown as Repository)
    vi.spyOn(Factory.getEventBus(), 'emit').mockImplementation(((name: string, payload: unknown) => {
      emitted.push({
        name,
        payload,
      })
      return true
    }) as never)
    vi.mocked(resolveSiteEvent).mockResolvedValue({} as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(resolveSiteEvent).mockReset()
  })

  it('resolves the pending events as « Le terrain a changé », deletes the site and refreshes the world sites', async () => {
    expect(await adminDeleteSite({
      site_id: 'site-public',
      at: AT,
    })).toBe(2)
    expect(vi.mocked(resolveSiteEvent).mock.calls.map(([ args ]) => args)).toEqual([ 'event-1', 'event-2' ].map(site_event_id => ({
      site_event_id,
      choice_id: null,
      by: 'timeout',
      at: AT,
      terrain_changed: true,
    })))
    expect(sites.has('site-public')).toBe(false)
    expect(emitted).toEqual([
      {
        name: AppEvent.WorldSitesUpdated,
        payload: {},
      },
    ])
  })

  it('tells the owner of a private site', async () => {
    expect(await adminDeleteSite({
      site_id: 'site-owned',
      at: AT,
    })).toBe(0)
    expect(emitted).toEqual([
      {
        name: AppEvent.SiteUpdated,
        payload: {
          player_id: 'player-1',
          site_id: 'site-owned',
        },
      },
    ])
  })

  it('refuses an unknown site', async () => {
    await expect(adminDeleteSite({
      site_id: 'nope',
      at: AT,
    })).rejects.toThrow(SiteError.NOT_FOUND)
    expect(resolveSiteEvent).not.toHaveBeenCalled()
  })
})
