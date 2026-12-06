import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReportType, TroopCode } from '@eoneom/api-client'

/** Each report kind has its own view, tested on its own: here each one is a stub naming itself. */
const { stub } = vi.hoisted(() => ({ stub: (name: string) => () => name }))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
  useRouterState: () => '/',
}))
vi.mock('#communication/report/spy-details', () => ({ SpyReportDetails: stub('espionnage'), SpyDetectedReportDetails: stub('espion repéré') }))
vi.mock('#communication/report/expedition-details', () => ({ ExpeditionReportDetails: stub('expédition') }))
vi.mock('#communication/report/relic-details', async importOriginal => ({
  ...await importOriginal<typeof import('#communication/report/relic-details')>(),
  RelicReportDetails: stub('relique'),
}))
vi.mock('#communication/report/world-event-details', () => ({ WorldEventReportDetails: stub('événement'), CaravanReportDetails: stub('caravane') }))
vi.mock('#communication/report/guild-details', () => ({ GuildReportDetails: stub('guilde') }))
vi.mock('#territory/report-details', () => ({ TerritoryPassageReportDetails: stub('passage') }))
vi.mock('#territory/post-report-details', () => ({ TerritoryPostReportDetails: stub('poste') }))
vi.mock('#communication/report/interception-details', () => ({ InterceptionReportDetails: stub('interception') }))
vi.mock('#communication/report/occupation-details', async importOriginal => ({
  ...await importOriginal<typeof import('#communication/report/occupation-details')>(),
  OccupationReportDetails: stub('occupation'),
  OccupationSabotageReportDetails: stub('sabotage'),
}))
vi.mock('#communication/report/map-details', async importOriginal => ({
  ...await importOriginal<typeof import('#communication/report/map-details')>(),
  ContactReportDetails: stub('contact'),
}))
vi.mock('#communication/report/wreckage', async importOriginal => ({
  ...await importOriginal<typeof import('#communication/report/wreckage')>(),
  CollectReportDetails: stub('récupération'),
}))
vi.mock('#terraform/report-details', () => ({ TerraformReportDetails: stub('aménagement') }))

import { ReportDetails } from './details'
import type { Report } from '#types'

const NONE = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const report = (type: ReportType, overrides: Record<string, unknown> = {}): Report => ({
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

afterEach(cleanup)

describe('report details dispatch', () => {
  it.each([
    [ ReportType.SPY, 'spy', 'espionnage' ],
    [ ReportType.SPY_DETECTED, 'spy_detected', 'espion repéré' ],
    [ ReportType.EXPEDITION, 'expedition', 'expédition' ],
    [ ReportType.RELIC, 'relic', 'relique' ],
    [ ReportType.WORLD_EVENT, 'world_event', 'événement' ],
    [ ReportType.GUILD, 'guild', 'guilde' ],
    [ ReportType.CARAVAN, 'caravan', 'caravane' ],
    [ ReportType.TERRITORY_PASSAGE, 'territory_passage', 'passage' ],
    [ ReportType.TERRITORY_POST, 'territory_post', 'poste' ],
    [ ReportType.INTERCEPTION, 'interception', 'interception' ],
    [ ReportType.OCCUPATION, 'occupation', 'occupation' ],
    [ ReportType.OCCUPATION_SABOTAGE, 'occupation_sabotage', 'sabotage' ],
    [ ReportType.CONTACT, 'contact', 'contact' ],
  ])('shows a %s report with its own view when it carries its metadata', (type, field, view) => {
    render(<ReportDetails report={report(type, { [field]: {} })} />)

    expect(screen.getByText(view)).toBeInTheDocument()
  })

  it.each([ ReportType.COLLECT, ReportType.TERRAFORM ])('shows a %s report with its own view', type => {
    render(<ReportDetails report={report(type)} />)

    expect(screen.getByText(type === ReportType.COLLECT ? 'récupération' : 'aménagement')).toBeInTheDocument()
  })

  it('falls back to the generic view of a report missing its metadata', () => {
    render(<ReportDetails report={report(ReportType.SPY)} />)

    expect(screen.queryByText('espionnage')).toBeNull()
  })
})
