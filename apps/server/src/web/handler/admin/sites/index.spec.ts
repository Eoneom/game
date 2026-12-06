import { adminDeleteSite } from '#app/command/site/admin'
import { spawnSite } from '#app/command/site/spawn'
import { resolveSiteEvent } from '#app/command/expedition/resolve'
import { listAdminSites } from '#app/query/expedition/admin'
import { ExpeditionError } from '#core/expedition/error'
import { SiteError } from '#core/site/error'
import {
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import {
  adminExpeditionResolveHandler,
  adminSiteDeleteHandler,
  adminSiteSpawnHandler,
  adminSitesListHandler,
} from './index'

vi.mock('#app/command/site/admin')
vi.mock('#app/command/site/spawn')
vi.mock('#app/command/expedition/resolve')
vi.mock('#app/query/expedition/admin')

describe('admin site handlers (slice 049)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('lists the sites', async () => {
    vi.mocked(listAdminSites).mockResolvedValue({ sites: [] } as never)
    expect((await callHandler(adminSitesListHandler)).body).toEqual({
      status: 'ok',
      data: { sites: [] },
    })
    vi.mocked(listAdminSites).mockRejectedValue(new Error('boom'))
    expect(errorMessage(await callHandler(adminSitesListHandler))).toBe('boom')
  })

  it('spawns a typed site on whole coordinates with a known tier', async () => {
    vi.mocked(spawnSite).mockResolvedValue([ { id: 's1' } ] as never)
    const call = await callHandler(adminSiteSpawnHandler, {
      body: {
        type: 'bunker',
        x: 4,
        y: 5,
        tier: 2,
      },
    })
    expect(spawnSite).toHaveBeenCalledWith(expect.objectContaining({
      type: 'bunker',
      count: 1,
      tier: 2,
      coordinates: {
        x: 4,
        y: 5,
      },
    }))
    expect(call.body).toEqual({
      status: 'ok',
      data: { site_ids: [ 's1' ] },
    })
  })

  it('spawns a random site when the tier and coordinates are not usable', async () => {
    vi.mocked(spawnSite).mockResolvedValue([ { id: 's2' } ] as never)
    await callHandler(adminSiteSpawnHandler, {
      body: {
        x: 1.5,
        y: 2,
        tier: 9,
      },
    })
    await callHandler(adminSiteSpawnHandler, { body: undefined })
    for (const [ args ] of vi.mocked(spawnSite).mock.calls) {
      expect(args).toMatchObject({
        type: undefined,
        tier: undefined,
        coordinates: undefined,
      })
    }
  })

  it('refuses an unknown type and reports a world without free cell', async () => {
    expect(errorMessage(await callHandler(adminSiteSpawnHandler, { body: { type: 'castle' } }))).toBe(SiteError.INVALID_TYPE)
    expect(spawnSite).not.toHaveBeenCalled()
    vi.mocked(spawnSite).mockResolvedValue([])
    expect(errorMessage(await callHandler(adminSiteSpawnHandler, { body: {} }))).toBe(SiteError.NO_FREE_CELL)
  })

  it('deletes a site and answers the events it resolved', async () => {
    vi.mocked(adminDeleteSite).mockResolvedValue(3 as never)
    const call = await callHandler(adminSiteDeleteHandler, { params: { site_id: SOME_ID } })
    expect(adminDeleteSite).toHaveBeenCalledWith(expect.objectContaining({ site_id: SOME_ID }))
    expect(call.body).toEqual({
      status: 'ok',
      data: { resolved_events: 3 },
    })
    expect(errorMessage(await callHandler(adminSiteDeleteHandler, { params: { site_id: 'x' } }))).toBe(SiteError.NOT_FOUND)
    expect(errorMessage(await callHandler(adminSiteDeleteHandler))).toBe(SiteError.NOT_FOUND)
  })

  it('resolves an expedition event with the player\'s choice, or as a timeout', async () => {
    vi.mocked(resolveSiteEvent).mockResolvedValue({ report_id: 'r1' } as never)
    const params = { site_event_id: SOME_ID }
    const call = await callHandler(adminExpeditionResolveHandler, {
      params,
      body: { choice_id: 'fight' },
    })
    await callHandler(adminExpeditionResolveHandler, { params })
    expect(vi.mocked(resolveSiteEvent).mock.calls.map(([ args ]) => [ args.choice_id, args.by ])).toEqual([
      [ 'fight', 'player' ],
      [ null, 'timeout' ],
    ])
    expect(call.body).toEqual({
      status: 'ok',
      data: { report_id: 'r1' },
    })
    expect(errorMessage(await callHandler(adminExpeditionResolveHandler, { params: { site_event_id: '1' } }))).toBe(ExpeditionError.EVENT_NOT_FOUND)
    expect(errorMessage(await callHandler(adminExpeditionResolveHandler))).toBe(ExpeditionError.EVENT_NOT_FOUND)
  })
})
