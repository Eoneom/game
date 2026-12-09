import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactionCode, ReportType, TroopCode } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouterState: () => '/',
}))

import {
  baseView,
  collectView,
  deliveryView,
  explorationView,
  rebaseView,
  reinforcementView,
  transportView,
} from '#communication/report/views/movement'
import { interceptionView, InterceptionOutcomeLabels } from '#communication/report/interception-details'
import { EMPTY_DIRECTORY, type ReportContext } from '#communication/report/context'
import type { ReportBuilder, ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'

afterEach(cleanup)

const NONE = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const text = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const value = (container.textContent ?? '').replace(/[  ]/g, ' ')
  unmount()
  return value
}

const DIRECTORY = {
  cities: [ { id: 'c1', name: 'Bourg-Sud', coordinates: { x: 3, y: 4 } } ],
  outposts: [ { id: 'o1', coordinates: { x: 1, y: 2 } } ],
  allied_cities: [],
}

const context = (overrides: Partial<ReportContext> = {}): ReportContext => ({
  directory: DIRECTORY,
  viewerId: 'me',
  origin: { kind: 'city', id: 'c1' },
  now: 0,
  ...overrides,
})

const report = (type: ReportType, overrides: Partial<Report> = {}): Report => ({
  id: 'r1',
  type,
  recorded_at: 0,
  origin: { x: 1, y: 2 },
  destination: { x: 3, y: 4 },
  was_read: true,
  troops: [ { code: TroopCode.EXPLORER, count: 5 } ],
  resources: NONE,
  remaining_resources: NONE,
  ...overrides,
} as unknown as Report)

const build = (builder: ReportBuilder, type: ReportType, overrides: Partial<Report> = {}, ctx = context()): ReportViewModel =>
  builder(report(type, overrides), ctx) as ReportViewModel

const facts = (model: ReportViewModel): Record<string, string> =>
  Object.fromEntries(model.facts.map(entry => [ entry.label, text(entry.value) ]))

const map = {
  cells_revealed: 37,
  path_cells: 6,
  radius: 2,
  outcome: 'reconnaissance' as const,
  sites_found: [ { site_id: 's1', type: 'ruin', name: 'Tour effondrée', x: 12, y: 9 } ],
  contacts: [ { player_id: 'p2', name: 'Voisine', faction_code: FactionCode.THE_ASH_LITURGY, kind: 'city' as const, x: 14, y: 9 } ],
}

