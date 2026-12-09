import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExchangeResource, ExchangeSide, ReportType, TroopCode } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
}))

import { caravanView, tradeView } from '#communication/report/views/trade'
import { worldEventView } from '#communication/report/world-event-details'
import { EMPTY_DIRECTORY } from '#communication/report/context'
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

const report = (type: ReportType, overrides: Partial<Report>): Report => ({
  id: 'r1',
  type,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 9, y: 9 },
  was_read: true,
  troops: [],
  resources: NONE,
  remaining_resources: NONE,
  ...overrides,
} as unknown as Report)

const build = (builder: ReportBuilder, value: Report) =>
  builder(value, { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }) as ReportViewModel
const facts = (model: ReportViewModel): Record<string, string> => Object.fromEntries(model.facts.map(entry => [ entry.label, text(entry.value) ]))

const trade = (side: ExchangeSide, overrides: Record<string, unknown> = {}) => ({
  order_id: 'o1',
  side,
  resource: ExchangeResource.PLASTIC,
  lots: 3,
  price: 200,
  refunded_water: 0,
  city: { id: 'c1', name: 'Aube', coordinates: { x: 1, y: 1 } },
  counterparty_city: { id: 'c2', name: 'Delta', coordinates: { x: 9, y: 9 } },
  counterparty_player_id: 'p2',
  counterparty_name: '[DLT] Partenaire',
  outgoing_arrive_at: 0,
  incoming_arrive_at: 0,
  ...overrides,
})

describe('exchange and caravan views (slice 075 §3.5)', () => {
  it('trade: a sale with the lots sent, the water received and the carriers', () => {
    const model = build(tradeView, report(ReportType.TRADE, {
      resources: { ...NONE, water: 600 },
      troops: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 5 } ],
      trade: trade(ExchangeSide.SELL),
    } as Partial<Report>))
    expect(text(model.headline)).toBe('Bourse : vente de 3 lots de plastique conclue')
    expect(model.tone).toBe('success')
    expect(Object.keys(facts(model))).toEqual([ 'Prix', 'Partenaire', 'Vous envoyez', 'Vous recevez' ])
    expect(facts(model)['Partenaire']).toBe('[DLT] Partenaire · Delta (9, 9)')
    expect(facts(model)['Vous envoyez']).toMatch(/^300 plastique, arrivée/)
    expect(facts(model)['Vous recevez']).toMatch(/^600 eau pure, arrivée/)
    render(<>{model.details}</>)
    expect(screen.getByText(/^Votre ville : Aube/)).toBeInTheDocument()
    expect(screen.queryByText(/prix limite/)).toBeNull()
    expect(screen.getByText('Les convois de la bourse ne peuvent pas être interceptés.')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Transporteurs envoyés' })).toHaveTextContent('× 5')
  })

  it('trade: a purchase paying water and refunding the difference', () => {
    const model = build(tradeView, report(ReportType.TRADE, { trade: trade(ExchangeSide.BUY, { resource: ExchangeResource.PLASMA, lots: 1, price: 50, refunded_water: 40 }) } as Partial<Report>))
    expect(text(model.headline)).toBe('Bourse : achat de 1 lot de plasma conclu')
    expect(facts(model)['Vous envoyez']).toMatch(/^50 eau pure/)
    expect(facts(model)['Rendu']).toBe('40 eau pure')
    render(<>{model.details}</>)
    expect(screen.getByText('La différence avec votre prix limite est rendue à votre stock.')).toBeInTheDocument()
    expect(tradeView(report(ReportType.TRADE, {}), { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 })).toBeNull()
  })

  it('caravan: lots sold, unsold lots, or nothing sold', () => {
    const sold = build(caravanView, report(ReportType.CARAVAN, {
      caravan: { world_event_id: 'e', resource: ExchangeResource.PLASTIC, lots_sold: 10, price: 15, water: 150, unsold_lots: 5 },
    } as Partial<Report>))
    expect(text(sold.headline)).toBe('Caravane : 10 lots de plastique vendus')
    expect(sold.tone).toBe('success')
    expect(facts(sold)).toEqual({ 'Prix': '15 eau pure par lot', 'Gain': '150 eau pure', 'Invendus': '5 lots repartent' })
    const one = build(caravanView, report(ReportType.CARAVAN, {
      caravan: { world_event_id: 'e', resource: ExchangeResource.PLASTIC, lots_sold: 1, price: 15, water: 15, unsold_lots: 0 },
    } as Partial<Report>))
    expect(text(one.headline)).toBe('Caravane : 1 lot de plastique vendu')
    const none = build(caravanView, report(ReportType.CARAVAN, {
      caravan: { world_event_id: null, resource: ExchangeResource.PLASTIC, lots_sold: 0, price: 0, water: 0, unsold_lots: 5 },
    } as Partial<Report>))
    expect(text(none.headline)).toBe('Caravane : rien vendu')
    expect(none.tone).toBe('neutral')
    expect(Object.keys(facts(none))).toEqual([ 'Invendus' ])
    render(<>{none.details}</>)
    expect(screen.getByText('La caravane était repartie. Tout repart avec vos transporteurs.')).toBeInTheDocument()
    expect(caravanView(report(ReportType.CARAVAN, {}), { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 })).toBeNull()
  })
})

