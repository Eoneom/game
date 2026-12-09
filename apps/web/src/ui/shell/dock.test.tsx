import React from 'react'
import { act, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DockEntryCode, OnboardingDataResponse } from '@eoneom/api-client'

const ALL: DockEntryCode[] = [
  'city', 'buildings', 'technologies', 'troops', 'defense', 'movements',
  'objectives', 'events', 'reports', 'journal', 'alliance', 'guilds', 'ranking', 'exchange',
]

const state = vi.hoisted(() => ({
  location: { cityId: 'c1' as string | null, outpostId: null as string | null },
  incoming: [] as unknown[],
  events: [] as unknown[],
  journal: { visible: true, unread_count: 0 } as { visible: boolean, unread_count: number } | undefined,
  onboarding: { data: undefined as OnboardingDataResponse | undefined, isError: false },
  unreadReports: 3,
  unreadMail: 1,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className, ...rest }: { children: React.ReactNode, to: string, className?: string, [key: string]: unknown }) => (
    <a href={to} className={className} aria-current={rest['aria-current'] as 'page' | undefined} aria-label={rest['aria-label'] as string} data-dock-entry={rest['data-dock-entry'] as string}>{children}</a>
  ),
}))
vi.mock('#location/context', () => ({ useLocation: () => state.location }))
vi.mock('#location/activity-hooks', () => ({ useLocationActivity: () => ({ data: { movements: { count: 2, next_arrive_at: null } } }) }))
vi.mock('#communication/report/hooks', () => ({ useCountUnreadReports: () => ({ data: state.unreadReports }) }))
vi.mock('#communication/mail/hooks', () => ({ useCountUnreadMail: () => ({ data: state.unreadMail }) }))
vi.mock('#troop/hooks', () => ({ useListIncomingMovements: () => ({ data: state.incoming }) }))
vi.mock('#objective/hooks', () => ({ useObjectiveOverview: () => ({ data: { claimable_count: 2 } }) }))
vi.mock('#expedition/hooks', () => ({ useJournal: () => ({ data: state.journal }) }))
vi.mock('#journal/appearance', () => ({ useJournalAppearance: vi.fn() }))
vi.mock('#world-event/hooks', () => ({
  useWorldEvents: () => ({ data: { current: state.events } }),
  activeEvents: (events: { status: string }[] = []) => events.filter(event => event.status === 'active'),
}))
vi.mock('#guild/hooks', () => ({ useGuildOverview: () => ({ data: { taken_jobs: 1 } }) }))
vi.mock('#onboarding/hooks', () => ({
  useOnboarding: () => state.onboarding,
  useMarkDockSeen: () => ({ mutate: vi.fn() }),
}))

import { Dock } from '#ui/shell/dock'
import { notifyCompletion, resetUnseen } from '#ui/shell/completion'
import { resetDockAppearance } from '#onboarding/dock-reveal'

const answer = (entries: DockEntryCode[], unseen: DockEntryCode[] = []): OnboardingDataResponse => ({
  player: { id: 'me', name: 'Rivet' },
  tutorial: { state: 'completed', closed_at: 1, closed_step: 6 },
  dock: entries.map(entry => ({ entry, revealed_at: 1, seen: !unseen.includes(entry) })),
})

const labels = () => screen.getAllByRole('tooltip').map(tooltip => tooltip.textContent)

