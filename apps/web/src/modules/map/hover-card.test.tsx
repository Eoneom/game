import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FactionCode, Feature, Terrain, type WorldMarkerCity } from '@eoneom/api-client'

import { MapHoverCard } from '#map/hover-card'
import { worldEventView } from '#world-event/fixtures'
import { regionEventsAt } from '#world-event/hooks'
import { approachingEventsAt } from '#world-event/drift'

afterEach(cleanup)

describe('map hover card (slice 055)', () => {
  const renderCard = (explored: React.ComponentProps<typeof MapHoverCard>['explored']) => render(
    <MapHoverCard
      target={{ kind: 'cell', coordinates: { x: 120, y: 64 } }}
      anchor={{ x: 10, y: 10 }}
      stage={{ width: 900, height: 600 }}
      terrain={{ terrain: Terrain.HILLS, altitude: 150, features: [ Feature.RIVER, Feature.BRIDGE ] }}
      explored={explored}
      intel={undefined}
      now={0}
    />
  )

  it('shows the terrain, the altitude band and the features', () => {
    renderCard(undefined)
    const card = screen.getByRole('tooltip')
    expect(card).toHaveTextContent('(120, 64)')
    expect(card).toHaveTextContent('Collines')
    expect(card).toHaveTextContent('Altitude : Moyenne · Rivière, Pont')
    expect(card).toHaveTextContent('Coefficients inconnus')
    expect(card).toHaveTextContent('En vue')
  })

  it('adds the four coefficients once the cell is explored', () => {
    renderCard({ plastic: 1.1, mushroom: 0.9, solar: 1.42, water: 1.4 })
    const coefficients = screen.getByLabelText('Coefficients : plastique, champignon, eau, solaire')
    expect(coefficients).toHaveTextContent('×1,10 · ×0,90 · ×1,40 · ☼ ×1,42')
    // Resource icons, not glyphs (slice 067); the sun stays for solar.
    expect(coefficients.querySelectorAll('svg')).toHaveLength(3)
  })

  it('lists the improvements of a terraformed cell with its effective coefficients (slice 060)', () => {
    renderCard({ plastic: 1, mushroom: 0.77, solar: 1, water: 1.3, improvement: { plastic: 0, mushroom: 0.2, water: 0.3, solar: 0 } })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Aménagé : Champignon +0,2, Eau pure +0,3')
    expect(screen.getByLabelText('Coefficients : plastique, champignon, eau, solaire')).toHaveTextContent('×0,77')
  })

  it('shows no improvement line on a cell never terraformed', () => {
    renderCard({ plastic: 1, mushroom: 1, solar: 1, water: 1 })
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('Aménagé')
  })
})

describe('map hover card under the fog (slice 064)', () => {
  const base = {
    anchor: { x: 10, y: 10 },
    stage: { width: 900, height: 600 },
    intel: undefined,
    now: Date.UTC(2026, 11, 3),
  }

  it('hides the terrain of an Inconnu cell', () => {
    render(<MapHoverCard {...base} target={{ kind: 'cell', coordinates: { x: 3, y: 4 } }} terrain={undefined} explored={undefined} state="unknown" />)
    const card = screen.getByRole('tooltip')
    expect(card).toHaveTextContent('Case inconnue')
    expect(card).not.toHaveTextContent('Coefficients')
  })

  it('says a known cell is out of sight', () => {
    render(<MapHoverCard {...base} target={{ kind: 'cell', coordinates: { x: 3, y: 4 } }} terrain={{ terrain: Terrain.PLAIN, altitude: 90, features: [] }} explored={{ plastic: 1, mushroom: 1, solar: 1, water: 1 }} state="mapped" />)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Cartographiée : hors de vue')
  })
})

describe('map hover card territory line (slice 065)', () => {
  const base = {
    anchor: { x: 10, y: 10 },
    stage: { width: 900, height: 600 },
    intel: undefined,
    now: Date.UTC(2026, 11, 3),
    target: { kind: 'cell' as const, coordinates: { x: 3, y: 4 } },
    terrain: { terrain: Terrain.PLAIN, altitude: 90, features: [] },
    explored: undefined,
  }

  it('names the owner of a claimed cell, says « Votre territoire » on own land, nothing on free land', () => {
    const { rerender } = render(<MapHoverCard {...base} territory={{ name: 'Bob', alliance_tag: 'TAG', relation: 'enemy' }} />)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Territoire de [TAG] Bob')
    rerender(<MapHoverCard {...base} territory={{ name: 'Moi', alliance_tag: null, relation: 'mine' }} />)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Votre territoire')
    rerender(<MapHoverCard {...base} territory={null} />)
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('erritoire')
  })

  it('keeps the line on an Inconnu cell the server shows as claimed', () => {
    render(<MapHoverCard {...base} terrain={undefined} state="unknown" territory={{ name: 'Harrow', alliance_tag: 'SYS', relation: 'system' }} />)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Territoire de Harrow')
  })
})

