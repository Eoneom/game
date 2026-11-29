import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TroopCode, type ExpeditionEventView } from '@eoneom/api-client'

let view: ExpeditionEventView | undefined
const choose = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))
vi.mock('#expedition/hooks', () => ({
  useExpeditionEvent: () => ({ data: view, error: null, isPending: false }),
  useChooseExpeditionChoice: () => ({ mutate: choose, isPending: false }),
}))
vi.mock('#communication/report/hooks', () => ({ useGetReport: () => ({ data: undefined }) }))
vi.mock('#hook/now', () => ({ useNow: () => 1_000_000 }))

import { ExpeditionDialog, troopsLine } from '#expedition/dialog'

const pending = (overrides: Partial<ExpeditionEventView> = {}): ExpeditionEventView => ({
  id: 'e1',
  status: 'pending',
  site: { id: 's1', kind: 'public', name: 'Bunker effondré', type: 'bunker', tier: 2, coordinates: { x: 42, y: 57 } },
  movement_id: 'm1',
  arrived_at: 0,
  expires_at: 1_000_000 + (5 * 60 + 12) * 60 * 1000,
  event: { title: 'La porte qui respire', text: 'La porte souffle.', image: '/sites/bunker.webp' },
  choices: [
    { id: 'bold', stance: 'bold', label: 'Forcer la porte blindée', hint: 'Risqué', available: false, requirement_text: 'Il faut au moins 1 unité de combat' },
    { id: 'careful', stance: 'careful', label: 'Passer par la gaine d\'aération', hint: 'Lent', available: true, requirement_text: null },
    { id: 'leave', stance: 'leave', label: 'Laisser le bunker à d\'autres', hint: null, available: true, requirement_text: null },
  ],
  default_choice_id: 'careful',
  troops: [ { code: TroopCode.EXPLORER, count: 12 }, { code: TroopCode.LIGHT_TRANSPORTER, count: 4 } ],
  transport_capacity: 4800,
  result: null,
  ...overrides,
})

describe('ExpeditionDialog (slice 049)', () => {
  beforeEach(() => {
    view = pending()
    choose.mockReset()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows the scene, the troops, the choices with their disabled reason and the timeout', async () => {
    render(<ExpeditionDialog siteEventId="e1" onClose={vi.fn()} />)
    expect(screen.getByText('La porte qui respire')).toBeInTheDocument()
    expect(screen.getByText('Bunker effondré · Danger ●●○ · (42, 57)')).toBeInTheDocument()
    expect(screen.getByText(/^Vos troupes : 12 .+, 4 .+ \(cap\. 4.800\)$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Forcer la porte blindée/ })).toBeDisabled()
    expect(screen.getByText('Il faut au moins 1 unité de combat')).toBeInTheDocument()
    expect(screen.getByText('Sans réponse : Prudence dans 5 h 12')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Passer par la gaine/ }))
    expect(choose).toHaveBeenCalledWith('careful')
  })

  it('shows the outcome once resolved, without choices', () => {
    view = pending({
      status: 'resolved',
      result: { choice_id: 'careful', text: 'La gaine débouche sur une réserve.', report_id: 'r1' },
    })
    render(<ExpeditionDialog siteEventId="e1" onClose={vi.fn()} />)
    expect(screen.getByText('La gaine débouche sur une réserve.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Forcer/ })).not.toBeInTheDocument()
    expect(screen.getByText('Voir le rapport')).toBeInTheDocument()
    expect(screen.getByText('Lire dans le Journal')).toBeInTheDocument()
  })

  it('formats the troop line', () => {
    expect(troopsLine({ troops: [], transport_capacity: 0 })).toBe('Vos troupes : aucune (cap. 0)')
  })
})
