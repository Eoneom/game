import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Terrain, TroopCode, type TroopPost } from '@eoneom/api-client'

import { ReconnaissanceRow, timeLeftLabel } from '#movement/reconnaissance/row'

afterEach(cleanup)

const NOW = 1_000_000_000
const post: TroopPost = {
  id: 'post-1',
  kind: 'reconnaissance',
  stance: 'hold',
  coordinates: { x: 12, y: 40 },
  troops: [ { code: TroopCode.EXPLORER, count: 3 } ],
  arrived_at: NOW - 3_600_000,
  expires_at: NOW + 17.5 * 3_600_000,
  site: null,
  vision_radius: 1,
}

describe('reconnaissance row (slice 064)', () => {
  it('counts down to the return', () => {
    expect(timeLeftLabel(NOW + 17.5 * 3_600_000, NOW)).toBe('Rentre seule dans 17 h')
    expect(timeLeftLabel(NOW + 25 * 60_000, NOW)).toBe('Rentre seule dans 25 min')
    expect(timeLeftLabel(NOW + 10_000, NOW)).toBe('Rentre seule d\'un instant à l\'autre')
  })

  it('shows the cell, the troops and the three orders, « Rentrer » behind a confirmation', () => {
    const onAdvance = vi.fn()
    const onReturn = vi.fn()
    const onExtend = vi.fn()
    render(
      <ReconnaissanceRow
        post={post}
        terrain={{ terrain: Terrain.HILLS, altitude: 140, features: [] }}
        now={NOW}
        pending={false}
        onAdvance={onAdvance}
        onReturn={onReturn}
        onExtend={onExtend}
      />
    )
    expect(screen.getByText(/Collines/)).toHaveTextContent('(12, 40) · Collines')
    expect(screen.getByText('Rentre seule dans 17 h')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Avancer vers…' }))
    expect(onAdvance).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Prolonger' }))
    expect(onExtend).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Rentrer' }))
    expect(onReturn).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/ }))
    expect(onReturn).toHaveBeenCalled()
  })
})
