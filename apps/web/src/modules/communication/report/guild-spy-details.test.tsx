import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  BuildingCode,
  CombatStrategy,
  DefenseCode,
  FactionCode,
  GuildCode,
  OutpostType,
  ReportType,
  TechnologyCode,
  TroopCode,
  type ReportGuildMetadata,
  type ReportSpyMetadata,
} from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
  useRouterState: () => '/',
}))

import { GuildReportDetails } from './guild-details'
import { SpyDetectedReportDetails, SpyReportDetails } from './spy-details'
import type { Report } from '#types'

const report = (type: ReportType): Report => ({
  id: 'r1',
  type,
  recorded_at: Date.now(),
  origin: { x: 1, y: 2 },
  destination: { x: 3, y: 4 },
  was_read: true,
  troops: [],
  resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  remaining_resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
} as unknown as Report)

const guild = (overrides: Partial<ReportGuildMetadata>): ReportGuildMetadata => ({
  job_id: 'j1',
  event: 'taken',
  role: 'requester',
  guild_code: GuildCode.MERCHANTS,
  guild_name: 'Les Marchands',
  service_name: 'Commande de plastique',
  other_player: { id: 'p2', name: 'Livreuse' },
  ...overrides,
})

const lines = () => screen.getAllByText((_, element) => element?.tagName === 'P').map(node => node.textContent)

const renderGuild = (overrides: Partial<ReportGuildMetadata>) =>
  render(<GuildReportDetails report={report(ReportType.GUILD)} guild={guild(overrides)} />)

