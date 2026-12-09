import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReportType, TroopCode, type ReportExpeditionMetadata } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

import { ExpeditionOutcome, expeditionView } from '#communication/report/expedition-details'
import { EMPTY_DIRECTORY } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'

afterEach(cleanup)

const zero = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const text = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const value = (container.textContent ?? '').replace(/[  ]/g, ' ')
  unmount()
  return value
}

const expedition = (overrides: Partial<ReportExpeditionMetadata> = {}): ReportExpeditionMetadata => ({
  site: { kind: 'public', type: 'bunker', name: 'Bunker effondré', tier: 2, coordinates: { x: 42, y: 57 } },
  event: { id: 'evt.bunker.01', title: 'La porte qui respire', text: 'La porte souffle.' },
  choice: { id: 'careful', stance: 'careful', label: 'Passer par la gaine', by: 'timeout' },
  outcome: { id: 'crawl', text: 'La gaine débouche sur une réserve.' },
  resources_found: { ...zero, plastic: 900 },
  resources_left_behind: { ...zero, plastic: 420 },
  losses: [ { code: TroopCode.EXPLORER, count: 2 } ],
  recruits: [],
  fragments: [ { id: 'frag.before.1', title: 'Bienvenue sur le Campus Ostrel-3', arc: 'before' } ],
  duplicate_fragments: 0,
  revealed_site: null,
  skirmish: null,
  relic: null,
  wreckage_seen: null,
  coefficients_revealed: true,
  revealed_cells: 0,
  delay_minutes: 0,
  site_depleted: false,
  return_movement_id: 'm2',
  note: null,
  ...overrides,
})

const report = (metadata: ReportExpeditionMetadata, overrides: Partial<Report> = {}) => ({
  id: 'r1',
  type: ReportType.EXPEDITION,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 42, y: 57 },
  was_read: true,
  troops: [ { code: TroopCode.EXPLORER, count: 4 } ],
  resources: { ...zero, plastic: 480 },
  remaining_resources: { ...zero, plastic: 420 },
  expedition: metadata,
  ...overrides,
} as unknown as Report)

const view = (metadata: ReportExpeditionMetadata, overrides: Partial<Report> = {}) =>
  expeditionView(report(metadata, overrides), { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }) as ReportViewModel

const skirmish = (winner: 'attacker' | 'defender' | 'draw'): ReportExpeditionMetadata['skirmish'] => ({
  winner,
  guardians: [ { code: TroopCode.LEGIONNAIRE, count: 6 } ],
  rounds_played: 1,
  round_summaries: [ { round: 1, attacker_attack_pool: 120, defender_attack_pool: 80, attacker_losses: [ { code: TroopCode.EXPLORER, count: 1 } ], defender_losses: [] } ],
} as unknown as ReportExpeditionMetadata['skirmish'])

describe('expedition report view (slice 075 §3.5)', () => {
  it('leads with the site and the summary, then the choice, the loot, the losses and the scene', () => {
    const model = view(expedition())
    expect(text(model.headline)).toBe('Expédition — Bunker effondré : 1 fragment trouvé')
    expect(model.tone).toBe('success')
    expect(Object.fromEntries(model.facts.map(fact => [ fact.label, text(fact.value) ]))).toEqual({
      'Choix': 'Passer par la gaine (Prudence, par défaut)',
      'Rapporté': '480 plastique',
      'Laissé sur place': '420 plastique',
      'Pertes': '2',
    })
    expect(model.actions).toEqual([ { label: 'Voir dans le Journal', to: '/journal', search: { fragment: 'frag.before.1' } } ])

    render(<>{model.details}</>)
    expect(screen.getByText('La porte qui respire')).toBeInTheDocument()
    expect(screen.getByText('La gaine débouche sur une réserve.')).toBeInTheDocument()
    expect(document.body).toHaveTextContent(/Vos troupes ont dû laisser 420 plastique sur place/)
    expect(screen.getByRole('list', { name: 'Pertes' })).toHaveTextContent('× 2')
    expect(screen.getByText('« Bienvenue sur le Campus Ostrel-3 »')).toBeInTheDocument()
  })

  it.each([
    [ { relic: { code: 'ostrel_prism', name: 'Le Prisme', result: 'claimed' } }, {}, 'relique exhumée', 'success' ],
    [ { relic: { code: 'ostrel_prism', name: 'Le Prisme', result: 'blocked' }, fragments: [] }, { resources: zero }, 'relique trouvée, impossible à porter', 'neutral' ],
    [ { fragments: [ { id: 'a', title: 'A', arc: 'before' }, { id: 'b', title: 'B', arc: 'before' } ] }, {}, '2 fragments trouvés', 'success' ],
    [ { fragments: [] }, {}, 'butin rapporté', 'success' ],
    [ { fragments: [], recruits: [ { code: TroopCode.EXPLORER, count: 3 } ] }, { resources: zero }, '3 recrues', 'success' ],
    [ { fragments: [], skirmish: skirmish('defender') }, { resources: zero }, 'vos troupes ont été repoussées', 'failure' ],
    [ { fragments: [] }, { resources: zero }, '2 pertes', 'neutral' ],
    [ { fragments: [], losses: [ { code: TroopCode.EXPLORER, count: 4 } ] }, { resources: zero }, '4 pertes', 'failure' ],
    [ { fragments: [], losses: [] }, { resources: zero }, 'rien trouvé', 'neutral' ],
  ] as [ Partial<ReportExpeditionMetadata>, Partial<Report>, string, string ][])('summarises %o as « %s »', (overrides, reportOverrides, summary, tone) => {
    const model = view(expedition(overrides), reportOverrides)
    expect(text(model.headline)).toBe(`Expédition — Bunker effondré : ${summary}`)
    expect(model.tone).toBe(tone)
  })

  it('words a find without a site on the cell, with a new lead', () => {
    const model = view(expedition({ site: null, event: null, choice: null, fragments: [], revealed_site: { name: 'Silo', coordinates: { x: 5, y: 6 } } } as never))
    expect(text(model.headline)).toBe('Trouvaille en (42, 57) : butin rapporté')
    expect(text(model.facts.find(fact => fact.label === 'Nouvelle piste')?.value)).toBe('Silo (5, 6)')
    expect(model.actions).toEqual([])
    expect(expeditionView(report(expedition(), { expedition: undefined }), { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 })).toBeNull()
  })

  it('folds the skirmish rounds in the report, not in the expedition dialog', () => {
    render(<>{view(expedition({ skirmish: skirmish('attacker') })).details}</>)
    const fold = screen.getByText('Déroulé de l\'escarmouche').closest('details') as HTMLDetailsElement
    expect(fold.open).toBe(false)
    expect(screen.getByText('Gardiens : 6 Légionnaire')).toBeInTheDocument()
    cleanup()

    render(<ExpeditionOutcome expedition={expedition({ skirmish: skirmish('draw') })} carried={zero} />)
    expect(screen.queryByText('Déroulé de l\'escarmouche')).toBeNull()
    expect(screen.getByRole('table')).toBeInTheDocument()
  })
})
