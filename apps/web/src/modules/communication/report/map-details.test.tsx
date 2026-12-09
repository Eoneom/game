import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FactionCode, ReportType } from '@eoneom/api-client'

import { Report } from '#types'
import { EMPTY_DIRECTORY } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import { ReportMapSection, contactView, reportMapLines } from '#communication/report/map-details'

vi.mock('#player/link', () => ({ PlayerLink: ({ name }: { name: string }) => <span>{name}</span> }))

const map: NonNullable<Report['map']> = {
  cells_revealed: 37,
  path_cells: 6,
  radius: 2,
  outcome: 'reconnaissance',
  sites_found: [ { site_id: 's1', type: 'ruin', name: 'Tour effondrée', x: 12, y: 9 } ],
  contacts: [ { player_id: 'p2', name: '[ABC] Vesna', faction_code: FactionCode.THE_ASH_LITURGY, kind: 'city', x: 14, y: 9 } ],
}

describe('report map block (slice 064)', () => {
  it('counts the mapped cells and says whether the scouts stay', () => {
    expect(reportMapLines(map)).toEqual([
      '37 cases cartographiées (6 cases de trajet, rayon 2).',
      'Vos éclaireurs restent sur place en reconnaissance.',
    ])
    expect(reportMapLines({ ...map, cells_revealed: 0, outcome: 'return' })).toEqual([
      'Rien de neuf : ces terres étaient déjà sur votre carte.',
      'Vos éclaireurs reprennent la route du retour.',
    ])
  })

  it('lists the sites found and the first contacts', () => {
    render(<ReportMapSection map={map} />)
    expect(screen.getByText('Sites repérés')).toBeTruthy()
    expect(screen.getByText(/Tour effondrée/)).toBeTruthy()
    expect(screen.getByText('[ABC] Vesna')).toBeTruthy()
    expect(screen.getByText('(12, 9)')).toBeTruthy()
  })

  it('describes a first contact (slice 075)', () => {
    const report = { type: ReportType.CONTACT, contact: {
      other_player_id: 'p2',
      other_name: 'Voisine',
      coordinates: { x: 3, y: 4 },
      kind: 'outpost',
      faction_code: FactionCode.THE_ASH_LITURGY,
    } } as Report
    const model = contactView(report, { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }) as ReportViewModel
    render(<>{model.headline}{model.facts.map(fact => <span key={fact.label}>{fact.value}</span>)}</>)
    expect(document.body).toHaveTextContent(/^Premier contact : Voisine \(Liturgie des cendres\)un avant-poste en \(3, 4\)$/)
    expect(model.tone).toBe('neutral')
    expect(contactView({ type: ReportType.CONTACT } as Report, { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 })).toBeNull()
  })
})