describe('guild report details', () => {
  it('titles the report with the guild and links to the guilds', () => {
    renderGuild({})

    expect(screen.getByRole('heading', { name: 'Guilde — Les Marchands' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir les guildes' })).toBeInTheDocument()
  })

  it.each([
    [ { event: 'taken' }, 'Livreuse a pris votre commande « Commande de plastique ». L\'échéance court.' ],
    [ { event: 'taken', other_player: null, service_name: undefined }, 'Un membre a pris votre commande la commande. L\'échéance court.' ],
    [ { event: 'delivered', role: 'taker' }, 'Vous avez livré « Commande de plastique » pour Livreuse.' ],
    [ { event: 'delivered', role: 'taker', other_player: null }, 'Vous avez livré « Commande de plastique » pour le demandeur.' ],
    [ { event: 'delivered', role: 'requester', other_player: null }, 'Le membre a livré votre commande « Commande de plastique ».' ],
    [ { event: 'reopened', role: 'taker' }, 'L\'échéance de « Commande de plastique » est passée : la commande retourne au tableau.' ],
    [ { event: 'reopened', role: 'requester' }, 'Livreuse n\'a pas livré « Commande de plastique » à temps : la commande est de nouveau ouverte.' ],
    [ { event: 'abandoned', role: 'taker' }, 'Vous avez rendu « Commande de plastique ».' ],
    [ { event: 'abandoned', role: 'requester', other_player: null }, 'Le membre a rendu votre commande « Commande de plastique » : elle est de nouveau ouverte.' ],
    [ { event: 'cancelled' }, 'Votre commande « Commande de plastique » est annulée.' ],
    [ { event: 'expired' }, 'Personne n\'a pris « Commande de plastique » en 7 jours : la commande a expiré.' ],
    [ { event: 'failed' }, '« Commande de plastique » a échoué.' ],
    [ { event: 'boost_faded' }, 'L\'élan de Les Marchands est retombé à zéro.' ],
  ] as [ Partial<ReportGuildMetadata>, string ][])('describes the %o event from the reader side', (overrides, line) => {
    renderGuild(overrides)

    expect(lines()[0]).toBe(line)
  })

  it('adds the reward and tax, the detail, the refund and the penalty', () => {
    renderGuild({ event: 'delivered', role: 'requester', water: 300, tax: 30, detail: 'Livrée en avance.', refund: { plastic: 50 }, strike: true })

    const [ , reward, detail, refund, strike ] = lines()
    expect(reward).toMatch(/^Récompense versée : .*300.*\(taxe de guilde : .*30.*\)\.$/)
    expect(detail).toBe('Livrée en avance.')
    expect(refund).toMatch(/^Remboursé : .*50.*\.$/)
    expect(strike).toBe('Pénalité : vous ne pouvez plus prendre de commande pendant un temps.')
  })

  it('counts a missing tax as zero', () => {
    renderGuild({ event: 'delivered', role: 'requester', water: 300 })

    expect(lines()[1]).toMatch(/taxe de guilde : .*0.*\)\.$/)
  })
})

const target = {
  kind: 'city' as const,
  id: 'c9',
  name: 'Bastion',
  owner_name: 'Cible',
  faction_code: FactionCode.THE_ASH_LITURGY,
  coordinates: { x: 3, y: 4 },
}

const spy = (overrides: Partial<ReportSpyMetadata>): ReportSpyMetadata => ({
  success: true,
  aborted: false,
  roll: 0.42,
  p_success: 0.65,
  tier: 3,
  target,
  scouts_lost: 0,
  ...overrides,
})

describe('spy report details', () => {
  it('shows the full intel of a successful mission', () => {
    render(<SpyReportDetails report={report(ReportType.SPY)} spy={spy({
      scouts_lost: 2,
      troops: [ { code: TroopCode.EXPLORER, count: 12 } ],
      defenses: [ { code: DefenseCode.TURRET, count: 3 } ],
      default_strategy: CombatStrategy.HOLD_THE_LINE,
      resources: { plastic: 100, mushroom: 200, plasma: 3 } as never,
      outpost_type: OutpostType.PERMANENT,
      buildings: [ { code: BuildingCode.MUSHROOM_FARM, level: 4 } ],
      technologies: [ { code: TechnologyCode.ARCHITECTURE, level: 2 } ],
      wreckage: { plastic: 0, mushroom: 0, plasma: 0 },
      improvement: { plastic: 0.5, mushroom: 0, water: 0, solar: 0 },
      relics: [ { code: 'mother_compass', name: 'Boussole mère' } ],
    })} />)

    expect(screen.getByRole('heading', { name: 'Espionnage' })).toBeInTheDocument()
    expect(screen.getByText(/^Cible :/)).toHaveTextContent('Cible : Ville Bastion (3, 4) — Cible, Liturgie des cendres')
    expect(screen.getByText('Résultat : Succès — rapport de niveau 3')).toBeInTheDocument()
    expect(screen.getByText('Jet 0.42 / chance 65 %')).toBeInTheDocument()
    expect(screen.getByText('Éclaireurs perdus : 2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Troupes sur place' }).nextElementSibling).toHaveTextContent('× 12')
    expect(screen.getByRole('heading', { name: 'Défenses' }).nextElementSibling).toHaveTextContent('Tourelle × 3')
    expect(screen.getByText(/^Stratégie de la garnison :/)).toBeInTheDocument()
    expect(screen.getByText(/^Stock :/)).toBeInTheDocument()
    expect(screen.getByText('Type d\'avant-poste : Permanent')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bâtiments' }).nextElementSibling).toHaveTextContent('niveau 4')
    expect(screen.getByRole('heading', { name: 'Technologies' }).nextElementSibling).toHaveTextContent('niveau 2')
    expect(screen.getByText('Aucune épave sur la case')).toBeInTheDocument()
    expect(screen.getByText(/^Aménagé :/)).toBeInTheDocument()
    expect(screen.getByText('Reliques dans la ville : ✦ Boussole mère')).toBeInTheDocument()
  })

  it('says when the spied place is empty', () => {
    render(<SpyReportDetails report={report(ReportType.SPY)} spy={spy({ troops: [], defenses: [], technologies: [], relics: [] })} />)

    expect(screen.getByText('Aucune troupe')).toBeInTheDocument()
    expect(screen.getByText('Aucune défense')).toBeInTheDocument()
    expect(screen.getByText('Aucune technologie')).toBeInTheDocument()
    expect(screen.getByText('Aucune relique dans la ville.')).toBeInTheDocument()
  })

  it('shows no intel after a failure, nor a roll after an aborted mission', () => {
    const { rerender } = render(<SpyReportDetails report={report(ReportType.SPY)} spy={spy({ success: false, tier: 0, troops: [ { code: TroopCode.EXPLORER, count: 1 } ], relics: [] })} />)

    expect(screen.getByText(/^Résultat : Échec/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Troupes sur place' })).toBeNull()
    expect(screen.queryByText('Aucune relique dans la ville.')).toBeNull()

    rerender(<SpyReportDetails report={report(ReportType.SPY)} spy={spy({ success: false, aborted: true, tier: 0, roll: null, p_success: null })} />)
    expect(screen.getByText(/^Résultat : Mission annulée/)).toBeInTheDocument()
    expect(screen.queryByText(/^Jet/)).toBeNull()
  })

  it('tells the spied player who spied and how many scouts were destroyed', () => {
    render(<SpyDetectedReportDetails
      report={report(ReportType.SPY_DETECTED)}
      spyDetected={{ spy_owner: { id: 'p5', name: 'Espionne', faction_code: FactionCode.THE_SYMBIOSIS }, target, scouts_destroyed: 4 }}
    />)

    expect(screen.getByRole('heading', { name: 'Espion repéré' })).toBeInTheDocument()
    expect(screen.getByText(/^Espion :/)).toHaveTextContent('Espionne')
    expect(screen.getByText('Éclaireurs ennemis détruits : 4')).toBeInTheDocument()
    expect(screen.getByText(/^Lieu visé :/)).toHaveTextContent('Ville Bastion (3, 4)')
  })
})