describe('map hover card on occupied places (slice 070 §11)', () => {
  const city = (overrides: Partial<WorldMarkerCity>): WorldMarkerCity => ({
    id: 'c9',
    name: 'Cendrelune',
    player_id: 'p-owner',
    owner_name: 'Owner',
    faction_code: FactionCode.THE_CONFEDERATION,
    alliance_tag: null,
    relation: 'faction',
    seen_at: null,
    stale: false,
    size: 2,
    coordinates: { x: 10, y: 12 },
    ...overrides,
  })
  const renderMarker = (marker: WorldMarkerCity, now: number) => render(
    <MapHoverCard
      target={{
        kind: 'marker',
        coordinates: marker.coordinates,
        marker: { kind: 'city', key: 'city-c9', marker, relation: marker.relation, coordinates: marker.coordinates, center: { x: 0, y: 0 }, radius: 8, current: false, stale: false },
      }}
      anchor={{ x: 10, y: 10 }}
      stage={{ width: 900, height: 600 }}
      terrain={undefined}
      explored={undefined}
      intel={undefined}
      now={now}
    />
  )

  it('names the occupier', () => {
    renderMarker(city({ occupation: { occupier_id: 'p-occ', occupier_name: 'Occupier', relation: 'enemy' } }), 0)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Occupée par Occupier')
  })

  it('shows the répit until its end only', () => {
    const until = new Date('2026-12-04T09:05:00').getTime()
    renderMarker(city({ occupation_immune_until: until }), until - 60_000)
    expect(screen.getByRole('tooltip')).toHaveTextContent('En répit jusqu\'à 09:05')
    cleanup()
    renderMarker(city({ occupation_immune_until: until }), until + 1)
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('En répit')
  })
})

describe('map hover card over a drifting cloud (slice 071)', () => {
  const HOUR = 3_600_000
  const now = new Date(2026, 11, 3, 12, 0).getTime()
  // Eastwards along y = 100 from (90, 100) at 4 cells per hour, started an hour ago, for 6 h.
  const storm = worldEventView({
    starts_at: now - HOUR,
    ends_at: now + 5 * HOUR,
    region: { center: { x: 90, y: 100 }, radius: 6, drift: { heading: 90, cells_per_hour: 4 }, current_center: { x: 94, y: 100 } },
  })
  const renderCard = (cell: { x: number, y: number }) => render(
    <MapHoverCard
      target={{ kind: 'cell', coordinates: cell }}
      anchor={{ x: 10, y: 10 }}
      stage={{ width: 900, height: 600 }}
      terrain={{ terrain: Terrain.PLAIN, altitude: 100, features: [] }}
      explored={undefined}
      intel={undefined}
      events={regionEventsAt([ storm ], cell, now)}
      approachingEvents={approachingEventsAt([ storm ], cell, now)}
      now={now}
    />
  )

  it('tells where the cloud goes and when it leaves a covered cell', () => {
    renderCard({ x: 94, y: 100 })
    const card = screen.getByRole('tooltip')
    expect(card).toHaveTextContent('Se déplace vers l\'est · 4 cases/h')
    expect(card).toHaveTextContent(/Quitte cette case vers \d\d:\d\d/)
  })

  it('tells when the cloud reaches a cell ahead on its track, and nothing off the track', () => {
    renderCard({ x: 108, y: 100 })
    expect(screen.getByRole('tooltip')).toHaveTextContent(/Tempête radioactive — Atteint cette case vers \d\d:\d\d/)
    cleanup()
    renderCard({ x: 108, y: 140 })
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('Atteint')
  })
})

describe('map hover card over an Embellie and a Trouée (slice 076)', () => {
  const HOUR = 3_600_000
  const now = new Date(2026, 11, 9, 12, 0).getTime()
  const card = (events: ReturnType<typeof worldEventView>[], cell: { x: number, y: number }) => render(
    <MapHoverCard
      target={{ kind: 'cell', coordinates: cell }}
      anchor={{ x: 10, y: 10 }}
      stage={{ width: 900, height: 600 }}
      terrain={{ terrain: Terrain.PLAIN, altitude: 100, features: [] }}
      explored={undefined}
      intel={undefined}
      events={regionEventsAt(events, cell, now)}
      now={now}
    />
  )

  it('lists every effect of an Embellie with its time left', () => {
    card([ worldEventView({ code: 'clear_sky', starts_at: now - HOUR, ends_at: now + 4 * HOUR, effects: { polarity: 'favourable', resource_multipliers: { plasma: 1.4 }, solar_multiplier: 1.5 } }) ], { x: 42, y: 57 })
    expect(screen.getByRole('tooltip').textContent?.replace(/\u00a0/g, ' ')).toContain('Ciel dégagé — plasma +40 %, énergie solaire +50 % — encore 4 h 00')
  })

  it('names the Trouée over a cell and who opened it', () => {
    const storm = worldEventView({
      starts_at: now - HOUR,
      ends_at: now + 4 * HOUR,
      clearings: [ { id: 'k', center: { x: 42, y: 57 }, radius: 1, starts_at: now - HOUR, ends_at: new Date(2026, 11, 9, 16, 40).getTime(), player_name: 'Joueur', alliance_tag: 'TAG', mine: false } ],
    })
    card([ storm ], { x: 42, y: 58 })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Trouée — ouverte par Joueur [TAG] · jusqu\'à 16:40')
    cleanup()
    card([ storm ], { x: 44, y: 57 })
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('Trouée')
  })
})
