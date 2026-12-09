import React from 'react'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { caravanReportLines, worldEventReportLines } from '#communication/report/world-event-details'

/** The text of report lines, now React nodes (slice 067). */
const textOf = (nodes: React.ReactNode[]): string[] => nodes.map(node => {
  const { container, unmount } = render(<>{node}</>)
  const text = container.textContent ?? ''
  unmount()
  return text
})

describe('world event and caravan reports (slice 053)', () => {
  it('summarises a horde for its participant, rewards included', () => {
    const lines = textOf(worldEventReportLines({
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
      rewards: [ { label: 'Palier Argent', resources: { plastic: 4000, mushroom: 3000, plasma: 40, water: 8 } } ],
    }))
    expect(lines[0]).toBe('Vagues tenues : 5 · vagues perdues : 1.')
    expect(lines[1]).toContain('rang 3')
    expect(lines[2]).toContain('palier Argent')
    expect(lines[3]).toMatch(/^Palier Argent : .* à récupérer dans « Objectifs »\.$/)
  })

  it('lists the touched locations of an environmental notice', () => {
    const lines = textOf(worldEventReportLines({
      world_event_id: 'e',
      kind: 'environment',
      code: 'radioactive_storm',
      region: { center: { x: 42, y: 57 }, radius: 6 },
      ends_at: 0,
      locations: [ { name: 'Aube', coordinates: { x: 40, y: 55 } } ],
    }))
    expect(lines[0]).toBe('Tempête radioactive s\'abat sur vos emplacements, autour de (42, 57) (rayon 6).')
    expect(lines[1]).toBe('Aube (40, 55)')
  })

  it('lists every settlement on a drifting cloud\'s track with its window (slice 071)', () => {
    const at = (hour: number, minute: number) => new Date(2026, 11, 3, hour, minute).getTime()
    const lines = textOf(worldEventReportLines({
      world_event_id: 'e',
      kind: 'environment',
      code: 'radioactive_storm',
      region: { center: { x: 2, y: 30 }, radius: 13 },
      ends_at: at(23, 0),
      heading: 45,
      locations: [
        { name: 'Aube', coordinates: { x: 12, y: 40 }, from: at(14, 20), to: at(19, 5) },
        { name: null, coordinates: { x: 18, y: 44 }, from: at(16, 10), to: at(20, 30) },
      ],
    }, at(11, 0)))
    expect(lines[0]).toBe('Une tempête radioactive dérive vers le nord-est et passera sur vos emplacements :')
    expect(lines[1]).toBe('Aube (12, 40) de 14:20 à 19:05')
    expect(lines[2]).toBe('Avant-poste (18, 44) de 16:10 à 20:30')
  })

  it('writes the caravan receipt, unsold lots and a late arrival', () => {
    expect(textOf(caravanReportLines({ world_event_id: 'e', resource: 'plastic' as never, lots_sold: 10, price: 15, water: 150, unsold_lots: 5 }))).toEqual([
      '10 lots vendus à 15 eau pure pièce : 150 eau pure.',
      '5 lots invendus repartent avec vos transporteurs.',
    ])
    expect(textOf(caravanReportLines({ world_event_id: null, resource: 'plastic' as never, lots_sold: 0, price: 0, water: 0, unsold_lots: 5 })))
      .toEqual([ 'La caravane était repartie. Tout repart avec vos transporteurs.' ])
  })
})

describe('favourable weather and Trouée reports (slice 076)', () => {
  const at = (hour: number, minute: number) => new Date(2026, 12 - 1, 9, hour, minute).getTime()

  it('opens a drifting Embellie with its own words', () => {
    const report = (code: 'fertile_rain' | 'clear_sky' | 'tailwind') => textOf(worldEventReportLines({
      world_event_id: 'e',
      kind: 'environment',
      code,
      region: { center: { x: 2, y: 30 }, radius: 13 },
      ends_at: at(23, 0),
      heading: 90,
      locations: [ { name: 'Aube', coordinates: { x: 12, y: 40 }, from: at(14, 20), to: at(19, 5) } ],
    }, at(11, 0)))[0]
    expect(report('fertile_rain')).toBe('Une pluie fertile dérive vers l\'est et passera sur vos emplacements :')
    expect(report('clear_sky')).toBe('Une éclaircie dérive vers l\'est et passera au-dessus de vos emplacements :')
    expect(report('tailwind')).toBe('Un vent porteur souffle vers l\'est et passera sur vos emplacements :')
  })

  it('tells who seeded the cloud over a settlement, and until when', () => {
    const lines = textOf(worldEventReportLines({
      world_event_id: 'e',
      kind: 'clearing',
      code: 'radioactive_storm',
      by_player_name: 'Joueur Allié',
      target: { kind: 'city', name: 'Aube', coordinates: { x: 12, y: 40 } },
      radius: 2,
      starts_at: at(14, 0),
      ends_at: at(16, 40),
    }, at(14, 0)))
    expect(lines).toEqual([ 'Joueur Allié a ensemencé la tempête radioactive au-dessus de Aube (12, 40) : trouée de rayon 2 de 14:00 à 16:40.' ])
  })
})
