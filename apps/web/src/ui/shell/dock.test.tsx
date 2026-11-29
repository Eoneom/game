import React from 'react'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  location: { cityId: 'c1' as string | null, outpostId: null as string | null },
  admin: false,
  incoming: [] as unknown[],
  events: [] as unknown[],
  journal: { visible: true, unread_count: 0 } as { visible: boolean, unread_count: number } | undefined,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className, ...rest }: { children: React.ReactNode, to: string, className?: string, [key: string]: unknown }) => (
    <a href={to} className={className} aria-current={rest['aria-current'] as 'page' | undefined} aria-label={rest['aria-label'] as string} data-dock-entry={rest['data-dock-entry'] as string}>{children}</a>
  ),
}))
vi.mock('#location/context', () => ({ useLocation: () => state.location }))
vi.mock('#location/activity-hooks', () => ({ useLocationActivity: () => ({ data: { movements: { count: 2, next_arrive_at: null } } }) }))
vi.mock('#auth/hooks', () => ({ useLogout: () => ({ mutate: vi.fn() }) }))
vi.mock('#communication/report/hooks', () => ({ useCountUnreadReports: () => ({ data: 3 }) }))
vi.mock('#communication/mail/hooks', () => ({ useCountUnreadMail: () => ({ data: 1 }) }))
vi.mock('#admin/system-player-observability/hooks', () => ({ useObservabilitySession: () => ({ data: { is_admin: state.admin } }) }))
vi.mock('#troop/hooks', () => ({ useListIncomingMovements: () => ({ data: state.incoming }) }))
vi.mock('#alliance/hooks', () => ({ useMyAlliance: () => ({ data: { viewer_player_id: 'me' } }) }))
vi.mock('#objective/hooks', () => ({ useObjectiveOverview: () => ({ data: { claimable_count: 2 } }) }))
vi.mock('#expedition/hooks', () => ({ useJournal: () => ({ data: state.journal }) }))
vi.mock('#journal/appearance', () => ({ useJournalAppearance: vi.fn() }))
vi.mock('#world-event/hooks', () => ({
  useWorldEvents: () => ({ data: { current: state.events } }),
  activeEvents: (events: { status: string }[] = []) => events.filter(event => event.status === 'active'),
}))
vi.mock('#guild/hooks', () => ({ useGuildOverview: () => ({ data: { taken_jobs: 1 } }) }))

import { Dock } from '#ui/shell/dock'
import { notifyCompletion, resetUnseen } from '#ui/shell/completion'

const labels = () => screen.getAllByRole('tooltip').map(tooltip => tooltip.textContent)

describe('dock (slice 057)', () => {
  beforeEach(() => {
    state.location = { cityId: 'c1', outpostId: null }
    state.admin = false
    state.incoming = []
    state.events = []
    state.journal = { visible: true, unread_count: 0 }
    resetUnseen()
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
  })

  it('lists the colony, empire and logout entries of a city, with labels for hover and focus', () => {
    render(<Dock active="buildings" />)
    expect(labels()).toEqual([
      'Ville', 'Bâtiments', 'Technologies', 'Troupes', 'Défense', 'Déplacements',
      'Objectifs', 'Événements', 'Rapports et courrier', 'Journal', 'Alliance', 'Guildes', 'Classements', 'Profil', 'Bourse',
      'Se déconnecter',
    ])
    expect(screen.getByRole('link', { name: 'Bâtiments' })).toHaveAttribute('href', '/city/c1/base/building')
    expect(screen.getByRole('link', { name: 'Bâtiments' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Ville' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Profil' })).toHaveAttribute('href', '/player/me')
  })

  it('shows only Ville, Troupes and Déplacements for an outpost', () => {
    state.location = { cityId: null, outpostId: 'o1' }
    render(<Dock active={null} />)
    expect(labels().slice(0, 3)).toEqual([ 'Avant-poste', 'Troupes', 'Déplacements' ])
    expect(screen.queryByRole('link', { name: /Bâtiments/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Troupes' })).toHaveAttribute('href', '/outpost/o1/troop')
  })

  it('shows the admin icon to admins only', () => {
    const { unmount } = render(<Dock active={null} />)
    expect(screen.queryByRole('link', { name: 'Console opérateur' })).not.toBeInTheDocument()
    unmount()
    state.admin = true
    render(<Dock active={null} />)
    expect(screen.getByRole('link', { name: 'Console opérateur' })).toHaveAttribute('href', '/admin')
  })

  it('feeds the badges from their sources', () => {
    state.incoming = [ { id: 'i1' } ]
    state.events = [ { status: 'active' } ]
    render(<Dock active={null} />)
    expect(screen.getByRole('link', { name: 'Rapports et courrier, 4 non lus' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Objectifs, 2 à récupérer' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Guildes, 1 commandes à livrer' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Événements, événement en cours' })).toBeInTheDocument()
    const movements = screen.getByRole('link', { name: 'Déplacements, 2 en cours, attaque entrante' })
    expect(movements.querySelector('.bg-danger-deep')).not.toBeNull()

    act(() => {
      notifyCompletion('technologies')
    })
    expect(screen.getByRole('link', { name: 'Technologies, 1 terminés non vus' })).toBeInTheDocument()
  })

  it('hides the Journal entry until the Journal is visible (slice 059)', () => {
    state.journal = { visible: false, unread_count: 0 }
    const { unmount } = render(<Dock active={null} />)
    expect(labels()).not.toContain('Journal')
    expect(screen.queryByRole('link', { name: /Journal/ })).not.toBeInTheDocument()
    unmount()
    state.journal = { visible: true, unread_count: 2 }
    render(<Dock active={null} />)
    expect(screen.getByRole('link', { name: 'Journal, 2 fragments non lus' })).toHaveAttribute('href', '/journal')
  })
})
