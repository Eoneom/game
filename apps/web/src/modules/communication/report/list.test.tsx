import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReportType } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  listReports: vi.fn(),
  getReport: vi.fn(),
  markAll: vi.fn(),
}))

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...await importOriginal<typeof import('@tanstack/react-router')>(),
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
}))
vi.mock('#communication/report/hooks', () => ({
  useListReports: mocks.listReports,
  useGetReport: mocks.getReport,
  useCountUnreadReports: () => ({ data: 2 }),
  useMarkAllReportsAsRead: () => ({ mutate: mocks.markAll, isPending: false }),
}))
vi.mock('#communication/report/details', () => ({ ReportDetails: () => <p>détail du rapport</p> }))
vi.mock('#communication/inbox-tabs', () => ({ InboxTabs: () => null }))
vi.mock('#ui/layout/page', () => ({
  LayoutPage: ({ children, details }: { children: React.ReactNode, details?: React.ReactNode }) => <>{children}{details}</>,
}))
vi.mock('#movement/location-label', async importOriginal => ({
  ...await importOriginal<typeof import('#movement/location-label')>(),
  useLocationDirectory: () => ({ cities: [ { id: 'c1', name: 'Bourg-Sud', coordinates: { x: 1, y: 1 } } ], outposts: [], allied_cities: [] }),
}))

import { ReportList } from '#communication/report/list'
import { ReportTypeLabels } from '#communication/report/translations'
import { ReportPage } from '#communication/page'
import { Route as InboxReportRoute } from '../../../routes/inbox/report'
import type { ReportItem } from '#types'

afterEach(cleanup)

const item = (id: string, was_read: boolean, outcome: ReportItem['outcome'] = null, type = ReportType.BATTLE): ReportItem => ({
  id,
  type,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 4, y: 5 },
  was_read,
  outcome,
})

const renderList = (reports: ReportItem[], props: Partial<React.ComponentProps<typeof ReportList>> = {}) => render(
  <ReportList
    reports={reports}
    currentPage={1}
    total={reports.length}
    pageSize={10}
    wasReadFilter={undefined}
    unreadCount={5}
    markAllPending={false}
    onPageChange={vi.fn()}
    onFilterChange={vi.fn()}
    onReportSelect={vi.fn()}
    onMarkAllAsRead={vi.fn()}
    {...props}
  />
)

const headings = () => screen.queryAllByRole('heading', { level: 2 }).map(heading => heading.textContent)

describe('report list (slice 075 §2)', () => {
  it('heads the unread group with its count and the read group under « Tous »', () => {
    renderList([ item('r1', false), item('r2', false), item('r3', true) ])
    expect(headings()).toEqual([ 'Non lus (5)', 'Déjà lus' ])
    const rows = screen.getAllByRole('listitem')
    expect(rows.map(row => row.querySelector('h2')?.textContent ?? 'row')).toEqual([ 'Non lus (5)', 'row', 'row', 'Déjà lus', 'row' ])
  })

  it('shows only the group the page holds', () => {
    renderList([ item('r3', true), item('r4', true) ])
    expect(headings()).toEqual([ 'Déjà lus' ])
  })

  it('has no group headings under « Non lus » or « Lus »', () => {
    renderList([ item('r1', false) ], { wasReadFilter: false })
    expect(headings()).toEqual([])
    cleanup()
    renderList([ item('r3', true) ], { wasReadFilter: true })
    expect(headings()).toEqual([])
  })

  it('says the outcome in a word, coloured, and nothing for a report without one', () => {
    renderList([ item('r1', false, 'victory'), item('r2', true, 'failure', ReportType.SPY), item('r3', true, 'cancelled', ReportType.SPY), item('r4', true, null, ReportType.TRANSPORT) ])
    expect(screen.getByText('Victoire')).toHaveClass('text-terminal')
    expect(screen.getByText('Échec')).toHaveClass('text-danger')
    expect(screen.getByText('Annulé')).toHaveClass('text-amber')
    const transport = screen.getByRole('button', { name: new RegExp(`^${ReportTypeLabels[ReportType.TRANSPORT]}`) })
    expect(transport).not.toHaveTextContent(/·/)
  })

  it('names a known place on the rows', () => {
    renderList([ item('r1', false) ], { directory: { cities: [ { id: 'c1', name: 'Bourg-Sud', coordinates: { x: 1, y: 1 } } ], outposts: [], allied_cities: [] } })
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Bourg-Sud (1, 1)')
  })

  it('marks the active filter as pressed', () => {
    const onFilterChange = vi.fn()
    renderList([], { wasReadFilter: false, onFilterChange })
    expect(screen.getByRole('button', { name: 'Non lus' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Tous' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Lus' }))
    expect(onFilterChange).toHaveBeenCalledWith(true)
  })
})

