import React from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DefenseCode, ReportType, TroopCode } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  markUnread: vi.fn(),
  context: { directory: { cities: [], outposts: [], allied_cities: [] }, viewerId: 'me', origin: null as null | { kind: 'city', id: string }, now: 0 },
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search, className }: { children: React.ReactNode, to: string, search?: Record<string, string>, className?: string }) => (
    <a href={search ? `${to}?${new URLSearchParams(search)}` : to} className={className}>{children}</a>
  ),
  useNavigate: () => mocks.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string, search: Record<string, unknown> } }) => unknown }) =>
    select({ location: { pathname: '/inbox/report', search: { detail: 'report:r1', filter: 'unread' } } }),
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#communication/report/hooks', () => ({ useMarkReportUnread: () => ({ mutate: mocks.markUnread, isPending: false }) }))
vi.mock('#communication/report/context', async importOriginal => ({
  ...await importOriginal<typeof import('#communication/report/context')>(),
  useReportContext: () => mocks.context,
}))

import { ReportDetails } from '#communication/report/details'
import { plural, ReportTroopList, ReportView, resolvePlace, type ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'

afterEach(() => {
  cleanup()
  mocks.navigate.mockReset()
  mocks.markUnread.mockReset()
  mocks.context.origin = null
})

const NONE = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const report = (overrides: Partial<Report> = {}): Report => ({
  id: 'r1',
  type: ReportType.TRANSPORT,
  recorded_at: new Date(2026, 11, 9, 14, 2).getTime(),
  origin: { x: 1, y: 2 },
  destination: { x: 3, y: 4 },
  was_read: true,
  troops: [],
  resources: NONE,
  remaining_resources: NONE,
  ...overrides,
} as unknown as Report)

const model = (overrides: Partial<ReportViewModel> = {}): ReportViewModel => ({
  headline: 'Victoire à Bourg-Sud : 3 ennemis éliminés, aucune perte',
  tone: 'success',
  facts: [ { label: 'Adversaire', value: 'Gardienne' } ],
  ...overrides,
})

describe('report detail layout (slice 075 §3.1)', () => {
  it('stacks the eyebrow, one coloured Headline, the key facts, the next steps and the details', () => {
    render(<ReportView report={report({ type: ReportType.BATTLE })} view={model({
      actions: [ { label: 'Espionner', to: '/city/c1/world/movement/send', search: { action: 'spy', x: 3, y: 4 } } ],
      details: <details><summary>Déroulé du combat (2 tours)</summary><p>tour 1</p></details>,
      hero: <img alt="relique" src="/relic.png" />,
    })} />)

    expect(document.querySelector('time')?.parentElement?.textContent).toMatch(/^Bataille · /)
    expect(document.querySelector('time')).toHaveAttribute('dateTime', new Date(2026, 11, 9, 14, 2).toISOString())
    const [ headline ] = screen.getAllByRole('heading', { level: 1 })
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(headline).toHaveTextContent('Victoire à Bourg-Sud : 3 ennemis éliminés, aucune perte')
    expect(headline).toHaveClass('text-terminal')
    expect(headline).toHaveAttribute('data-tone', 'success')
    const facts = screen.getByRole('definition').closest('dl') as HTMLElement
    expect(facts).toHaveAttribute('aria-label', 'L\'essentiel')
    expect(within(facts).getByRole('term')).toHaveTextContent('Adversaire')
    expect(screen.getByRole('img', { name: 'relique' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Espionner' })).toHaveAttribute('href', '/city/c1/world/movement/send?action=spy&x=3&y=4')
    expect(screen.getByRole('heading', { level: 2, name: 'Détails' })).toBeInTheDocument()
    expect((screen.getByText('Déroulé du combat (2 tours)').closest('details') as HTMLDetailsElement).open).toBe(false)
  })

  it.each([
    [ 'success', 'text-terminal' ],
    [ 'failure', 'text-danger' ],
    [ 'alert', 'text-danger' ],
    [ 'neutral', 'text-amber' ],
  ] as const)('colours a %s Headline %s', (tone, colour) => {
    render(<ReportView report={report()} view={model({ tone })} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass(colour)
  })

  it('keeps at most six key facts and draws no empty block', () => {
    const facts = Array.from({ length: 8 }, (_, index) => ({ label: `Fait ${index + 1}`, value: String(index + 1) }))
    const { unmount } = render(<ReportView report={report()} view={model({ facts })} />)
    expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual([ 'Fait 1', 'Fait 2', 'Fait 3', 'Fait 4', 'Fait 5', 'Fait 6' ])
    unmount()

    render(<ReportView report={report()} view={model({ facts: [], actions: [] })} />)
    expect(screen.queryByRole('term')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Détails' })).toBeNull()
    expect(screen.queryAllByRole('link')).toEqual([])
  })

  it('« Marquer comme non lu » closes the detail, then marks the report unread', () => {
    render(<ReportView report={report()} view={model()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme non lu' }))

    expect(mocks.navigate).toHaveBeenCalledTimes(1)
    const call = mocks.navigate.mock.calls[0][0] as { search: (previous: Record<string, unknown>) => Record<string, unknown> }
    expect(call.search({ detail: 'report:r1', filter: 'unread' })).toEqual({ detail: undefined, filter: 'unread' })
    expect(mocks.markUnread).toHaveBeenCalledWith('r1')
    expect(mocks.navigate.mock.invocationCallOrder[0]).toBeLessThan(mocks.markUnread.mock.invocationCallOrder[0])
  })
})

describe('report detail dispatch (slice 075 §3)', () => {
  it('renders each kind through its builder, with the reader\'s context', () => {
    mocks.context.origin = { kind: 'city', id: 'c1' }
    render(<ReportDetails report={report({
      type: ReportType.COLLECT,
      troops: [ { code: TroopCode.RECYCLER, count: 10 } ],
      resources: { ...NONE, plastic: 1_500 },
      remaining_resources: { ...NONE, plastic: 3_000 },
    })} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Récupération en (3, 4) : épaves rapportées')
    expect(screen.getByRole('link', { name: 'Récupérer le reste' })).toHaveAttribute('href', '/city/c1/world/movement/send?action=collect&x=3&y=4')
  })

  it('falls back to the type, the route, the amounts and the troops when the metadata is missing', () => {
    render(<ReportDetails report={report({
      type: ReportType.TRADE,
      resources: { ...NONE, water: 40 },
      remaining_resources: { ...NONE, plastic: 7 },
      troops: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 2 } ],
    })} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Bourse')
    expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual([ 'Départ', 'Destination', 'Ressources', 'Renvoyé' ])
    expect(screen.getByRole('list', { name: 'Troupes' })).toHaveTextContent('× 2')
  })

  it('shows a bare generic view without amounts nor troops, and nothing without a report', () => {
    const { container, unmount } = render(<ReportDetails report={report({ type: ReportType.SPY })} />)
    expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual([ 'Départ', 'Destination' ])
    expect(screen.queryByRole('heading', { name: 'Détails' })).toBeNull()
    expect(container).not.toBeEmptyDOMElement()
    unmount()
    expect(render(<ReportDetails />).container).toBeEmptyDOMElement()
  })
})

describe('report layout helpers (slice 075 §3.1)', () => {
  it('words counts with a zero form', () => {
    expect(plural(0, 'perte', 'pertes', 'aucune perte')).toBe('aucune perte')
    expect(plural(0, 'perte', 'pertes')).toBe('0 perte')
    expect(plural(1, 'perte', 'pertes')).toBe('1 perte')
    expect(plural(1200, 'perte', 'pertes').replace(/ /g, ' ')).toBe('1 200 pertes')
  })

  it('names a place from the report, the own outposts, the allied cities, else the cell', () => {
    const directory = {
      cities: [ { id: 'c1', name: 'Bourg-Sud', coordinates: { x: 1, y: 1 } } ],
      outposts: [ { id: 'o1', coordinates: { x: 2, y: 2 } } ],
      allied_cities: [ { tag: 'ABC', name: 'Rive', coordinates: { x: 3, y: 3 } } ],
    }
    expect(resolvePlace({ x: 9, y: 9 }, directory, { name: 'Ailleurs' })).toEqual({ kind: 'city', name: 'Ailleurs', coordinates: { x: 9, y: 9 } })
    expect(resolvePlace({ x: 9, y: 9 }, directory, { outpost: true })).toEqual({ kind: 'outpost', coordinates: { x: 9, y: 9 } })
    expect(resolvePlace({ x: 1, y: 1 }, directory)).toEqual({ kind: 'city', name: 'Bourg-Sud', coordinates: { x: 1, y: 1 } })
    expect(resolvePlace({ x: 2, y: 2 }, directory)).toEqual({ kind: 'outpost', coordinates: { x: 2, y: 2 } })
    expect(resolvePlace({ x: 3, y: 3 }, directory)).toEqual({ kind: 'city', name: '[ABC] Rive', coordinates: { x: 3, y: 3 } })
    expect(resolvePlace({ x: 4, y: 4 }, directory)).toEqual({ kind: 'cell', coordinates: { x: 4, y: 4 } })
  })

  it('lists units with a thumb, a link only for the viewer\'s own, and « × N »', () => {
    const { unmount } = render(<ReportTroopList lines={[ { code: TroopCode.LEGIONNAIRE, count: 3 }, { kind: 'defense', code: DefenseCode.TURRET, count: 1 } ]} own label="Vos pertes" />)
    const list = screen.getByRole('list', { name: 'Vos pertes' })
    expect(within(list).getAllByRole('link')).toHaveLength(2)
    expect(list).toHaveTextContent('× 3')
    unmount()

    render(<ReportTroopList lines={[ { code: TroopCode.LEGIONNAIRE, count: 3 } ]} own={false} label="Pertes ennemies" />)
    expect(within(screen.getByRole('list', { name: 'Pertes ennemies' })).queryByRole('link')).toBeNull()
  })
})
