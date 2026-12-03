import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/inbox/report' } }),
}))

import { battleReportTitle, encounterLine } from '#communication/report/translations'
import { INTERCEPTION_REPORT_TITLE, InterceptionOutcomeLabels, InterceptionReportDetails } from '#communication/report/interception-details'

afterEach(cleanup)

const encounter = {
  movement_action: 'attack',
  movement_continued: true,
  delay_ms: 5 * 60_000,
  cargo_looted: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  cargo_wrecked: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
}

describe('field battle reports (slice 068 §10)', () => {
  it('titles an interception and an ambush from each side; a 024 attack keeps its title', () => {
    const cell = { x: 30, y: 20 }
    expect(battleReportTitle({ context: 'interception', perspective: 'attacker', cell })).toBe('Interception réussie en (30, 20)')
    expect(battleReportTitle({ context: 'ambush', perspective: 'attacker', cell })).toBe('Embuscade en (30, 20)')
    expect(battleReportTitle({ context: 'interception', perspective: 'defender', cell })).toBe('Vos troupes ont été interceptées')
    expect(battleReportTitle({ context: 'ambush', perspective: 'defender', cell })).toBe('Vos troupes sont tombées dans une embuscade')
    expect(battleReportTitle({ context: 'attack', perspective: 'attacker', cell })).toBeNull()
    expect(battleReportTitle({ perspective: 'attacker', cell })).toBeNull()
  })

  it('tells what became of the movement met', () => {
    expect(encounterLine('defender', encounter)).toBe('Elles poursuivent leur route (retard 5 min)')
    expect(encounterLine('attacker', encounter)).toBe('Les troupes rencontrées poursuivent leur route (retard 5 min)')
    expect(encounterLine('defender', { ...encounter, movement_continued: false, delay_ms: 0 })).toBe('Elles ont été anéanties')
  })
})

describe('interception report (slice 068 §6.5)', () => {
  it('says why it failed and where the troops wait', () => {
    render(<InterceptionReportDetails interception={{ outcome: 'too_late', target_owner_player_id: 'p2', target_owner_name: '[TAG] Bob', x: 30, y: 20 }} />)
    expect(screen.getByRole('heading', { name: INTERCEPTION_REPORT_TITLE })).toBeInTheDocument()
    expect(screen.getByText(InterceptionOutcomeLabels.too_late)).toBeInTheDocument()
    expect(screen.getByText(/Case de rencontre/)).toHaveTextContent('(30, 20)')
    expect(screen.getByText('Cible : troupes de [TAG] Bob')).toBeInTheDocument()
    expect(screen.getByText('Vos troupes tiennent la case de rencontre, en halte.')).toBeInTheDocument()
  })

  it('sends the troops home when the cell was taken', () => {
    render(<InterceptionReportDetails interception={{ outcome: 'cell_taken', target_owner_player_id: null, target_owner_name: null, x: 30, y: 20 }} />)
    expect(screen.getByText('Vos troupes rentrent.')).toBeInTheDocument()
    expect(screen.queryByText(/Cible :/)).not.toBeInTheDocument()
  })
})
