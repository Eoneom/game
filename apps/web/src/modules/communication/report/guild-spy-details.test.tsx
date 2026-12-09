import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
  useRouterState: () => '/',
}))

import { guildView } from './guild-details'
import { spyDetectedView, spyView } from './spy-details'
import { EMPTY_DIRECTORY, type ReportContext } from './context'
import type { ReportBuilder, ReportViewModel } from './layout'
import type { Report } from '#types'

afterEach(cleanup)

const text = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const value = (container.textContent ?? '').replace(/[  ]/g, ' ')
  unmount()
  return value
}

const context = (overrides: Partial<ReportContext> = {}): ReportContext => ({
  directory: EMPTY_DIRECTORY,
  viewerId: 'me',
  origin: { kind: 'city', id: 'c1' },
  now: 0,
  ...overrides,
})

const report = (type: ReportType, overrides: Partial<Report>): Report => ({
  id: 'r1',
  type,
  recorded_at: 0,
  origin: { x: 1, y: 2 },
  destination: { x: 3, y: 4 },
  was_read: true,
  troops: [],
  resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  remaining_resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  ...overrides,
} as unknown as Report)

const build = (builder: ReportBuilder, value: Report, ctx = context()) => builder(value, ctx) as ReportViewModel
const facts = (model: ReportViewModel): Record<string, string> => Object.fromEntries(model.facts.map(entry => [ entry.label, text(entry.value) ]))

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

const paragraphs = () => Array.from(document.querySelectorAll('p')).map(node => node.textContent)

const guildModel = (overrides: Partial<ReportGuildMetadata>) => build(guildView, report(ReportType.GUILD, { guild: guild(overrides) }))

