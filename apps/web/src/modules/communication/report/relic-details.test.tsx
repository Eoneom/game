import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ReportType, type ReportRelicMetadata } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

import { battleRelicLines, relicView, relicReportLines } from '#communication/report/relic-details'
import { EMPTY_DIRECTORY } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'

/** The text of report lines, now React nodes (slice 067). */
const textOf = (nodes: React.ReactNode[]): string[] => nodes.map(node => {
  const { container, unmount } = render(<>{node}</>)
  const text = container.textContent ?? ''
  unmount()
  return text
})

const city = { id: 'c1', name: 'Cendrelune', coordinates: { x: 10, y: 12 } }
const base: ReportRelicMetadata = {
  event: 'stolen',
  relic: { code: 'ostrel_prism', name: 'Le Prisme Ostrel' },
  copy_index: 2,
  city,
  theft: { role: 'victim', battle_report_id: 'b1', p_theft: 0.57, roll: 0.31, no_refuge: true },
}

describe('relic reports (slice 050)', () => {
  it('tells a theft from the victim side, with the odds and the battle report (slice 075)', () => {
    const report = { id: 'r1', type: ReportType.RELIC, relic: base } as unknown as Report
    const model = relicView(report, { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }) as ReportViewModel
    expect(textOf([ model.headline ])).toEqual([ 'Le Prisme Ostrel vous a été volée à la chute de Cendrelune (10, 12).' ])
    expect(model.tone).toBe('failure')
    expect(model.facts).toEqual([ { label: 'Exemplaire', value: '2/3' } ])
    expect(model.actions).toEqual([
      { label: 'Voir le rapport de bataille', to: '/inbox/report', search: { report_id: 'b1' } },
      { label: 'Voir dans le Journal', to: '/journal', search: { tab: 'relics' } },
    ])
    render(<>{model.details}</>)
    expect(screen.getByText('Plus aucun refuge : aucune autre ville ne pouvait l\'accueillir.')).toBeInTheDocument()
    expect(screen.getByText('Risque de vol : 57 % · tirage : 31 %.')).toBeInTheDocument()
  })

  it.each([
    [ { event: 'stolen', theft: { role: 'thief', battle_report_id: null, p_theft: 0.5, roll: 0.2 } }, 'success' ],
    [ { event: 'rebuilt', theft: undefined }, 'success' ],
    [ { event: 'dispersed', theft: undefined }, 'failure' ],
    [ { event: 'awakened', theft: undefined }, 'neutral' ],
  ] as [ Partial<ReportRelicMetadata>, string ][])('colours %o as %s', (overrides, tone) => {
    const relic = { ...base, ...overrides } as ReportRelicMetadata
    const model = relicView({ id: 'r1', type: ReportType.RELIC, relic } as unknown as Report, { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }) as ReportViewModel
    expect(model.tone).toBe(tone)
    expect(relicView({ id: 'r1', type: ReportType.RELIC } as unknown as Report, { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 })).toBeNull()
  })

  it('words every event', () => {
    expect(textOf(relicReportLines({ ...base, event: 'rebuilt', theft: undefined }))).toEqual([ 'Le Prisme Ostrel a été reconstituée à Cendrelune (10, 12).' ])
    expect(textOf(relicReportLines({ ...base, event: 'dispersed', theft: undefined, reason: 'rebuild_city_captured' }))[1])
      .toBe('La ville de la reconstitution est tombée : le travail est perdu.')
    expect(textOf(relicReportLines({ ...base, event: 'power_revealed', theft: undefined, by: 'study', power: { id: 'prism.resonance', name: 'Résonance' } })))
      .toEqual([ 'Un pouvoir de Le Prisme Ostrel s\'est révélé au terme d\'une étude : « Résonance ».' ])
    expect(textOf(relicReportLines({ ...base, event: 'world_effect', theft: undefined, power: { id: 'heart.swarm', name: 'Essaimage' }, effects: { sites_spawned: 3 } })))
      .toEqual([ '« Essaimage » de Le Prisme Ostrel a agi.', '3 sites d\'intérêt sont apparus non loin.' ])
  })

  it('lists the relics of a captured city in the battle report', () => {
    expect(battleRelicLines([
      { code: 'ostrel_prism', name: 'Le Prisme Ostrel', result: 'stolen', p_theft: 0.57, roll: 0.31 },
      { code: 'mother_compass', name: 'La Boussole-Mère', result: 'dispersed', p_theft: 0, roll: 0 },
    ])).toEqual([
      'Le Prisme Ostrel : volée (risque 57 %, tirage 31 %)',
      'La Boussole-Mère : perdue dans les ruines',
    ])
    expect(battleRelicLines(undefined)).toEqual([])
  })
})