describe('dock (slices 057, 066)', () => {
  beforeEach(() => {
    state.location = { cityId: 'c1', outpostId: null }
    state.incoming = []
    state.events = []
    state.journal = { visible: true, unread_count: 0 }
    state.onboarding = { data: answer(ALL), isError: false }
    state.unreadReports = 3
    state.unreadMail = 1
    resetUnseen()
    resetDockAppearance()
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
  })

  it('groups a full dock in « Ville », « Suivi » and « Monde », in a fixed order, with labels for hover and focus', () => {
    render(<Dock active="buildings" />)
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(nav).toHaveAttribute('data-tutorial', 'dock')
    expect(within(nav).getAllByRole('list').map(list => list.getAttribute('aria-label'))).toEqual([ 'Ville', 'Suivi', 'Monde' ])
    expect(within(screen.getByRole('list', { name: 'Suivi' })).getAllByRole('link').map(link => link.getAttribute('data-dock-entry')))
      .toEqual([ 'objectives', 'events', 'reports', 'journal' ])
    expect(labels()).toEqual([
      'Ville', 'Bâtiments', 'Technologies', 'Troupes', 'Défense', 'Déplacements',
      'Objectifs', 'Événements', 'Rapports et courrier', 'Journal',
      'Alliance', 'Guildes', 'Classements', 'Bourse',
    ])
    expect(screen.getByRole('link', { name: 'Bâtiments' })).toHaveAttribute('href', '/city/c1/base/building')
    expect(screen.getByRole('link', { name: 'Bâtiments' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Ville' })).not.toHaveAttribute('aria-current')
  })

  it('has no Profil, Console opérateur or logout button: they live in the player menu', () => {
    render(<Dock active={null} />)
    expect(screen.queryByRole('link', { name: /Profil/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Console opérateur/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Se déconnecter/ })).not.toBeInTheDocument()
  })

  it('shows only the revealed entries; an empty « Monde » is not drawn, nor its separator', () => {
    state.onboarding = { data: answer([ 'city', 'buildings', 'objectives' ]), isError: false }
    const { container } = render(<Dock active={null} />)
    expect(labels()).toEqual([ 'Ville', 'Bâtiments', 'Objectifs' ])
    expect(screen.getAllByRole('list').map(list => list.getAttribute('aria-label'))).toEqual([ 'Ville', 'Suivi' ])
    expect(container.querySelectorAll('nav > div[aria-hidden]')).toHaveLength(1)
    expect(screen.queryByRole('link', { name: /Technologies/ })).not.toBeInTheDocument()
  })

  it('puts a newly revealed entry at its place in its group, with « Nouveau » in the plate, tooltip and name', () => {
    state.onboarding = { data: answer([ 'city', 'buildings', 'technologies', 'objectives' ], [ 'technologies' ]), isError: false }
    render(<Dock active={null} />)
    expect(labels()).toEqual([ 'Ville', 'Bâtiments', 'Technologies · Nouveau', 'Objectifs' ])
    const link = screen.getByRole('link', { name: 'Technologies, nouveau' })
    expect(link.querySelector('[data-new-tag]')).toHaveTextContent('Nouveau')
    expect(screen.getByRole('link', { name: 'Bâtiments' }).querySelector('[data-new-tag]')).toBeNull()

    act(() => {
      notifyCompletion('technologies')
    })
    expect(screen.getByRole('link', { name: 'Technologies, nouveau, 1 terminés non vus' })).toBeInTheDocument()
  })

  it('shows the always-entries only, without tag, while loading; every entry without tag on an error', () => {
    state.onboarding = { data: undefined, isError: false }
    const { unmount } = render(<Dock active={null} />)
    expect(labels()).toEqual([ 'Ville', 'Bâtiments', 'Objectifs' ])
    unmount()
    state.onboarding = { data: undefined, isError: true }
    render(<Dock active={null} />)
    expect(labels()).toHaveLength(14)
    expect(document.querySelector('[data-new-tag]')).toBeNull()
  })

  it('shows Avant-poste, Troupes and Déplacements for an outpost, sharing the player\'s tags', () => {
    state.location = { cityId: null, outpostId: 'o1' }
    state.onboarding = { data: answer([ 'city', 'buildings', 'troops', 'objectives' ], [ 'troops' ]), isError: false }
    render(<Dock active={null} />)
    expect(labels().slice(0, 3)).toEqual([ 'Avant-poste', 'Troupes · Nouveau', 'Déplacements' ])
    expect(screen.queryByRole('link', { name: /Bâtiments/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Troupes, nouveau' })).toHaveAttribute('href', '/outpost/o1/troop')
    expect(screen.getByRole('link', { name: 'Avant-poste' })).toHaveAttribute('href', '/outpost/o1')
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
  })

  it.each([
    [ 3, 1, '/inbox/report' ],
    [ 0, 2, '/inbox/mail' ],
    [ 0, 0, '/inbox/report' ],
    [ 2, 0, '/inbox/report' ],
  ])('opens the inbox on its letters only when they alone are unread: %i reports, %i letters → %s (slice 075)', (reports, mail, path) => {
    state.unreadReports = reports
    state.unreadMail = mail
    const { container } = render(<Dock active={null} />)
    expect(container.querySelector('[data-dock-entry="reports"]')).toHaveAttribute('href', path)
  })

  it('shows the Journal entry once revealed, with its unread badge (slices 059, 066)', () => {
    state.onboarding = { data: answer(ALL.filter(entry => entry !== 'journal')), isError: false }
    const { unmount } = render(<Dock active={null} />)
    expect(labels()).not.toContain('Journal')
    unmount()
    state.journal = { visible: true, unread_count: 2 }
    state.onboarding = { data: answer(ALL), isError: false }
    render(<Dock active={null} />)
    expect(screen.getByRole('link', { name: 'Journal, 2 fragments non lus' })).toHaveAttribute('href', '/journal')
  })
})
