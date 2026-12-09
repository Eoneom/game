import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { FactionCode, ReportType, TerritoryError, type ReportTerritoryPassageMetadata } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), territoryPassage: vi.fn() }))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => mocks.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/inbox/report' } }),
}))
vi.mock('#helpers/api', () => ({ client: { world: { territoryPassage: mocks.territoryPassage } } }))
vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))

import { territoryPassageView } from '#territory/report-details'
import { EMPTY_DIRECTORY } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'
import { resetPassageGone } from '#territory/hooks'

const passage: ReportTerritoryPassageMetadata = {
  mover: { id: 'p2', name: 'Bob', alliance_tag: 'TAG', faction_code: FactionCode.THE_ASH_LITURGY },
  passages: [
    { movement_id: 'm1', action: 'attack', entry_at: new Date(2026, 11, 3, 14, 2).getTime() },
    { movement_id: 'm2', action: 'spy', entry_at: new Date(2026, 11, 3, 14, 9).getTime() },
  ],
}

const view = (metadata: ReportTerritoryPassageMetadata | undefined) => territoryPassageView(
  { id: 'r1', type: ReportType.TERRITORY_PASSAGE, territory_passage: metadata } as unknown as Report,
  { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }
) as ReportViewModel

const Details: React.FC<{ passage: ReportTerritoryPassageMetadata }> = ({ passage }) => {
  const model = view(passage)
  return <>{model.headline}{model.facts.map(fact => <p key={fact.label}>{fact.label} : {fact.value}</p>)}{model.details}</>
}

describe('territory passage report (slice 065)', () => {
  afterEach(() => {
    cleanup()
    act(() => resetPassageGone())
    mocks.navigate.mockReset()
    mocks.territoryPassage.mockReset()
  })

  it('shows the mover and one line per passage, nothing about origin, destination or troops', () => {
    render(<Details passage={passage} />)
    expect(screen.getByText('[TAG] Bob')).toBeInTheDocument()
    expect(document.body).toHaveTextContent(/^\[TAG\] Bob a traversé votre territoire \(2 passages\)Faction : /)
    expect(screen.getByText(/^Dernier passage/)).toHaveTextContent('14:09 — Espionnage')
    expect(view(passage).tone).toBe('alert')
    const lines = screen.getAllByRole('listitem')
    expect(lines.map(line => within(line).getByText(/—/).textContent)).toEqual([ '14:02 — Attaque', '14:09 — Espionnage' ])
    expect(screen.getAllByRole('button', { name: 'Voir sur la carte' })).toHaveLength(2)
    expect(document.body.textContent).not.toMatch(/Origine|Destination|Troupes/)
  })

  it('words a single passage without a count (slice 075)', () => {
    render(<Details passage={{ ...passage, passages: [ passage.passages[0] ] }} />)
    expect(document.body).toHaveTextContent(/^\[TAG\] Bob a traversé votre territoireFaction/)
    expect(view(undefined)).toBeNull()
  })

  it('centres the map on the movement, keeping the open report', async () => {
    mocks.territoryPassage.mockResolvedValue({ status: 'ok', data: { coordinates: { x: 12, y: 7 } } })
    render(<Details passage={passage} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Voir sur la carte' })[0])
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledTimes(1))
    expect(mocks.territoryPassage).toHaveBeenCalledWith('tok', 'm1')
    const call = mocks.navigate.mock.calls[0][0] as { to: string, search: (previous: Record<string, unknown>) => Record<string, unknown> }
    expect(call.search({ detail: 'report:r1' })).toEqual({ detail: 'report:r1', x: 12, y: 7 })
  })

  it('says the movement left once the server no longer shows it', async () => {
    mocks.territoryPassage.mockResolvedValue({ status: 'nok', error_code: TerritoryError.PASSAGE_NOT_VISIBLE })
    render(<Details passage={passage} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Voir sur la carte' })[1])
    expect(await screen.findByText('Ce mouvement a quitté votre territoire')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Voir sur la carte' })).toHaveLength(1)
    expect(mocks.navigate).not.toHaveBeenCalled()
  })
})
