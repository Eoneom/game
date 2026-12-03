import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import {
  FactionCode,
  RankingCategory,
  type PlayerProfileBiggestBattle,
  type PlayerProfileDataResponse,
} from '@eoneom/api-client'

let profile: PlayerProfileDataResponse
const blockMutate = vi.fn()
const unblockMutate = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, search, className }: {
    children: React.ReactNode
    to: string
    params?: Record<string, string>
    search?: Record<string, string>
    className?: string
  }) => {
    const path = Object.entries(params ?? {}).reduce((href, [ key, value ]) => href.replace(`$${key}`, value), to)
    const query = search ? `?${new URLSearchParams(search).toString()}` : ''
    return <a href={`${path}${query}`} className={className}>{children}</a>
  },
}))
vi.mock('#player/hooks', () => ({
  usePlayerProfile: () => ({ data: profile, isPending: false, error: null }),
}))
vi.mock('#communication/block/hooks', () => ({
  useBlockPlayer: () => ({ mutate: blockMutate, isPending: false }),
  useUnblockPlayer: () => ({ mutate: unblockMutate, isPending: false }),
}))

import { PlayerProfilePage } from './page'
import { achievementCards, tierDateLabel } from './achievements'

/** French number grouping uses a narrow no-break space. */
const plain = (text: string | null | undefined): string => (text ?? '').replace(/[  ]/g, ' ')

const NOON = (year: number, month: number, day: number) => new Date(year, month, day, 12).getTime()

const ZERO_RECORD = {
  attacks_won: 0,
  attacks_lost: 0,
  attacks_drawn: 0,
  defenses_held: 0,
  defenses_lost: 0,
  units_destroyed: 0,
  units_lost: 0,
  biggest_battle: null,
}

const baseProfile = (overrides: Partial<PlayerProfileDataResponse> = {}): PlayerProfileDataResponse => ({
  id: 'p1',
  name: 'Rivet',
  faction_code: FactionCode.THE_CONFEDERATION,
  system_controlled: false,
  alliance: { id: 'a1', name: 'Les Rouilleurs', tag: 'ABC' },
  joined_at: NOON(2026, 8, 3),
  city_count: 4,
  territory_cells: 37,
  ranks: {
    computed_at: 1,
    positions: [
      { category: RankingCategory.GLOBAL, rank: 12, ranked_count: 340, points: 1284, rank_change_24h: 2, page: 1 },
      { category: RankingCategory.MILITARY, rank: 31, ranked_count: 340, points: 372, rank_change_24h: -5, page: 3 },
    ],
  },
  achievements: [],
  title_code: null,
  battle_record: ZERO_RECORD,
  map_share: 42,
  viewer: { is_self: false, has_blocked: false },
  ...overrides,
})

const battle = (overrides: Partial<PlayerProfileBiggestBattle>): PlayerProfileBiggestBattle => ({
  battle_id: 'b1',
  finished_at: NOON(2026, 9, 14),
  role: 'defender',
  outcome: 'victory',
  target_kind: 'city',
  opponent: { id: 'p9', name: 'Morn', faction_code: FactionCode.THE_ASH_LITURGY, alliance_tag: 'XYZ' },
  units_destroyed: 812,
  points: 2140,
  ...overrides,
})

afterEach(cleanup)

