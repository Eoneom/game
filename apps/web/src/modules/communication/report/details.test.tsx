import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  CombatStrategy,
  DefenseCode,
  ExchangeResource,
  ExchangeSide,
  FactionCode,
  ReportType,
  Terrain,
  TroopCode,
  type ReportBattleMetadata,
} from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
  useRouterState: () => '/',
}))

import { ReportDetails } from './details'
import type { Report } from '#types'

const NONE = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const report = (type: ReportType, overrides: Partial<Report> = {}): Report => ({
  id: 'r1',
  type,
  recorded_at: Date.now(),
  origin: { x: 1, y: 2 },
  destination: { x: 3, y: 4 },
  was_read: true,
  troops: [ { code: TroopCode.EXPLORER, count: 5 } ],
  resources: NONE,
  remaining_resources: NONE,
  ...overrides,
} as unknown as Report)

const round = (index: number, extra: Partial<ReportBattleMetadata['round_summaries'][number]> = {}) => ({
  round: index,
  attacker_attack_pool: 100 * index,
  defender_attack_pool: 50 * index,
  attacker_life_pool: 400,
  defender_life_pool: 300,
  attacker_losses: [],
  defender_losses: [],
  ...extra,
})

const battle = (overrides: Partial<ReportBattleMetadata> = {}, outcome: Partial<ReportBattleMetadata['outcome']> = {}): ReportBattleMetadata => ({
  battle_id: 'b1',
  movement_id: 'm1',
  perspective: 'attacker',
  attacker_player_id: 'pa',
  defender_player_id: 'pd',
  attacker_faction_code: FactionCode.THE_CONFEDERATION,
  defender_faction_code: FactionCode.THE_SYMBIOSIS,
  target_kind: 'city',
  winner: 'attacker',
  attacker_strategy: CombatStrategy.OPENING_STRIKE,
  defender_strategy: CombatStrategy.HOLD_THE_LINE,
  rounds_played: 2,
  outcome: { occupied: false, destroyed_temp_outpost: false, loot_applied: false, attacker_retreated: false, ...outcome },
  casualties_attacker: [],
  casualties_defender: [],
  round_summaries: [ round(1), round(2) ],
  sheltered: NONE,
  ...overrides,
})

const renderBattle = (metadata: ReportBattleMetadata, overrides: Partial<Report> = {}) =>
  render(<ReportDetails report={report(ReportType.BATTLE, { battle: metadata, ...overrides } as Partial<Report>)} />)

const outcomeLines = () => {
  const lists = screen.getAllByRole('list')
  return within(lists[lists.length - 1]).queryAllByRole('listitem').map(item => item.textContent)
}