describe('guild report view (slice 075 §3.5)', () => {
  it('names the guild and links to the guilds', () => {
    const model = guildModel({})
    expect(facts(model)).toEqual({ 'Guilde': 'Les Marchands' })
    expect(model.actions).toEqual([ { label: 'Voir les guildes', to: '/guilds' } ])
    expect(model.details).toBeUndefined()
    expect(guildView(report(ReportType.GUILD, {}), context())).toBeNull()
  })

  it.each([
    [ { event: 'taken' }, 'Livreuse a pris votre commande « Commande de plastique ». L\'échéance court.', 'neutral' ],
    [ { event: 'taken', other_player: null, service_name: undefined }, 'Un membre a pris votre commande la commande. L\'échéance court.', 'neutral' ],
    [ { event: 'delivered', role: 'taker' }, 'Vous avez livré « Commande de plastique » pour Livreuse.', 'success' ],
    [ { event: 'delivered', role: 'taker', other_player: null }, 'Vous avez livré « Commande de plastique » pour le demandeur.', 'success' ],
    [ { event: 'delivered', role: 'requester', other_player: null }, 'Le membre a livré votre commande « Commande de plastique ».', 'success' ],
    [ { event: 'reopened', role: 'taker' }, 'L\'échéance de « Commande de plastique » est passée : la commande retourne au tableau.', 'failure' ],
    [ { event: 'reopened', role: 'requester' }, 'Livreuse n\'a pas livré « Commande de plastique » à temps : la commande est de nouveau ouverte.', 'failure' ],
    [ { event: 'abandoned', role: 'taker' }, 'Vous avez rendu « Commande de plastique ».', 'neutral' ],
    [ { event: 'abandoned', role: 'requester', other_player: null }, 'Le membre a rendu votre commande « Commande de plastique » : elle est de nouveau ouverte.', 'neutral' ],
    [ { event: 'cancelled' }, 'Votre commande « Commande de plastique » est annulée.', 'neutral' ],
    [ { event: 'expired' }, 'Personne n\'a pris « Commande de plastique » en 7 jours : la commande a expiré.', 'failure' ],
    [ { event: 'failed' }, '« Commande de plastique » a échoué.', 'failure' ],
    [ { event: 'boost_faded' }, 'L\'élan de Les Marchands est retombé à zéro.', 'neutral' ],
  ] as [ Partial<ReportGuildMetadata>, string, string ][])('leads the %o event with its first sentence', (overrides, headline, tone) => {
    const model = guildModel(overrides)
    expect(text(model.headline)).toBe(headline)
    expect(model.tone).toBe(tone)
  })

  it('puts the reward, the refund and the penalty in the key facts, the rest in the details', () => {
    const model = guildModel({ event: 'delivered', role: 'requester', water: 300, tax: 30, detail: 'Livrée en avance.', refund: { plastic: 50 }, strike: true })
    expect(Object.keys(facts(model))).toEqual([ 'Guilde', 'Récompense', 'Remboursé', 'Pénalité' ])
    expect(facts(model)['Pénalité']).toBe('plus de commande pendant un temps')
    render(<>{model.details}</>)
    expect(paragraphs()[0]).toMatch(/^Récompense versée : .*300.*\(taxe de guilde : .*30.*\)\.$/)
    expect(screen.getByText('Livrée en avance.')).toBeInTheDocument()
    expect(screen.getByText('Pénalité : vous ne pouvez plus prendre de commande pendant un temps.')).toBeInTheDocument()
  })

  it('counts a missing tax as zero', () => {
    render(<>{guildModel({ event: 'delivered', role: 'requester', water: 300 }).details}</>)
    expect(paragraphs()[0]).toMatch(/taxe de guilde : .*0.*\)\.$/)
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

const spyModel = (overrides: Partial<ReportSpyMetadata>, ctx = context()) => build(spyView, report(ReportType.SPY, { spy: spy(overrides) }), ctx)

describe('spy report view (slice 075 §3.4)', () => {
  it('leads with the units seen, lists what the tier revealed and offers to attack or spy again', () => {
    const model = spyModel({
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
    })
    expect(text(model.headline)).toBe('Espionnage réussi à Bastion : 12 unités sur place')
    expect(model.tone).toBe('success')
    expect(facts(model)).toMatchObject({
      'Cible': 'Ville Bastion (3, 4) — Cible, Liturgie des cendres',
      'Renseignement': 'troupes, défenses et stratégie, stock, bâtiments et technologies, type d\'avant-poste',
      'Défenses': '3',
      'Éclaireurs perdus': '2',
    })
    expect(model.actions).toEqual([
      { label: 'Attaquer cette cible', to: '/city/c1/world/movement/send', search: { action: 'attack', x: 3, y: 4 } },
      { label: 'Espionner à nouveau', to: '/city/c1/world/movement/send', search: { action: 'spy', x: 3, y: 4 } },
    ])

    render(<>{model.details}</>)
    expect(screen.getByText('Tirage 42 % · chance 65 %')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Troupes sur place' }).nextElementSibling).toHaveTextContent('× 12')
    expect(screen.getByRole('heading', { name: 'Défenses' }).nextElementSibling).toHaveTextContent('Tourelle× 3')
    expect(screen.getByText(/^Stratégie de la garnison :/)).toBeInTheDocument()
    expect(screen.getByText(/^Stock :/)).toBeInTheDocument()
    expect(screen.getByText('Type d\'avant-poste : Permanent')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bâtiments' }).nextElementSibling).toHaveTextContent('niveau 4')
    expect(screen.getByRole('heading', { name: 'Technologies' }).nextElementSibling).toHaveTextContent('niveau 2')
    expect(screen.getByText('Aucune épave sur la case')).toBeInTheDocument()
    expect(screen.getByText(/^Aménagé :/)).toBeInTheDocument()
    expect(screen.getByText('Reliques dans la ville : ✦ Boussole mère')).toBeInTheDocument()
  })

  it('says when the spied place is empty, and names a low-tier report by its intel', () => {
    render(<>{spyModel({ troops: [], defenses: [], technologies: [], relics: [] }).details}</>)
    expect(screen.getByText('Aucune troupe')).toBeInTheDocument()
    expect(screen.getByText('Aucune défense')).toBeInTheDocument()
    expect(screen.getByText('Aucune technologie')).toBeInTheDocument()
    expect(screen.getByText('Aucune relique dans la ville.')).toBeInTheDocument()

    const low = spyModel({ tier: 1, resources: { plastic: 1, mushroom: 0, plasma: 0 } as never })
    expect(text(low.headline)).toBe('Espionnage réussi à Bastion : renseignements obtenus')
    expect(facts(low)['Renseignement']).toBe('stock')
  })

  it('names an outpost or a field stack as the target', () => {
    expect(text(spyModel({ target: { ...target, kind: 'outpost', name: null } }).headline)).toMatch(/^Espionnage réussi à l'avant-poste \(3, 4\)/)
    expect(text(spyModel({ target: { ...target, kind: 'field', name: null } }).headline)).toMatch(/^Espionnage réussi sur les troupes en \(3, 4\)/)
  })

  it('counts the scouts lost on a failure and offers to spy again', () => {
    const model = spyModel({ success: false, tier: 0, scouts_lost: 3 })
    expect(text(model.headline)).toBe('Espionnage échoué à Bastion : 3 éclaireurs perdus')
    expect(model.tone).toBe('failure')
    expect(facts(model)['Chance de réussite']).toBe('65 %')
    expect(model.actions?.map(action => action.label)).toEqual([ 'Espionner à nouveau' ])
    expect(text(spyModel({ success: false, tier: 0, scouts_lost: 1 }).headline)).toBe('Espionnage échoué à Bastion : 1 éclaireur perdu')
    expect(spyModel({ success: false, tier: 0, p_success: null }, context({ origin: null })).actions).toEqual([])
  })

  it('words a cancelled mission without roll nor intel', () => {
    const model = spyModel({ success: false, aborted: true, tier: 0, roll: null, p_success: null })
    expect(text(model.headline)).toBe('Espionnage annulé : plus de cible en (3, 4), vos éclaireurs rentrent')
    expect(model.tone).toBe('neutral')
    expect(model.facts).toEqual([])
    expect(spyView(report(ReportType.SPY, {}), context())).toBeNull()
  })
})

describe('spy detected report view (slice 075 §3.4)', () => {
  it('tells the spied player who spied and how many scouts were destroyed', () => {
    const model = build(spyDetectedView, report(ReportType.SPY_DETECTED, {
      spy_detected: { spy_owner: { id: 'p5', name: 'Espionne', faction_code: FactionCode.THE_SYMBIOSIS }, target, scouts_destroyed: 4 },
    }))
    expect(text(model.headline)).toBe('Espion repoussé à Bastion : 4 éclaireurs de Espionne détruits')
    expect(model.tone).toBe('success')
    expect(facts(model)).toEqual({ 'Espion': 'Espionne (La Symbiose)', 'Lieu visé': 'Ville Bastion (3, 4) — Cible, Liturgie des cendres' })
  })

  it('words a single scout over a field stack', () => {
    const model = build(spyDetectedView, report(ReportType.SPY_DETECTED, {
      spy_detected: { spy_owner: { id: 'p5', name: 'Espionne', faction_code: FactionCode.THE_SYMBIOSIS }, target: { ...target, kind: 'field' }, scouts_destroyed: 1 },
    }))
    expect(text(model.headline)).toBe('Espion repoussé sur vos troupes en (3, 4) : 1 éclaireur de Espionne détruit')
    expect(spyDetectedView(report(ReportType.SPY_DETECTED, {}), context())).toBeNull()
  })
})
