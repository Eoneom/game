import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { MovementCapacityReadout } from './index'

describe('MovementCapacityReadout', () => {
  it('shows movements used against the limit', () => {
    render(<MovementCapacityReadout used={3} limit={7} />)

    expect(screen.getByText(/Mouvements/)).toHaveTextContent('Mouvements 3 / 7')
  })

  it('highlights a full movement cap', () => {
    render(<MovementCapacityReadout used={5} limit={5} />)

    expect(screen.getByText(/Mouvements/)).toHaveClass('text-danger')
  })

  it('says how many slots the reconnaissances hold (slice 064)', () => {
    render(<MovementCapacityReadout used={4} limit={7} posts={2} />)

    expect(screen.getByText(/Mouvements/)).toHaveTextContent('Mouvements 4 / 7 dont 2 en reconnaissance')
  })
})
