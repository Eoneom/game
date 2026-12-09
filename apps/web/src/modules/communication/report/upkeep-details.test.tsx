import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReportType, TroopCode, type ReportUpkeepMetadata } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => null }))

import { UPKEEP_REPORT_TITLES, upkeepView } from '#communication/report/upkeep-details'
import { EMPTY_DIRECTORY, type ReportContext } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import { formatMovementUpkeep } from '#movement/send/step-summary'
import type { Report } from '#types'

afterEach(cleanup)

const NONE = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const text = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const value = (container.textContent ?? '').replace(/[  ]/gu, ' ')
  unmount()
  return value
}

const metadata = (overrides: Partial<ReportUpkeepMetadata> = {}): ReportUpkeepMetadata => ({
  kind: 'low_reserves',
  rate_per_hour: 41_000,
  mushroom_production_per_hour: 30_000,
  deficit_per_hour: 11_000,
  reserves_hours: 11.6,
  shortage_since: null,
  desertion_from: null,
  losses: [],
  coverages: [],
  period_start: null,
  period_end: null,
  desertion_rate_per_hour: null,
  total_deserted: 0,
  ...overrides,
})

const CONTEXT: ReportContext = {
  directory: { ...EMPTY_DIRECTORY, cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 1, y: 1 } } ] },
  viewerId: 'me',
  origin: null,
  now: 0,
}

const build = (upkeep: ReportUpkeepMetadata | undefined, context: ReportContext = CONTEXT) => upkeepView({
  id: 'r1',
  type: ReportType.UPKEEP,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 1, y: 1 },
  was_read: true,
  troops: [],
  resources: NONE,
  remaining_resources: NONE,
  upkeep,
} as unknown as Report, context) as ReportViewModel

const facts = (model: ReportViewModel): Record<string, string> => Object.fromEntries(model.facts.map(entry => [ entry.label, text(entry.value) ]))

describe('upkeep report view (slice 077 §7, 075 §3)', () => {
  it('heads low reserves with the hours left, the figures and the levers', () => {
    const model = build(metadata())
    expect(model.headline).toBe('Vivres : vos réserves de champignons tiendront encore 11 h')
    expect(model.tone).toBe('alert')
    expect(facts(model)).toMatchObject({ Déficit: expect.stringMatching(/11\s000/u), Réserves: 'encore 11 h' })
    expect(model.actions?.map(action => [ action.label, action.to ])).toEqual([
      [ 'Démobiliser des unités', '/city/c1/base/troop' ],
      [ 'Acheter des champignons', '/exchange' ],
    ])
    render(<>{model.details}</>)
    expect(screen.getByRole('list', { name: 'Que faire' })).toHaveTextContent('Réfectoire')
  })

  it('dates the first possible desertion of a shortage, from the acting outpost', () => {
    const model = build(metadata({ kind: 'shortage', reserves_hours: null, shortage_since: 0, desertion_from: Date.UTC(2026, 11, 12, 17) }), {
      ...CONTEXT,
      origin: { kind: 'outpost', id: 'o1' },
    })
    expect(model.headline).toBe('Pénurie de vivres : l\'entretien de l\'armée n\'est plus payé en entier')
    expect(model.tone).toBe('failure')
    expect(Object.keys(facts(model))).toContain('Premières désertions')
    expect(model.actions?.[0].to).toBe('/outpost/o1/troop')
  })

  it('counts the deserters, groups them by place, with the coverage and the forecast', () => {
    const model = build(metadata({
      kind: 'desertion',
      losses: [
        { code: TroopCode.LEGIONNAIRE, count: 30, coordinates: { x: 4, y: 7 } },
        { code: TroopCode.EXPLORER, count: 10, coordinates: { x: 4, y: 7 } },
        { code: TroopCode.LEGIONNAIRE, count: 2, coordinates: { x: 9, y: 2 } },
      ],
      coverages: [ 0.5, 0.25 ],
      period_start: 0,
      period_end: 2 * 3_600_000,
      desertion_rate_per_hour: 0.03,
    }))
    expect(model.headline).toBe('Désertions : 42 unités ont quitté vos rangs faute de vivres')
    expect(facts(model)).toMatchObject({
      'Unités parties': '42 unités',
      Période: '2 h 00',
      'Entretien couvert': '50 %, 25 %',
      Prévision: 'environ 3 % des unités stationnées par heure',
    })
    render(<>{model.details}</>)
    expect(screen.getByRole('list', { name: 'Unités parties, lieu 1' })).toHaveTextContent('× 30')
    expect(screen.getByRole('list', { name: 'Unités parties, lieu 2' })).toHaveTextContent('× 2')
  })

  it('ends a desertion summary when the shortage is over', () => {
    const model = build(metadata({ kind: 'desertion', losses: [ { code: TroopCode.LEGIONNAIRE, count: 1, coordinates: { x: 4, y: 7 } } ] }))
    expect(model.headline).toBe('Désertions : 1 unité a quitté vos rangs faute de vivres')
    expect(model.tone).toBe('neutral')
    expect(facts(model).Prévision).toBe('la pénurie est terminée')
    expect(model.actions?.map(action => action.label)).toEqual([ 'Voir l\'entretien de l\'armée' ])
  })

  it('sums up a restored supply', () => {
    const model = build(metadata({ kind: 'restored', shortage_since: 0, period_end: 9 * 3_600_000, total_deserted: 120 }), {
      ...CONTEXT,
      directory: EMPTY_DIRECTORY,
    })
    expect(model.headline).toBe('Ravitaillement rétabli : vos troupes sont de nouveau nourries')
    expect(model.tone).toBe('success')
    expect(facts(model)).toEqual({ 'Durée de la pénurie': '9 h 00', 'Unités désertées': '120' })
    // No own city known: no link to draw.
    expect(model.actions).toEqual([])
  })

  it('falls back to the generic view without metadata, and keeps a title per kind', () => {
    expect(build(undefined)).toBeNull()
    expect(build(metadata({ reserves_hours: null })).headline).toBe('Vivres : vos réserves de champignons baissent')
    expect(Object.keys(UPKEEP_REPORT_TITLES)).toHaveLength(4)
  })
})

describe('send wizard upkeep line (slice 077 §9)', () => {
  it('compares the campaign upkeep with the same units at home', () => {
    expect(formatMovementUpkeep(1900, 1050.4)).toMatch(/^1\s900\/h \(en ville : 1\s050\/h\)$/u)
  })
})
