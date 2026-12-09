import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReportType, TroopCode, type ReportOccupationMetadata, type ReportOccupationSabotageMetadata } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
}))

import { occupationSabotageView, occupationView } from '#communication/report/occupation-details'
import { EMPTY_DIRECTORY, type ReportContext } from '#communication/report/context'
import type { ReportBuilder, ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'

afterEach(cleanup)

const HOUR = 3_600_000

const text = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const value = (container.textContent ?? '').replace(/[  ]/g, ' ')
  unmount()
  return value
}

const context = (viewerId: string | null): ReportContext => ({ directory: EMPTY_DIRECTORY, viewerId, origin: null, now: 0 })

const report = (overrides: Partial<Report>): Report => ({
  id: 'r1',
  type: ReportType.OCCUPATION,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 10, y: 12 },
  was_read: true,
  troops: [],
  resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  remaining_resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  ...overrides,
} as unknown as Report)

const build = (builder: ReportBuilder, value: Report, viewer: string | null) => builder(value, context(viewer)) as ReportViewModel
const facts = (model: ReportViewModel): Record<string, string> => Object.fromEntries(model.facts.map(entry => [ entry.label, text(entry.value) ]))

const occupation = (overrides: Partial<ReportOccupationMetadata>): NonNullable<Report['occupation']> => ({
  event: 'started',
  occupation_id: 'occ1',
  location: { kind: 'city', id: 'c9', name: 'Cendrelune' },
  coordinates: { x: 10, y: 12 },
  owner_player_id: 'p-owner',
  occupier_player_id: 'p-occ',
  started_at: 0,
  battle_id: null,
  end_reason: null,
  duration_ms: null,
  tribute_hauled: null,
  tribute_returned: null,
  policy: null,
  previous_policy: null,
  owner_name: 'Propriétaire',
  occupier_name: 'Occupante',
  ...overrides,
} as NonNullable<Report['occupation']>)

const occupationModel = (overrides: Partial<ReportOccupationMetadata>, viewer: string | null) =>
  build(occupationView, report({ occupation: occupation(overrides) }), viewer)

describe('occupation report view (slice 075 §3.4)', () => {
  it.each([
    [ 'p-occ', 'Vous occupez Cendrelune', 'success', [ 'Lieu', 'Début', 'Propriétaire' ] ],
    [ 'p-owner', 'Occupante occupe Cendrelune', 'alert', [ 'Lieu', 'Début', 'Occupant' ] ],
    [ null, 'Occupation à Cendrelune', 'neutral', [ 'Lieu', 'Début', 'Propriétaire', 'Occupant' ] ],
    [ 'someone-else', 'Occupation à Cendrelune', 'neutral', [ 'Lieu', 'Début', 'Propriétaire', 'Occupant' ] ],
  ] as const)('a start read by %s: « %s »', (viewer, headline, tone, labels) => {
    const model = occupationModel({}, viewer)
    expect(text(model.headline)).toBe(headline)
    expect(model.tone).toBe(tone)
    expect(model.facts.map(fact => fact.label)).toEqual(labels)
  })

  it('names an unnamed outpost by its coordinates', () => {
    expect(text(occupationModel({ location: { kind: 'outpost', id: 'o9', name: null } }, 'p-occ').headline)).toBe('Vous occupez l\'avant-poste (10, 12)')
  })

  it.each([
    [ 'p-occ', 'Fin de votre occupation à Cendrelune : révolte victorieuse', 'neutral' ],
    [ 'p-owner', 'Cendrelune est libre : révolte victorieuse', 'success' ],
    [ null, 'Fin d\'occupation à Cendrelune', 'neutral' ],
  ] as const)('an end read by %s: « %s », with duration, tribute and répit', (viewer, headline, tone) => {
    const model = occupationModel({
      event: 'ended',
      end_reason: 'revolt',
      duration_ms: 30 * HOUR,
      tribute_hauled: 4200,
      tribute_returned: { plastic: 80, mushroom: 0, plasma: 0, water: 0 },
    }, viewer)
    expect(text(model.headline)).toBe(headline)
    expect(model.tone).toBe(tone)
    expect(facts(model)).toMatchObject({ 'Tribut rapatrié': '4 200 ressources', 'Tribut rendu': '80 plastique', 'Répit': 'aucune occupation pendant 24 h' })
    expect(Object.keys(facts(model))).toContain('Durée')
  })

  it('has no répit when an occupation was replaced, and words an unknown reason', () => {
    const model = occupationModel({ event: 'ended', end_reason: 'replaced' }, 'p-owner')
    expect(Object.keys(facts(model))).toEqual([])
    expect(text(occupationModel({ event: 'ended', location: { kind: 'outpost', id: 'o9', name: null } }, 'p-owner').headline))
      .toBe('L\'avant-poste (10, 12) est libre : occupation terminée')
  })

  it('words a tribute policy change', () => {
    expect(text(occupationModel({ event: 'policy_changed', policy: 'heavy', previous_policy: 'normal' } as never, 'p-owner').headline))
      .toBe('Politique de tribut à Cendrelune : Normale → Lourde')
    const first = occupationModel({ event: 'policy_changed', policy: null } as never, 'p-owner')
    expect(text(first.headline)).toBe('Politique de tribut à Cendrelune : —')
    expect(first.facts.map(fact => fact.label)).toEqual([ 'Lieu', 'Occupant' ])
    expect(occupationView(report({}), context('p-owner'))).toBeNull()
  })
})