const horde = (overrides: Record<string, unknown> = {}) => ({
  world_event_id: 'e',
  kind: 'horde',
  code: 'ash_night',
  waves_held: 5,
  waves_lost: 1,
  score: 312,
  rank: 3,
  alliance_rank: 1,
  destroyed_ratio: 0.72,
  tier: 2,
  rewards: [ { label: 'Palier Argent', resources: { plastic: 4000, mushroom: 0, plasma: 0, water: 8 } } ],
  ...overrides,
})

describe('world event view (slice 075 §3.5)', () => {
  it('horde: waves held over the total, score, server result and rewards to collect', () => {
    const model = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: horde() } as Partial<Report>))
    expect(text(model.headline)).toMatch(/ terminée : 5 vagues tenues sur 6$/)
    expect(model.tone).toBe('neutral')
    expect(facts(model)['Score personnel']).toBe('312 (rang 3) · alliance au rang 1')
    expect(facts(model)['Sur le serveur']).toMatch(/des hordes repoussées, palier Argent$/)
    expect(facts(model)['Récompenses']).toMatch(/^Palier Argent : /)
    expect(model.actions).toEqual([ { label: 'Récupérer dans Objectifs', to: '/objectives' }, { label: 'Voir les événements', to: '/events' } ])
  })

  it('horde: every wave held, every wave lost, no reward', () => {
    const held = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: horde({ waves_lost: 0, waves_held: 1, rank: null, alliance_rank: null }) } as Partial<Report>))
    expect(text(held.headline)).toMatch(/ terminée : 1 vague tenue sur 1$/)
    expect(held.tone).toBe('success')
    expect(facts(held)['Score personnel']).toBe('312')
    const lost = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: horde({ waves_held: 0, rewards: [] }) } as Partial<Report>))
    expect(lost.tone).toBe('failure')
    expect(Object.keys(facts(lost))).not.toContain('Récompenses')
    expect(lost.actions).toEqual([ { label: 'Voir les événements', to: '/events' } ])
  })

  it('environment: an alert until its end, or the drifting cloud\'s settlements', () => {
    const environment = { world_event_id: 'e', kind: 'environment', code: 'radioactive_storm', region: { center: { x: 2, y: 3 }, radius: 4 }, ends_at: 0, locations: [ { name: 'Aube', coordinates: { x: 1, y: 1 } } ] }
    const fixed = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: environment } as Partial<Report>))
    expect(text(fixed.headline)).toMatch(/^Tempête radioactive sur vos emplacements jusqu'à /)
    expect(fixed.tone).toBe('alert')
    expect(Object.keys(facts(fixed))).toEqual([ 'Fin prévue' ])
    const drifting = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: { ...environment, heading: 90 } } as Partial<Report>))
    expect(text(drifting.headline)).toBe('Une tempête radioactive passera sur 1 de vos emplacements')
  })

  it('environment: an Embellie is good news, the clear sky passes above (slice 076)', () => {
    const rain = { world_event_id: 'e', kind: 'environment', code: 'fertile_rain', region: { center: { x: 2, y: 3 }, radius: 4 }, ends_at: 0, locations: [ { name: 'Aube', coordinates: { x: 1, y: 1 } } ] }
    const fixed = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: rain } as Partial<Report>))
    expect(text(fixed.headline)).toMatch(/^Pluie fertile sur vos emplacements jusqu'à /)
    expect(fixed.tone).toBe('success')
    const drifting = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: { ...rain, heading: 90 } } as Partial<Report>))
    expect(text(drifting.headline)).toBe('Une pluie fertile passera sur 1 de vos emplacements')
    const sky = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: { ...rain, code: 'clear_sky', heading: 90 } } as Partial<Report>))
    expect(text(sky.headline)).toBe('Une éclaircie passera au-dessus de 1 de vos emplacements')
    const wind = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: { ...rain, code: 'tailwind', heading: 90 } } as Partial<Report>))
    expect(text(wind.headline)).toBe('Un vent porteur passera sur 1 de vos emplacements')
  })

  it('clearing: an ally\'s Trouée over a settlement, who, where, which cloud, radius and window (slice 076)', () => {
    const at = (hour: number, minute: number) => new Date(2026, 12 - 1, 9, hour, minute).getTime()
    const clearing = (target: Record<string, unknown>) => ({
      world_event_id: 'e',
      kind: 'clearing',
      code: 'radioactive_storm',
      by_player_name: 'Joueur Allié',
      target,
      radius: 2,
      starts_at: at(14, 20),
      ends_at: at(16, 40),
    })
    const city = build(worldEventView, report(ReportType.WORLD_EVENT, {
      recorded_at: at(14, 20),
      world_event: clearing({ kind: 'city', name: 'Aube', coordinates: { x: 12, y: 40 } }),
    } as Partial<Report>))
    expect(text(city.headline)).toMatch(/^Ensemencement : une trouée s'ouvre sur Aube jusqu'à /)
    expect(city.tone).toBe('success')
    expect(facts(city)).toEqual({
      'Ensemencé par': 'Joueur Allié',
      'Emplacement': 'Aube (12, 40)',
      'Nuage': 'Tempête radioactive',
      'Rayon': '2 cases',
      'Fenêtre': 'de 14:20 à 16:40',
    })
    expect(city.actions).toEqual([ { label: 'Voir les événements', to: '/events' } ])
    render(<>{city.details}</>)
    expect(screen.getByText(/Joueur Allié a ensemencé la tempête radioactive au-dessus de Aube/)).toBeInTheDocument()

    const outpost = build(worldEventView, report(ReportType.WORLD_EVENT, {
      recorded_at: at(14, 20),
      world_event: { ...clearing({ kind: 'outpost', name: null, coordinates: { x: 18, y: 44 } }), code: 'mist', radius: 1 },
    } as Partial<Report>))
    expect(text(outpost.headline)).toMatch(/^Ensemencement : une trouée s'ouvre sur l'avant-poste \(18, 44\) jusqu'à /)
    expect(facts(outpost)['Emplacement']).toBe('Avant-poste (18, 44)')
    expect(facts(outpost)['Rayon']).toBe('1 case')

    const unknown = build(worldEventView, report(ReportType.WORLD_EVENT, {
      recorded_at: at(14, 20),
      world_event: { ...clearing({ kind: 'city', name: null, coordinates: { x: 5, y: 6 } }), code: 'other' },
    } as Partial<Report>))
    expect(text(unknown.headline)).toMatch(/^Ensemencement : une trouée s'ouvre sur \(5, 6\) jusqu'à /)
    expect(facts(unknown)['Nuage']).toBe('Événement')
  })

  it('story: the chronicle title, its text in the details', () => {
    const model = build(worldEventView, report(ReportType.WORLD_EVENT, { world_event: { world_event_id: 'e', kind: 'story', code: 'x', title: 'Le grand silence', body: 'Il était une fois.' } } as Partial<Report>))
    expect(text(model.headline)).toBe('Chroniques — Le grand silence')
    expect(model.facts).toEqual([])
    render(<>{model.details}</>)
    expect(screen.getByText('Il était une fois.')).toBeInTheDocument()
    expect(worldEventView(report(ReportType.WORLD_EVENT, {}), { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 })).toBeNull()
  })
})
