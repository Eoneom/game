import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, renderHook, screen, within } from '@testing-library/react'
import { AppEvent, FactionCode, ReportType, type ReportTerritoryPostMetadata, type TerritoryPostEventPayload } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  invalidateQueries: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/inbox/report' } }),
}))
vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: mocks.invalidateQueries } }))

import { registerTerritoryWsListeners } from '#territory/ws-listener'
import { postLine, postRadioText } from '#territory/format'
import { territoryPostView } from '#territory/post-report-details'
import { EMPTY_DIRECTORY } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current
const at = (hours: number, minutes: number) => new Date(2026, 11, 3, hours, minutes).getTime()

const payload = (overrides: Partial<TerritoryPostEventPayload> = {}): TerritoryPostEventPayload => ({
  player_id: 'me',
  report_id: 'r1',
  post_id: 'post-1',
  post_owner: { id: 'p2', name: 'Bob', alliance_tag: 'TAG' },
  coordinates: { x: 21, y: 10 },
  at: at(14, 2),
  post_count: 1,
  grouped: false,
  ...overrides,
})

describe('stationing alert (slice 068 §4.4)', () => {
  beforeEach(() => registerTerritoryWsListeners())

  afterEach(() => {
    cleanup()
    resetRadio()
    mocks.invalidateQueries.mockReset()
  })

  it('words the alert, grouped posts by their count', () => {
    expect(postRadioText(payload())).toBe('Des troupes de [TAG] Bob stationnent sur votre territoire en (21, 10)')
    expect(postRadioText(payload({ post_count: 3 }))).toBe('Des troupes de [TAG] Bob stationnent sur votre territoire (3 postes)')
    expect(postLine({ at: at(14, 2), x: 21, y: 10 })).toBe('14:02 — (21, 10)')
  })

  it('pushes an ALERTE with « Lire » and « Voir sur la carte », replaced in place when grouped', () => {
    mocks.handlers.get(AppEvent.TerritoryPost)?.(payload())
    expect(radio()[0]).toMatchObject({
      channel: 'alerte',
      action: 'Lire',
      link: { to: '/inbox/report', search: { detail: 'report:r1' } },
      extra: { label: 'Voir sur la carte' },
    })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: [ 'reports' ] })
    mocks.handlers.get(AppEvent.TerritoryPost)?.(payload({ post_id: 'post-2', post_count: 2, grouped: true }))
    expect(radio()).toHaveLength(1)
    expect(radio()[0].text).toMatch(/\(2 postes\)$/)
  })

  it('centres the map on the post', async () => {
    mocks.handlers.get(AppEvent.TerritoryPost)?.(payload())
    const showOnMap = vi.fn()
    await radio()[0].extra?.run({ showOnMap })
    expect(showOnMap).toHaveBeenCalledWith({ x: 21, y: 10 })
  })

  it('lists the posts of the report, the owner and nothing else', () => {
    const post: ReportTerritoryPostMetadata = {
      post_owner: { id: 'p2', name: 'Bob', alliance_tag: 'TAG', faction_code: FactionCode.THE_ASH_LITURGY },
      posts: [
        { post_id: 'post-1', x: 21, y: 10, at: at(14, 2) },
        { post_id: 'post-2', x: 22, y: 10, at: at(14, 9) },
      ],
    }
    const view = (metadata: ReportTerritoryPostMetadata | undefined) => territoryPostView(
      { id: 'r1', type: ReportType.TERRITORY_POST, territory_post: metadata } as unknown as Report,
      { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }
    ) as ReportViewModel
    const model = view(post)
    render(<>{model.headline}{model.details}</>)
    expect(model.tone).toBe('alert')
    expect(model.facts.map(fact => fact.label)).toEqual([ 'Faction', 'Dernier poste' ])
    expect(document.body).toHaveTextContent(/^Des troupes de \[TAG\] Bob stationnent sur votre territoire \(2 postes\)/)
    expect(screen.getByText('[TAG] Bob')).toBeInTheDocument()
    expect(view(undefined)).toBeNull()
    const lines = screen.getAllByRole('listitem')
    expect(lines.map(line => within(line).getByText(/—/).textContent)).toEqual([ '14:02 — (21, 10)', '14:09 — (22, 10)' ])
    expect(screen.getAllByRole('button', { name: 'Voir sur la carte' })).toHaveLength(2)
    expect(document.body.textContent).not.toMatch(/Troupes :|Origine|Destination/)
  })
})
