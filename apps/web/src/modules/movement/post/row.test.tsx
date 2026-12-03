import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CombatStrategy, MovementAction, Terrain, TroopCode, type TroopPost } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/city/c1/world/movement' } }),
}))

import { PostRow } from '#movement/post/row'
import { ambushBlocker, meetingLabel, postBadge, resumeLabel, timeLeftLabel } from '#movement/post/format'

afterEach(cleanup)

const NOW = 1_000_000_000
const post = (overrides: Partial<TroopPost> = {}): TroopPost => ({
  id: 'post-1',
  kind: 'reconnaissance',
  stance: 'hold',
  coordinates: { x: 12, y: 40 },
  troops: [ { code: TroopCode.EXPLORER, count: 3 } ],
  cargo: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  resume: null,
  combat_strategy: null,
  intercept: null,
  arrived_at: NOW - 3_600_000,
  expires_at: NOW + 17.5 * 3_600_000,
  site: null,
  vision_radius: 1,
  ...overrides,
})

const halt = (overrides: Partial<TroopPost> = {}): TroopPost => post({
  kind: 'halt',
  troops: [ { code: TroopCode.LEGIONNAIRE, count: 20 } ],
  resume: {
    action: MovementAction.ATTACK,
    destination: { x: 40, y: 12 },
    combat_strategy: CombatStrategy.BALANCED,
    site_id: null,
    site_stance: null,
    origin: { x: 5, y: 5 },
  },
  ...overrides,
})

const handlers = () => ({
  onAdvance: vi.fn(),
  onReturn: vi.fn(),
  onExtend: vi.fn(),
  onResume: vi.fn(),
  onAmbush: vi.fn(),
})

const renderRow = (value: TroopPost, callbacks = handlers()) => {
  render(
    <PostRow
      post={value}
      terrain={{ terrain: Terrain.HILLS, altitude: 140, features: [] }}
      now={NOW}
      pending={false}
      sendLink={{ to: '/city/c1/world/movement/send', search: { x: '12', y: '40', post: value.id } }}
      {...callbacks}
    />
  )
  return callbacks
}

describe('field post helpers (slices 064 / 068)', () => {
  it('counts down to the return', () => {
    expect(timeLeftLabel(NOW + 17.5 * 3_600_000, NOW)).toBe('Rentre seule dans 17 h')
    expect(timeLeftLabel(NOW + 25 * 60_000, NOW)).toBe('Rentre seule dans 25 min')
    expect(timeLeftLabel(NOW + 10_000, NOW)).toBe('Rentre seule d\'un instant à l\'autre')
  })

  it('names the stance', () => {
    expect(postBadge({ kind: 'reconnaissance', stance: 'hold' })).toBe('En reconnaissance')
    expect(postBadge({ kind: 'halt', stance: 'hold' })).toBe('En halte')
    expect(postBadge({ kind: 'halt', stance: 'ambush' })).toBe('En embuscade')
    expect(postBadge({ kind: 'halt', stance: 'intercept' })).toBe('En interception')
  })

  it('names the halted order', () => {
    expect(resumeLabel(halt().resume!)).toBe('Reprendre : Attaque sur (40, 12)')
  })

  it('needs a combat unit to ambush, and keeps an interception waiting', () => {
    expect(ambushBlocker(post())).toBe('Il faut au moins une unité de combat.')
    expect(ambushBlocker(halt())).toBeNull()
    expect(ambushBlocker(halt({ stance: 'intercept' }))).toBe('Ces troupes attendent une interception.')
  })

  it('shows the expected meeting time', () => {
    expect(meetingLabel(new Date(2026, 11, 3, 14, 5).getTime())).toBe('Rencontre prévue à 14:05')
  })
})

describe('field post row (slice 068 §15)', () => {
  it('shows a reconnaissance with its orders, « Rentrer » behind a confirmation', () => {
    const callbacks = renderRow(post())
    expect(screen.getByText(/Collines/)).toHaveTextContent('(12, 40) · Collines')
    expect(screen.getByText('En reconnaissance')).toBeInTheDocument()
    expect(screen.getByText('Rentre seule dans 17 h')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reprendre/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Avancer vers…' }))
    expect(callbacks.onAdvance).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Prolonger' }))
    expect(callbacks.onExtend).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Rentrer' }))
    expect(callbacks.onReturn).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/ }))
    expect(callbacks.onReturn).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Envoyer…' })).toHaveAttribute('href', '/city/c1/world/movement/send')
    // Scouts alone cannot ambush: the button says why.
    expect(screen.getByRole('button', { name: 'Embuscade' })).toBeDisabled()
    expect(screen.getByText('Il faut au moins une unité de combat.')).toBeInTheDocument()
  })

  it('resumes a halted order and sets an ambush with the chosen strategy', () => {
    const callbacks = renderRow(halt({ cargo: { plastic: 120, mushroom: 0, plasma: 0, water: 0 } }))
    expect(screen.getByText('En halte')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Avancer vers…' })).not.toBeInTheDocument()
    expect(screen.getByText(/Cargaison/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre : Attaque sur (40, 12)' }))
    expect(callbacks.onResume).toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Stratégie'), { target: { value: CombatStrategy.OPENING_STRIKE } })
    const ambush = screen.getByRole('button', { name: 'Embuscade' })
    expect(ambush).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(ambush)
    expect(callbacks.onAmbush).toHaveBeenCalledWith(true, CombatStrategy.OPENING_STRIKE)
  })

  it('lifts an ambush and shows an interception meeting', () => {
    const callbacks = renderRow(halt({ stance: 'ambush', combat_strategy: CombatStrategy.OPENING_STRIKE }))
    expect(screen.getByText('En embuscade')).toBeInTheDocument()
    const lift = screen.getByRole('button', { name: 'Lever l\'embuscade' })
    expect(lift).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(lift)
    expect(callbacks.onAmbush).toHaveBeenCalledWith(false, CombatStrategy.OPENING_STRIKE)
    cleanup()
    renderRow(halt({ stance: 'intercept', resume: null, intercept: { meet_at: new Date(2026, 11, 3, 9, 30).getTime() } }))
    expect(screen.getByText('En interception')).toBeInTheDocument()
    expect(screen.getByText('Rencontre prévue à 09:30')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Embuscade' })).toBeDisabled()
  })
})
