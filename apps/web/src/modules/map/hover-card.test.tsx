import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Feature, Terrain } from '@eoneom/api-client'

import { MapHoverCard } from '#map/hover-card'

afterEach(cleanup)

describe('map hover card (slice 055)', () => {
  const renderCard = (explored: { plastic: number; mushroom: number; solar: number; water: number } | undefined) => render(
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
    expect(card).toHaveTextContent('Inexplorée')
  })

  it('adds the four coefficients once the cell is explored', () => {
    renderCard({ plastic: 1.1, mushroom: 0.9, solar: 1.42, water: 1.4 })
    expect(screen.getByLabelText('Coefficients : plastique, champignon, eau, solaire')).toHaveTextContent('×1,10 · ◍ ×0,90 · ≋ ×1,40 · ☼ ×1,42')
  })
})