describe('report page filter (slice 075 §2)', () => {
  beforeEach(() => {
    mocks.listReports.mockReset().mockReturnValue({ data: { reports: [ item('r1', false, 'defeat') ], total: 30, page_size: 10 } })
    mocks.getReport.mockReset().mockReturnValue({ data: undefined })
  })

  it.each([
    [ undefined, undefined, 'Tous' ],
    [ 'unread', false, 'Non lus' ],
    [ 'read', true, 'Lus' ],
  ] as const)('reads the %s filter from the URL', (filter, wasRead, pressed) => {
    render(<ReportPage selectedReportId={null} onReportSelect={vi.fn()} filter={filter} onFilterChange={vi.fn()} />)
    expect(mocks.listReports).toHaveBeenLastCalledWith(1, wasRead)
    expect(screen.getByRole('button', { name: pressed })).toHaveAttribute('aria-pressed', 'true')
  })

  it('writes the chosen filter back, and goes back to page 1 when it changes', () => {
    const onFilterChange = vi.fn()
    const { rerender } = render(<ReportPage selectedReportId={null} onReportSelect={vi.fn()} onFilterChange={onFilterChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Suivante' }))
    expect(mocks.listReports).toHaveBeenLastCalledWith(2, undefined)

    fireEvent.click(screen.getByRole('button', { name: 'Non lus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tous' }))
    expect(onFilterChange.mock.calls).toEqual([ [ 'unread' ], [ 'read' ], [ undefined ] ])

    rerender(<ReportPage selectedReportId={null} onReportSelect={vi.fn()} filter="unread" onFilterChange={onFilterChange} />)
    expect(mocks.listReports).toHaveBeenLastCalledWith(1, false)
  })

  it('names the places of the rows and opens the selected report', () => {
    mocks.getReport.mockReturnValue({ data: { id: 'r1' } })
    render(<ReportPage selectedReportId="r1" onReportSelect={vi.fn()} onFilterChange={vi.fn()} />)
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Bourg-Sud (1, 1)')
    expect(screen.getByText('détail du rapport')).toBeInTheDocument()
  })
})

describe('/inbox/report search (slice 075 §2)', () => {
  const validate = InboxReportRoute.options.validateSearch as (search: Record<string, unknown>) => Record<string, unknown>

  it('keeps a known filter and drops anything else', () => {
    expect(validate({ filter: 'unread' })).toEqual({ report_id: undefined, filter: 'unread' })
    expect(validate({ filter: 'read' })).toEqual({ report_id: undefined, filter: 'read' })
    expect(validate({ filter: 'all' })).toEqual({ report_id: undefined, filter: undefined })
  })

  it('redirects an older report link to the detail, keeping the filter', () => {
    const beforeLoad = InboxReportRoute.options.beforeLoad as (args: { search: Record<string, unknown> }) => void
    const thrown = (() => {
      try {
        beforeLoad({ search: { report_id: 'r7', filter: 'unread' } })
      } catch (error) {
        return error as { options: { search: Record<string, unknown> } }
      }
      return null
    })()
    expect(thrown?.options.search).toEqual({ detail: 'report:r7', filter: 'unread' })
    expect(() => beforeLoad({ search: {} })).not.toThrow()
  })
})