describe('movement arrival views (slice 075 §3.3)', () => {
  it('exploration: cells mapped, sites, contacts, wreckage and the scouts\' fate', () => {
    const model = build(explorationView, ReportType.EXPLORATION, { map, resources: { ...NONE, mushroom: 200 } } as Partial<Report>)
    expect(text(model.headline)).toBe('Exploration de (3, 4) : 37 cases cartographiées')
    expect(model.tone).toBe('neutral')
    expect(facts(model)).toEqual({
      'Sites repérés': '1',
      'Premiers contacts': '1',
      'Épaves découvertes': '200 champignon',
      'Éclaireurs': 'restent sur place en reconnaissance',
    })
    render(<>{model.details}</>)
    expect(screen.getByText('Tour effondrée', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Troupes' })).toHaveTextContent('× 5')
  })

  it('exploration: one cell, nothing new, or a report without its map', () => {
    expect(text(build(explorationView, ReportType.EXPLORATION, { map: { ...map, cells_revealed: 1 } } as Partial<Report>).headline)).toBe('Exploration de (3, 4) : 1 case cartographiée')
    const nothing = build(explorationView, ReportType.EXPLORATION, { map: { ...map, cells_revealed: 0, outcome: 'return', sites_found: [], contacts: [] } } as Partial<Report>)
    expect(text(nothing.headline)).toBe('Exploration de (3, 4) : rien de neuf')
    expect(facts(nothing)).toEqual({ 'Éclaireurs': 'reprennent la route du retour' })
    const old = build(explorationView, ReportType.EXPLORATION, { troops: [] })
    expect(text(old.headline)).toBe('Exploration de (3, 4) terminée')
    expect(old.facts).toEqual([])
  })

  it('base: troops arrived at a named place, resources brought, from where', () => {
    const model = build(baseView, ReportType.BASE, { resources: { ...NONE, plastic: 50 } })
    expect(text(model.headline)).toBe('Troupes arrivées à Bourg-Sud')
    expect(facts(model)).toEqual({ 'Troupes': '5 unités', 'Ressources apportées': '50 plastique', 'Départ': 'Avant-poste (1, 2)' })
    expect(facts(build(baseView, ReportType.BASE, {}, context({ directory: EMPTY_DIRECTORY })))).toEqual({ 'Troupes': '5 unités', 'Départ': '(1, 2)' })
    expect(text(build(baseView, ReportType.BASE, { destination: { x: 1, y: 2 } }).headline)).toBe('Troupes arrivées à l\'avant-poste (1, 2)')
  })

  it('rebase: the outpost limit, a claimed cell with or without its claimant', () => {
    const limit = build(rebaseView, ReportType.REBASE)
    expect(text(limit.headline)).toBe('Installation impossible en (3, 4) : limite d\'avant-postes atteinte')
    expect(limit.tone).toBe('failure')
    expect(facts(limit)).toEqual({ 'Troupes': '5 unités en route vers Avant-poste (1, 2)' })
    const claimed = build(rebaseView, ReportType.REBASE, { rebase: { reason: 'territory_claimed', claimant: { id: 'p9', name: 'Voisine', alliance_tag: 'ABC' } } } as Partial<Report>)
    expect(text(claimed.headline)).toBe('Installation impossible en (3, 4) : la case appartient au territoire de [ABC] Voisine')
    render(<>{claimed.details}</>)
    expect(screen.getByText(/Vos troupes n'ont pas pu s'établir/)).toBeInTheDocument()
    expect(text(build(rebaseView, ReportType.REBASE, { rebase: { reason: 'territory_claimed', claimant: null } } as Partial<Report>).headline))
      .toBe('Installation impossible en (3, 4) : la case appartient au territoire d\'un autre joueur')
  })

  it('transport: resources dropped, or full warehouses sending some back', () => {
    const dropped = build(transportView, ReportType.TRANSPORT, { resources: { ...NONE, plastic: 500 } })
    expect(text(dropped.headline)).toBe('Livraison à Bourg-Sud : ressources déposées')
    expect(dropped.tone).toBe('success')
    expect(facts(dropped)).toEqual({ 'Déposé': '500 plastique', 'Transporteurs': '5 unités' })
    const full = build(transportView, ReportType.TRANSPORT, { resources: { ...NONE, plastic: 500 }, remaining_resources: { ...NONE, plastic: 40 } })
    expect(text(full.headline)).toBe('Livraison à Bourg-Sud : entrepôts pleins, une partie repart')
    expect(full.tone).toBe('neutral')
    expect(facts(full)['Renvoyé']).toBe('40 plastique')
  })

  it('collect: wreckage brought back with a full capacity, and the rest to collect', () => {
    const model = build(collectView, ReportType.COLLECT, {
      troops: [ { code: TroopCode.RECYCLER, count: 10 } ],
      resources: { ...NONE, plastic: 1_500, plasma: 500 },
      remaining_resources: { ...NONE, plastic: 3_000 },
    })
    expect(text(model.headline)).toBe('Récupération en (3, 4) : épaves rapportées')
    expect(model.tone).toBe('success')
    expect(facts(model)).toEqual({ 'Récupéré': '1 500 plastique, 500 plasma', 'Reste sur place': '3 000 plastique', 'Capacité': 'pleine (2 000)' })
    expect(model.actions).toEqual([ { label: 'Récupérer le reste', to: '/city/c1/world/movement/send', search: { action: 'collect', x: 3, y: 4 } } ])
    expect(build(collectView, ReportType.COLLECT, { remaining_resources: { ...NONE, plastic: 1 } }, context({ origin: null })).actions).toEqual([])
  })

  it('collect: a late collector found nothing', () => {
    const model = build(collectView, ReportType.COLLECT, { troops: [ { code: TroopCode.RECYCLER, count: 1 } ] })
    expect(text(model.headline)).toBe('Récupération en (3, 4) : rien à récupérer')
    expect(model.tone).toBe('neutral')
    expect(facts(model)).toEqual({ 'Récupéré': 'rien : d\'autres sont passés avant vous', 'Reste sur place': 'la case est vide', 'Capacité': '200' })
    expect(model.actions).toEqual([])
  })

  it('reinforcement: who stationed how many units, recalled only by their owner', () => {
    const model = build(reinforcementView, ReportType.REINFORCEMENT, { reinforcement: { owner_player_id: 'o1', owner_name: '[ABC] Alliée' } } as Partial<Report>)
    expect(text(model.headline)).toBe('[ABC] Alliée a stationné 5 unités à Bourg-Sud')
    expect(facts(model)).toEqual({ 'Troupes': '5 unités', 'Rappel': 'seul leur propriétaire peut les rappeler' })
    render(<>{model.details}</>)
    expect(screen.getByRole('list', { name: 'Troupes stationnées' })).toHaveTextContent('Explorateur× 5')
    expect(text(build(reinforcementView, ReportType.REINFORCEMENT, { troops: [ { code: TroopCode.EXPLORER, count: 1 } ] }).headline))
      .toBe('Des renforts alliés ont stationné 1 unité à Bourg-Sud')
  })

  it('delivery: an ally\'s route, or an unknown ally with nothing', () => {
    const model = build(deliveryView, ReportType.DELIVERY, {
      resources: { ...NONE, plastic: 300 },
      delivery: { sender_player_id: 'p7', sender_name: '[ABC] Alliée', route_name: 'Ligne nord' },
    } as Partial<Report>)
    expect(text(model.headline)).toBe('Livraison de [ABC] Alliée reçue à Bourg-Sud')
    expect(model.tone).toBe('success')
    expect(facts(model)).toEqual({ 'Reçu': '300 plastique', 'Route': '« Ligne nord »' })
    const unknown = build(deliveryView, ReportType.DELIVERY)
    expect(text(unknown.headline)).toBe('Livraison d\'un allié reçue à Bourg-Sud')
    expect(facts(unknown)).toEqual({ 'Reçu': 'rien' })
  })

  it.each([
    [ 'target_lost', 'cible perdue', 'tiennent la case de rencontre, en halte' ],
    [ 'too_late', 'trop tard', 'tiennent la case de rencontre, en halte' ],
    [ 'cell_taken', 'case occupée', 'rentrent' ],
    [ 'never_came', 'la cible n\'est jamais venue', 'tiennent la case de rencontre, en halte' ],
  ] as const)('interception %s: « %s »', (outcome, reason, troops) => {
    const model = build(interceptionView, ReportType.INTERCEPTION, {
      interception: { outcome, target_owner_player_id: 'p2', target_owner_name: '[TAG] Cible', x: 30, y: 20 },
    } as Partial<Report>)
    expect(text(model.headline)).toBe(`Interception manquée en (30, 20) : ${reason}`)
    expect(model.tone).toBe('failure')
    expect(facts(model)).toEqual({ 'Cible': 'troupes de [TAG] Cible', 'Vos troupes': troops })
    expect(text(model.details)).toBe(InterceptionOutcomeLabels[outcome])
  })

  it('interception without a known target owner, or without metadata', () => {
    const model = build(interceptionView, ReportType.INTERCEPTION, {
      interception: { outcome: 'cell_taken', target_owner_player_id: null, target_owner_name: null, x: 30, y: 20 },
    } as Partial<Report>)
    expect(model.facts.map(entry => entry.label)).toEqual([ 'Vos troupes' ])
    expect(interceptionView(report(ReportType.INTERCEPTION), context())).toBeNull()
  })
})