describe('report details', () => {
  it('renders nothing without a report', () => {
    const { container } = render(<ReportDetails />)

    expect(container).toBeEmptyDOMElement()
  })

  describe('battle', () => {
    it('shows the sides, result, strategies, rounds and the attacker losses', () => {
      renderBattle(battle(), { battle_players: { attacker_name: '[RUST] Assaillante', defender_name: 'Défenseur' }, troops: [ { code: TroopCode.EXPLORER, count: 3 } ] } as Partial<Report>)

      expect(screen.getByRole('heading', { level: 1, name: 'Bataille' })).toBeInTheDocument()
      expect(screen.getByText(/contre/)).toHaveTextContent('[RUST] Assaillante contre Défenseur')
      expect(screen.getByText('Résultat : Attaquant')).toBeInTheDocument()
      expect(screen.getByText(/^Stratégies/)).toHaveTextContent(/attaquant : .+ ;\s*défenseur : .+/)
      expect(screen.getByRole('heading', { name: 'Tours (2)' })).toBeInTheDocument()
      const rows = screen.getAllByRole('row')
      expect(rows).toHaveLength(3)
      expect(rows[2]).toHaveTextContent('2200 / 400100 / 300')
      expect(screen.getByRole('columnheader', { name: 'Tour' })).toBeInTheDocument()
      expect(screen.queryByRole('columnheader', { name: 'Bouclier' })).toBeNull()
      expect(screen.getByRole('heading', { name: 'Pertes (votre camp)' }).nextElementSibling).toHaveTextContent('× 3')
      expect(screen.queryByText(/^Butin/)).toBeNull()
      expect(outcomeLines()).toEqual([])
    })

    it('labels a defender win and a draw', () => {
      const { unmount } = renderBattle(battle({ winner: 'defender' }))
      expect(screen.getByText('Résultat : Défenseur')).toBeInTheDocument()
      unmount()

      renderBattle(battle({ winner: 'draw' }))
      expect(screen.getByText('Résultat : Match nul')).toBeInTheDocument()
    })

    it('adds the defense columns only when a defense acted', () => {
      renderBattle(battle({
        round_summaries: [
          round(1, { defender_plasma_spent: 12, shield_reduction: 0.12, spore_reduction: 0.05, barbed_wire_reduction: 0.1 }),
          round(2),
        ],
      }))

      expect(screen.getByRole('columnheader', { name: 'Bouclier' })).toBeInTheDocument()
      expect(screen.getByRole('columnheader', { name: 'Spores' })).toBeInTheDocument()
      expect(screen.getByRole('columnheader', { name: 'Barbelés' })).toBeInTheDocument()
      const [ , first, second ] = screen.getAllByRole('row')
      expect(within(first).getAllByRole('cell').map(cell => cell.textContent).slice(3)).toEqual([ '12', '-12 %', '-5 %', '-10 %' ])
      expect(within(second).getAllByRole('cell').map(cell => cell.textContent).slice(3)).toEqual([ '0', '—', '—', '—' ])
    })

    it('shows the terrain, the modifiers, the loot and the destroyed enemy defenses for the attacker', () => {
      renderBattle(battle({
        terrain: { id: Terrain.HILLS, defense_multiplier: 1.15 },
        attacker_modifiers: { attack: 1.09, life: 1 },
        casualties_defender: [ { kind: 'defense', code: DefenseCode.TURRET, count: 2 }, { kind: 'militia', count: 3 } ],
      }, { loot_applied: true, attacker_retreated: true, destroyed_temp_outpost: true }), { resources: { plastic: 120, mushroom: 0, plasma: 0, water: 0 } } as Partial<Report>)

      expect(screen.getByText(/^Terrain :/)).toHaveTextContent('défense ×1,15')
      expect(screen.getByText(/^Modificateurs/)).toHaveTextContent(/attaquant : \+9 % attaque ;\s*défenseur : aucun/)
      expect(screen.getByText(/^Butin :/)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Défenses ennemies détruites' }).nextElementSibling).toHaveTextContent('× 2')
      expect(outcomeLines()).toEqual([
        'Milice : 3 défenseurs civils tombés',
        'Butin prélevé',
        'Avant-poste temporaire détruit',
        'Retraite de l\'attaquant',
      ])
    })

    it('shows the defender side: shelter, regrown and destroyed defenses, Confederation lines and the occupation', () => {
      renderBattle(battle({
        perspective: 'defender',
        winner: 'defender',
        defender_modifiers: { attack: 1, life: 1, fortification: 1.2 },
        casualties_defender: [ { kind: 'defense', code: DefenseCode.MYCELIUM_WALL, count: 4 } ],
        sheltered: { plastic: 0, mushroom: 30, plasma: 0, water: 0 },
        round_summaries: [ round(1, { decoy_absorbed: 2, railgun_doubled: true }) ],
      }, {
        occupied: true,
        regrown_defenses: [ { code: DefenseCode.MYCELIUM_WALL, count: 3 } ],
        occupation: { mode: 'occupy', started: true },
      }))

      expect(screen.getByText(/^Modificateurs/)).toHaveTextContent(/attaquant : aucun ;\s*défenseur : \+20 % fortification/)
      expect(screen.getByText(/^Protégé par l'abri :/)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Défenses détruites' })).toBeInTheDocument()
      const lines = outcomeLines()
      expect(lines[0]).toBe('Occupation réussie')
      expect(lines).toContain('Occupation commencée : la garnison tient le lieu.')
      expect(lines.some(line => line?.endsWith(': +3 repoussés'))).toBe(true)
      expect(lines).toContain('Leurres : 2 pertes absorbées')
      expect(lines.some(line => line?.endsWith(': tir doublé (siège)'))).toBe(true)
    })

    it('tells a reinforcement it defended an ally, with allied defenses lost', () => {
      renderBattle(battle({
        perspective: 'reinforcement',
        defender_modifiers: { attack: 1.1, life: 1 },
        casualties_defender: [ { kind: 'defense', code: DefenseCode.TURRET, count: 1 } ],
      }))

      expect(screen.getByText('Vos renforts défendaient une ville alliée.')).toBeInTheDocument()
      expect(screen.getByText(/^Modificateurs/)).toHaveTextContent('vos renforts : +10 % attaque')
      expect(screen.getByRole('heading', { name: 'Défenses alliées détruites' })).toBeInTheDocument()
    })

    it('titles a field encounter and a horde wave, with the horde carrying the loot away', () => {
      renderBattle(battle({
        perspective: 'defender',
        context: 'ambush',
        encounter: { movement_action: 'transport', movement_continued: true, delay_ms: 180_000, cargo_looted: NONE, cargo_wrecked: NONE },
      }, {
        loot_applied: true,
        world_event: { id: 'w1', wave: 2, wave_count: 3, label: 'Nuit des cendres — vague 2/3' },
      }))

      expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe('Bataille')
      expect(screen.getByText('Elles poursuivent leur route (retard 3 min)')).toBeInTheDocument()
      expect(screen.getByText('Nuit des cendres — vague 2/3')).toBeInTheDocument()
      expect(outcomeLines()).toContain('Butin emporté par la horde')
    })
  })

  it('shows an exchange sale: lots sent, water received, refund line and carriers', () => {
    render(<ReportDetails report={report(ReportType.TRADE, {
      resources: { plastic: 0, mushroom: 0, plasma: 0, water: 600 },
      trade: {
        order_id: 'o1',
        side: ExchangeSide.SELL,
        resource: ExchangeResource.PLASTIC,
        lots: 3,
        price: 200,
        refunded_water: 0,
        city: { id: 'c1', name: 'Aube', coordinates: { x: 1, y: 1 } },
        counterparty_city: { id: 'c2', name: 'Delta', coordinates: { x: 9, y: 9 } },
        counterparty_player_id: 'p2',
        counterparty_name: '[DLT] Acheteuse',
        outgoing_arrive_at: Date.now() + 60_000,
        incoming_arrive_at: Date.now() + 120_000,
      },
    } as Partial<Report>)} />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Bourse : vente de /)
    expect(screen.getByText(/avec \[DLT\] Acheteuse/)).toBeInTheDocument()
    expect(screen.getByText(/^Votre ville : Aube/)).toHaveTextContent('ville partenaire : Delta')
    expect(screen.getByText(/^Vous envoyez/)).toHaveTextContent('300')
    expect(screen.getByText(/^Vous recevez/)).toHaveTextContent('600')
    expect(screen.queryByText(/Différence avec votre prix limite/)).toBeNull()
    expect(screen.getByText('Les convois de la bourse ne peuvent pas être interceptés.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Transporteurs envoyés' }).nextElementSibling).toHaveTextContent('× 5')
  })

  it('shows an exchange purchase paying water and refunding the difference', () => {
    render(<ReportDetails report={report(ReportType.TRADE, {
      trade: {
        order_id: 'o1',
        side: ExchangeSide.BUY,
        resource: ExchangeResource.PLASMA,
        lots: 4,
        price: 50,
        refunded_water: 40,
        city: { id: 'c1', name: 'Aube', coordinates: { x: 1, y: 1 } },
        counterparty_city: { id: 'c2', name: 'Delta', coordinates: { x: 9, y: 9 } },
        counterparty_player_id: 'p2',
        counterparty_name: 'Vendeuse',
        outgoing_arrive_at: Date.now(),
        incoming_arrive_at: Date.now(),
      },
    } as Partial<Report>)} />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Bourse : achat de /)
    expect(screen.getByText(/^Vous envoyez/)).toHaveTextContent('200')
    expect(screen.getByText(/^Différence avec votre prix limite rendue à votre stock :/)).toHaveTextContent('40')
  })

  it('names the ally and the route of a delivery, or an unknown ally', () => {
    const { unmount } = render(<ReportDetails report={report(ReportType.DELIVERY, {
      resources: { plastic: 80, mushroom: 0, plasma: 0, water: 0 },
      delivery: { sender_player_id: 'p2', sender_name: '[RUST] Alliée', route_name: 'Plastique du nord' },
    } as Partial<Report>)} />)
    expect(screen.getByText(/^Livraison de/)).toHaveTextContent('[RUST] Alliée')
    expect(screen.getByText('Route « Plastique du nord ». Le surplus repart avec les transporteurs.')).toBeInTheDocument()
    unmount()

    render(<ReportDetails report={report(ReportType.DELIVERY)} />)
    expect(screen.getByText(/^Livraison de/)).toHaveTextContent('Livraison de un allié : rien')
  })

  it('tells the host who stationed reinforcements', () => {
    render(<ReportDetails report={report(ReportType.REINFORCEMENT, {
      reinforcement: { owner_player_id: 'p2', owner_name: 'Alliée' },
    } as Partial<Report>)} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Renforts alliés' })).toBeInTheDocument()
    expect(screen.getByText(/a stationné des troupes dans votre ville/)).toHaveTextContent('Alliée a stationné')
    expect(screen.getByRole('heading', { name: 'Troupes stationnées' }).nextElementSibling).toHaveTextContent('× 5')
  })

  it('shows an exploration with the wreckage seen', () => {
    render(<ReportDetails report={report(ReportType.EXPLORATION, { resources: { plastic: 10, mushroom: 0, plasma: 0, water: 0 } } as Partial<Report>)} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Exploration' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Source :/ })).toHaveTextContent('(1, 2)')
    expect(screen.getByRole('heading', { name: 'Troupes' }).nextElementSibling).toHaveTextContent('5')
  })

  it('shows a transport with the resources carried and sent back', () => {
    render(<ReportDetails report={report(ReportType.TRANSPORT, {
      resources: { plastic: 100, mushroom: 0, plasma: 0 },
      remaining_resources: { plastic: 0, mushroom: 0, plasma: 0, water: 20 },
    } as Partial<Report>)} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Transport' })).toBeInTheDocument()
    expect(screen.getByText(/^Ressources transportées :/)).toBeInTheDocument()
    expect(screen.getByText(/^Ressources restantes renvoyées à l'origine :/)).toBeInTheDocument()
  })

  it('explains why a base order came back', () => {
    render(<ReportDetails report={report(ReportType.REBASE, { rebase: { reason: 'territory_claimed', claimant: null } } as Partial<Report>)} />)

    expect(screen.getByText('Vos troupes n\'ont pas pu s\'établir : la case appartient désormais au territoire d\'un autre joueur.')).toBeInTheDocument()
    expect(screen.queryByText(/^Ressources transportées/)).toBeNull()
  })
})