describe('PlayerProfilePage (slice 054)', () => {
  beforeEach(() => {
    profile = baseProfile()
    blockMutate.mockClear()
    unblockMutate.mockClear()
  })

  it('shows the identity line with the alliance link, join date and city count', () => {
    render(<PlayerProfilePage playerId="p1" />)

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('[ABC] Rivet')
    expect(screen.getByText('La confédération')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Les Rouilleurs [ABC]' })).toHaveAttribute('href', '/alliance/a1')
    expect(screen.getByText('Inscrit le 3 sept. 2026')).toBeInTheDocument()
    expect(screen.getByText('4 villes')).toBeInTheDocument()
    expect(screen.getByText('Territoire : 37 cases')).toBeInTheDocument()
    expect(screen.getByText('Carte : 4,2 % du continent')).toBeInTheDocument()
  })

  it('links each ranked category to its rankings page and marks the others « Non classé »', () => {
    render(<PlayerProfilePage playerId="p1" />)
    const ranks = within(screen.getByRole('region', { name: 'Classements' }))

    expect(ranks.getByRole('link', { name: '12ᵉ / 340' })).toHaveAttribute('href', '/ranking?category=global&kind=player&page=1')
    expect(ranks.getByRole('link', { name: '31ᵉ / 340' })).toHaveAttribute('href', '/ranking?category=military&kind=player&page=3')
    expect(ranks.getByText('▲2')).toBeInTheDocument()
    expect(ranks.getByText('▼5')).toBeInTheDocument()
    expect(plain(ranks.getByText(/1.284 pts/).textContent)).toBe('1 284 pts')
    expect(ranks.getByText('Non classé')).toBeInTheDocument()
  })

  it('renders every empty state', () => {
    profile = baseProfile({ alliance: null, ranks: null })
    render(<PlayerProfilePage playerId="p1" />)

    expect(screen.getByText('Sans alliance')).toBeInTheDocument()
    expect(screen.getByText('Classement en cours de calcul')).toBeInTheDocument()
    expect(screen.getByText('Aucun succès pour l\'instant.')).toBeInTheDocument()
    expect(screen.getByText('Aucune bataille')).toBeInTheDocument()
  })

  it('shows « Écrire » and « Bloquer » to other players, « Débloquer » once blocked', () => {
    const { unmount } = render(<PlayerProfilePage playerId="p1" />)

    expect(screen.getByRole('link', { name: 'Écrire' })).toHaveAttribute('href', '/inbox/mail?view=compose&to=Rivet')
    fireEvent.click(screen.getByRole('button', { name: 'Bloquer' }))
    expect(blockMutate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer ?' }))
    expect(blockMutate).toHaveBeenCalledWith('Rivet')
    unmount()

    profile = baseProfile({ viewer: { is_self: false, has_blocked: true } })
    render(<PlayerProfilePage playerId="p1" />)
    expect(screen.getByRole('link', { name: 'Écrire' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Débloquer' }))
    expect(unblockMutate).toHaveBeenCalledWith('p1')
  })

  it('hides the actions on the own profile and shows what others see', () => {
    profile = baseProfile({ viewer: { is_self: true, has_blocked: false } })
    render(<PlayerProfilePage playerId="p1" />)

    expect(screen.queryByRole('link', { name: 'Écrire' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bloquer' })).not.toBeInTheDocument()
    expect(screen.getByText('Voici ce que les autres joueurs voient.')).toBeInTheDocument()
  })

  it('reduces a system player\'s profile to identity and battle record', () => {
    profile = baseProfile({
      system_controlled: true,
      alliance: null,
      joined_at: null,
      ranks: null,
      battle_record: { ...ZERO_RECORD, defenses_lost: 3 },
    })
    render(<PlayerProfilePage playerId="p1" />)

    expect(screen.getByText('Contrôlé par le système')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Écrire' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bloquer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Classements' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Succès/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Inscrit le/)).not.toBeInTheDocument()
    expect(screen.getByText('0 tenue · 3 perdues')).toBeInTheDocument()
  })

  it('shows the counters, zeros included, and the biggest battle without a report link', () => {
    profile = baseProfile({
      battle_record: {
        attacks_won: 18,
        attacks_lost: 4,
        attacks_drawn: 1,
        defenses_held: 11,
        defenses_lost: 0,
        units_destroyed: 4812,
        units_lost: 2095,
        biggest_battle: battle({}),
      },
    })
    render(<PlayerProfilePage playerId="p1" />)
    const record = within(screen.getByRole('region', { name: 'Palmarès' }))

    expect(record.getByText('18 gagnées · 4 perdues · 1 nul')).toBeInTheDocument()
    expect(record.getByText('11 tenues · 0 perdue')).toBeInTheDocument()
    expect(plain(record.getByText(/4.812/).textContent)).toBe('4 812')
    expect(plain(record.getByText(/^14 oct\. 2026/).textContent)).toBe('14 oct. 2026 · Défense contre [XYZ] Morn')
    expect(record.getByRole('link', { name: '[XYZ] Morn' })).toHaveAttribute('href', '/player/p9')
    expect(record.getByText('Ville')).toBeInTheDocument()
    expect(record.getByText('Victoire · 812 unités détruites')).toBeInTheDocument()
    expect(plain(record.getByText(/pts de pertes/).textContent)).toBe('≈ 2 140 pts de pertes')
    expect(record.getAllByRole('link')).toHaveLength(1)
  })

  it.each([
    [ 'attacker', 'defeat', 'outpost', 'Attaque contre', 'Défaite', 'Avant-poste' ],
    [ 'reinforcement', 'draw', 'field', 'Renfort contre', 'Nul', 'Troupes en campagne' ],
  ] as const)('writes the biggest battle card for a %s %s', (role, outcome, target_kind, roleText, outcomeText, targetText) => {
    profile = baseProfile({
      battle_record: { ...ZERO_RECORD, attacks_won: 1, biggest_battle: battle({ role, outcome, target_kind, units_destroyed: 1 }) },
    })
    render(<PlayerProfilePage playerId="p1" />)

    expect(screen.getByText(new RegExp(roleText))).toBeInTheDocument()
    expect(screen.getByText(`${outcomeText} · 1 unité détruite`)).toBeInTheDocument()
    expect(screen.getByText(targetText)).toBeInTheDocument()
  })

  it('shows one achievement card per code at its highest tier with the tier history and the title', () => {
    profile = baseProfile({
      title_code: 'builder',
      achievements: [
        { code: 'builder', tier: 'silver', earned_at: NOON(2026, 9, 14), backfilled: false },
        { code: 'conqueror', tier: 'bronze', earned_at: NOON(2026, 10, 1), backfilled: false },
        { code: 'builder', tier: 'bronze', earned_at: NOON(2026, 8, 2), backfilled: true },
      ],
    })
    render(<PlayerProfilePage playerId="p1" />)
    const block = within(screen.getByRole('region', { name: 'Succès (2)' }))

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('« Bâtisseur »')
    const cards = block.getAllByRole('button')
    expect(cards.map(card => card.textContent)).toEqual([
      'ConquérantBronzeBronze · 1 nov. 2026',
      'BâtisseurArgentArgent · 14 oct. 2026',
    ])
    fireEvent.click(cards[1])
    expect(within(block.getByRole('dialog', { name: 'Bâtisseur' })).getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'Bronze · avant le 2 sept. 2026',
      'Argent · 14 oct.',
    ])
  })

  it('groups tiers and labels backfilled ones', () => {
    const cards = achievementCards([
      { code: 'builder', tier: 'gold', earned_at: 30, backfilled: false },
      { code: 'builder', tier: 'bronze', earned_at: 10, backfilled: false },
    ])
    expect(cards[0].top.tier).toBe('gold')
    expect(cards[0].history.map(view => view.tier)).toEqual([ 'bronze', 'gold' ])
    expect(tierDateLabel({ code: 'builder', tier: 'silver', earned_at: NOON(2026, 11, 1), backfilled: true })).toBe('Argent · avant le 1 déc. 2026')
  })
})
