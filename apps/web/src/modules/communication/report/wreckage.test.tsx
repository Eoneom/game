import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { TroopCode } from '@eoneom/api-client'

import {
  battleWreckageLines,
  collectCapacity,
  explorationWreckageLine,
  spyWreckageLine,
} from '#communication/report/wreckage'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

afterEach(cleanup)

/** Text of a line (React nodes since 067); French number grouping uses a narrow no-break space. */
const plain = (node: React.ReactNode): string | null => {
  if (node === null || node === undefined) return null
  const { container, unmount } = render(<>{node}</>)
  const text = (container.textContent ?? '').replace(/\u202f/g, ' ')
  unmount()
  return text
}

const NONE = { plastic: 0, mushroom: 0, plasma: 0 }
const resources = (plastic: number, mushroom: number, plasma: number) => ({ plastic, mushroom, plasma, water: 0 })

describe('battle report wreckage lines (slice 048)', () => {
  it('shows the haul and the overflow to the winner, what is left to everyone', () => {
    const lines = battleWreckageLines({
      created: { plastic: 37_500, mushroom: 18_750, plasma: 600 },
      hauled: { plastic: 10_000, mushroom: 0, plasma: 600 },
      hauled_to: 'location',
      returned_overflow: { plastic: 2_000, mushroom: 0, plasma: 0 },
      left: { plastic: 27_500, mushroom: 18_750, plasma: 0 },
    }, { x: 4, y: 5 })

    expect(plain(lines.created)).toBe('Épaves laissées par la bataille : 37 500 plastique, 18 750 champignon, 600 plasma')
    expect(plain(lines.hauled)).toBe('Vos transporteurs ont récupéré 10 000 plastique, 600 plasma')
    expect(plain(lines.overflow)).toBe('Entrepôts pleins : 2 000 plastique laissés sur place')
    expect(plain(lines.left)).toBe('Restent sur la case (4, 5) : 27 500 plastique, 18 750 champignon')
  })

  it('gives the loser no haul line and says when the cell is empty', () => {
    const lines = battleWreckageLines({ created: { plastic: 100, mushroom: 0, plasma: 0 }, hauled: NONE, hauled_to: null, returned_overflow: NONE, left: NONE }, { x: 4, y: 5 })
    expect(lines.hauled).toBeNull()
    expect(plain(lines.left)).toBe('Plus aucune épave sur la case.')
  })
})

describe('collect report (slice 048)', () => {
  it('counts carriers with their faction bonus and salvagers', () => {
    // Light transporter: 10 000 × 1.10 (Confederation); recycler: 200.
    expect(collectCapacity([ { code: TroopCode.LIGHT_TRANSPORTER, count: 1 }, { code: TroopCode.RECYCLER, count: 5 } ])).toBe(12_000)
  })

})

describe('spy and exploration wreckage lines (slice 048)', () => {
  it('reads the spy field, absent on older reports', () => {
    expect(plain(spyWreckageLine({ plastic: 0, mushroom: 750, plasma: 0 }))).toBe('Épaves sur la case : 750 champignon')
    expect(spyWreckageLine(NONE)).toBe('Aucune épave sur la case')
    expect(spyWreckageLine(undefined)).toBeNull()
  })

  it('reads the exploration resources, silent when nothing was found', () => {
    expect(plain(explorationWreckageLine(resources(4_500, 1_500, 600)))).toBe('Épaves découvertes : 4 500 plastique, 1 500 champignon, 600 plasma')
    expect(explorationWreckageLine(resources(0, 0, 0))).toBeNull()
  })

})
