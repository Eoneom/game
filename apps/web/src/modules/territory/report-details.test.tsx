import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { FactionCode, TerritoryError, type ReportTerritoryPassageMetadata } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), territoryPassage: vi.fn() }))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => mocks.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/inbox/report' } }),
}))
vi.mock('#helpers/api', () => ({ client: { world: { territoryPassage: mocks.territoryPassage } } }))
vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))

import { TerritoryPassageReportDetails } from '#territory/report-details'
import { resetPassageGone } from '#territory/hooks'

const passage: ReportTerritoryPassageMetadata = {
  mover: { id: 'p2', name: 'Bob', alliance_tag: 'TAG', faction_code: FactionCode.THE_ASH_LITURGY },
  passages: [
    { movement_id: 'm1', action: 'attack', entry_at: new Date(2026, 11, 3, 14, 2).getTime() },
    { movement_id: 'm2', action: 'spy', entry_at: new Date(2026, 11, 3, 14, 9).getTime() },
  ],
}

describe('territory passage report (slice 065)', () => {
  afterEach(() => {
    cleanup()
    act(() => resetPassageGone())
    mocks.navigate.mockReset()
    mocks.territoryPassage.mockReset()
  })

  it('shows the mover and one line per passage, nothing about origin, destination or troops', () => {
    render(<TerritoryPassageReportDetails passage={passage} />)
    expect(screen.getByRole('heading', { name: 'Passage sur votre territoire' })).toBeInTheDocument()
    expect(screen.getByText('[TAG] Bob')).toBeInTheDocument()
    const lines = screen.getAllByRole('listitem')
    expect(lines.map(line => within(line).getByText(/—/).textContent)).toEqual([ '14:02 — Attaque', '14:09 — Espionnage' ])
    expect(screen.getAllByRole('button', { name: 'Voir sur la carte' })).toHaveLength(2)
    expect(document.body.textContent).not.toMatch(/Origine|Destination|Troupes/)
  })

  it('centres the map on the movement, keeping the open report', async () => {
    mocks.territoryPassage.mockResolvedValue({ status: 'ok', data: { coordinates: { x: 12, y: 7 } } })
    render(<TerritoryPassageReportDetails passage={passage} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Voir sur la carte' })[0])
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledTimes(1))
    expect(mocks.territoryPassage).toHaveBeenCalledWith('tok', 'm1')
    const call = mocks.navigate.mock.calls[0][0] as { to: string, search: (previous: Record<string, unknown>) => Record<string, unknown> }
    expect(call.search({ detail: 'report:r1' })).toEqual({ detail: 'report:r1', x: 12, y: 7 })
  })

  it('says the movement left once the server no longer shows it', async () => {
    mocks.territoryPassage.mockResolvedValue({ status: 'nok', error_code: TerritoryError.PASSAGE_NOT_VISIBLE })
    render(<TerritoryPassageReportDetails passage={passage} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Voir sur la carte' })[1])
    expect(await screen.findByText('Ce mouvement a quitté votre territoire')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Voir sur la carte' })).toHaveLength(1)
    expect(mocks.navigate).not.toHaveBeenCalled()
  })
})