const sabotage = (overrides: Partial<ReportOccupationSabotageMetadata> = {}): NonNullable<Report['occupation_sabotage']> => ({
  occupation_id: 'occ1',
  location: { kind: 'city', id: 'c9', name: 'Cendrelune' },
  coordinates: { x: 10, y: 12 },
  owner_player_id: 'p-owner',
  occupier_player_id: 'p-occ',
  owner_name: 'Propriétaire',
  occupier_name: 'Occupante',
  period_start: 0,
  period_end: 6 * HOUR,
  losses: [ { code: TroopCode.LEGIONNAIRE, count: 3 } ],
  resistance_from: 40,
  resistance_to: 52,
  ...overrides,
} as NonNullable<Report['occupation_sabotage']>)

const sabotageModel = (overrides: Partial<ReportOccupationSabotageMetadata>, viewer: string | null) =>
  build(occupationSabotageView, report({ type: ReportType.OCCUPATION_SABOTAGE, occupation_sabotage: sabotage(overrides) }), viewer)

describe('occupation sabotage report view (slice 075 §3.4)', () => {
  it.each([
    [ 'p-occ', 'Sabotage à Cendrelune : 3 unités de la garnison perdues', 'failure' ],
    [ 'p-owner', 'Sabotage à Cendrelune : 3 unités de la garnison perdues', 'success' ],
    [ null, 'Sabotage à Cendrelune', 'neutral' ],
  ] as const)('read by %s: « %s »', (viewer, headline, tone) => {
    const model = sabotageModel({}, viewer)
    expect(text(model.headline)).toBe(headline)
    expect(model.tone).toBe(tone)
    expect(facts(model)['Résistance']).toMatch(/^40 → 52 \(/)
  })

  it('says when the garrison lost nobody', () => {
    const model = sabotageModel({ losses: [ { code: TroopCode.LEGIONNAIRE, count: 0 } ] }, 'p-occ')
    expect(text(model.headline)).toBe('Sabotage à Cendrelune : aucune perte')
    expect(model.tone).toBe('neutral')
    render(<>{model.details}</>)
    expect(screen.getByText('Aucune perte de la garnison.')).toBeInTheDocument()
    expect(text(sabotageModel({ losses: [ { code: TroopCode.LEGIONNAIRE, count: 1 } ] }, 'p-occ').headline))
      .toBe('Sabotage à Cendrelune : 1 unité de la garnison perdue')
    expect(occupationSabotageView(report({}), context('p-occ'))).toBeNull()
  })

  it('lists the garrison losses in the details', () => {
    render(<>{sabotageModel({}, 'p-occ').details}</>)
    expect(screen.getByRole('list', { name: 'Pertes de la garnison' })).toHaveTextContent('× 3')
  })
})
