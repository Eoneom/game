import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ReportType, TroopCode, type ReportExpeditionMetadata } from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

import { ExpeditionReportDetails, formatExpeditionResources } from '#communication/report/expedition-details'
import type { Report } from '#types'

const zero = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const expedition: ReportExpeditionMetadata = {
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
}

const report = {
  id: 'r1',
  type: ReportType.EXPEDITION,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 42, y: 57 },
  was_read: true,
  troops: [ { code: TroopCode.EXPLORER, count: 2 } ],
  resources: { ...zero, plastic: 480 },
  remaining_resources: { ...zero, plastic: 420 },
  expedition,
} as unknown as Report

describe('ExpeditionReportDetails (slice 049)', () => {
  it('shows the scene, the default choice, loot carried and left, losses and fragments', () => {
    render(<ExpeditionReportDetails report={report} expedition={expedition} />)
    expect(screen.getByRole('heading', { name: 'Rapport d\'expédition — Bunker effondré' })).toBeInTheDocument()
    expect(screen.getByText('Choix : Passer par la gaine (Prudence, par défaut)')).toBeInTheDocument()
    expect(screen.getByText('La gaine débouche sur une réserve.')).toBeInTheDocument()
    expect(screen.getByText(/Vos troupes ont dû laisser 420 plastique sur place/)).toBeInTheDocument()
    expect(screen.getByText('Pertes')).toBeInTheDocument()
    expect(screen.getByText('« Bienvenue sur le Campus Ostrel-3 »')).toBeInTheDocument()
  })

  it('formats non-zero resources only', () => {
    expect(formatExpeditionResources({ plastic: 0, mushroom: 12, plasma: 0, water: 30 })).toBe('12 champignon, 30 eau pure')
  })
})
