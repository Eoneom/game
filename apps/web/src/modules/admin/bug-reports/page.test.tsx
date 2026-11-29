import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BugReportOutcome, FactionCode, type AdminBugReportDetail } from '@eoneom/api-client'

import { AuthProvider } from '#auth/context'
import { client } from '#helpers/api'
import { radioInfo } from '#ui/radio/store'
import { AdminBugReportsPage, type AdminBugReportsSearch } from './page'

vi.mock('#ui/radio/store', () => ({ radioInfo: vi.fn(), radioError: vi.fn() }))

const player = { id: 'p1', name: 'Rivet', faction_code: FactionCode.THE_CONFEDERATION }

const detail = (overrides: Partial<AdminBugReportDetail> = {}): AdminBugReportDetail => ({
  id: 'r1',
  player,
  description: 'La carte reste noire\naprès un changement de ville',
  context: {
    page: '/city/c1/world/map',
    build_id: 'f16bca4c',
    user_agent: 'Mozilla/5.0',
    viewport: { width: 1920, height: 1080, pixel_ratio: 1 },
    language: 'fr-FR',
    client_errors: [ { at: 1, kind: 'api', message: 'GET /world/cells → internal:error' } ],
    occurred_at: 1,
    server: { location: { kind: 'city', id: 'c1', name: 'Ville-Mère', coordinates: { x: 12, y: 34 } }, server_version: 'f16bca4c' },
  },
  status: 'open',
  outcome: null,
  note: null,
  closed_by: null,
  closed_at: null,
  created_at: 1,
  ...overrides,
})

const renderPage = (search: AdminBugReportsSearch, onNavigate = vi.fn()) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AdminBugReportsPage search={search} onNavigate={onNavigate} />
      </AuthProvider>
    </QueryClientProvider>
  )
  return onNavigate
}

/** Slice 063 §4: the operator console page. */
describe('AdminBugReportsPage', () => {
  beforeEach(() => {
    window.localStorage.setItem('token', 'tok-admin')
    vi.spyOn(client.admin, 'getBugReports').mockImplementation(async (_token, { status } = {}) => ({
      status: 'ok',
      data: {
        reports: status === 'closed' ? [] : [ {
          id: 'r1',
          player,
          created_at: 1,
          first_line: 'La carte reste noire',
          page: '/city/c1/world/map',
          build_id: 'f16bca4c',
          status: 'open',
          outcome: null,
        } ],
        total: status === 'closed' ? 0 : 1,
        page: 1,
        page_size: 20,
        open_count: 1,
      },
    }))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(radioInfo).mockClear()
    window.localStorage.clear()
  })

  it('lists the open reports and switches the filter', async () => {
    const user = userEvent.setup()
    const onNavigate = renderPage({})
    expect(await screen.findByText('La carte reste noire')).toBeInTheDocument()
    expect(client.admin.getBugReports).toHaveBeenCalledWith('tok-admin', { status: 'open', page: 1 })
    expect(screen.getByText('Rivet')).toBeInTheDocument()
    expect(screen.getByText('f16bca4c')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clôturés' }))
    expect(onNavigate).toHaveBeenCalledWith({ status: 'closed', page: 1, report: undefined })

    await user.click(screen.getByRole('button', { name: 'La carte reste noire' }))
    expect(onNavigate).toHaveBeenCalledWith({ status: 'open', page: 1, report: 'r1' })
  })

  it('asks the server for the closed reports', async () => {
    renderPage({ status: 'closed' })
    expect(await screen.findByText('Aucun rapport.')).toBeInTheDocument()
    expect(client.admin.getBugReports).toHaveBeenCalledWith('tok-admin', { status: 'closed', page: 1 })
  })

  it('shows the context and closes the report with an outcome and a note', async () => {
    vi.spyOn(client.admin, 'getBugReport').mockResolvedValue({ status: 'ok', data: detail() })
    const close = vi.spyOn(client.admin, 'closeBugReport').mockResolvedValue({
      status: 'ok',
      data: detail({ status: 'closed', outcome: BugReportOutcome.DUPLICATE }),
    })
    const user = userEvent.setup()
    renderPage({ report: 'r1' })

    expect(await screen.findByText('Ville Ville-Mère (12.34)')).toBeInTheDocument()
    expect(screen.getByText('GET /world/cells → internal:error')).toBeInTheDocument()
    expect(screen.getByText('1920 × 1080 (×1)')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Issue'), 'duplicate')
    await user.type(screen.getByLabelText('Note pour le joueur (facultative)'), 'Suivi avec le rapport du 12.')
    await user.click(screen.getByRole('button', { name: 'Clôturer et prévenir le joueur' }))

    await waitFor(() => expect(close).toHaveBeenCalledWith('tok-admin', 'r1', { outcome: 'duplicate', note: 'Suivi avec le rapport du 12.' }))
    await waitFor(() => expect(radioInfo).toHaveBeenCalledWith('Rapport clôturé, le joueur est prévenu'))
  })

  it('shows the outcome of a closed report and reopens it', async () => {
    vi.spyOn(client.admin, 'getBugReport').mockResolvedValue({
      status: 'ok',
      data: detail({ status: 'closed', outcome: BugReportOutcome.FIXED, note: 'Corrigé ce soir', closed_by: { id: 'a1', name: 'Operateur' }, closed_at: 2 }),
    })
    const reopen = vi.spyOn(client.admin, 'reopenBugReport').mockResolvedValue({ status: 'ok', data: detail() })
    const user = userEvent.setup()
    renderPage({ status: 'closed', report: 'r1' })

    expect(await screen.findByText('Corrigé')).toBeInTheDocument()
    expect(screen.getByText('Note : Corrigé ce soir')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rouvrir' }))
    await waitFor(() => expect(reopen).toHaveBeenCalledWith('tok-admin', 'r1'))
  })
})
