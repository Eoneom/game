import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ReportType, TroopCode } from '@eoneom/api-client'

import { Report } from '#types'
import { ReportDetails } from '#communication/report/details'
import {
  battleWreckageLines,
  collectCapacity,
  collectReportLines,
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

const report = (overrides: Partial<Report>): Report => ({
  id: 'r1',
  type: ReportType.COLLECT,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 4, y: 5 },
  was_read: true,
  troops: [],
  resources: resources(0, 0, 0),
  remaining_resources: resources(0, 0, 0),
  ...overrides,
})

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
    expect(lines.can_collect).toBe(true)
  })

  it('gives the loser no haul line and says when the cell is empty', () => {
    const lines = battleWreckageLines({ created: { plastic: 100, mushroom: 0, plasma: 0 }, hauled: NONE, hauled_to: null, returned_overflow: NONE, left: NONE }, { x: 4, y: 5 })
    expect(lines.hauled).toBeNull()
    expect(plain(lines.left)).toBe('Plus aucune épave sur la case.')
    expect(lines.can_collect).toBe(false)
  })
})

describe('collect report (slice 048)', () => {
  it('counts carriers with their faction bonus and salvagers', () => {
    // Light transporter: 10 000 × 1.10 (Confederation); recycler: 200.
    expect(collectCapacity([ { code: TroopCode.LIGHT_TRANSPORTER, count: 1 }, { code: TroopCode.RECYCLER, count: 5 } ])).toBe(12_000)
  })

  it('writes the pickup, the remainder and a full capacity', () => {
    const lines = collectReportLines(report({
      troops: [ { code: TroopCode.RECYCLER, count: 10 } ],
      resources: resources(1_500, 0, 500),
      remaining_resources: resources(3_000, 0, 0),
    }))
    expect(plain(lines.collected)).toBe('Récupéré : 1 500 plastique, 500 plasma')
    expect(plain(lines.left)).toBe('Reste sur place : 3 000 plastique')
    expect(plain(lines.capacity)).toBe('Capacité pleine (2 000)')
  })

  it('tells a late collector that others came first', () => {
    render(<ReportDetails report={report({ troops: [ { code: TroopCode.RECYCLER, count: 1 } ] })} />)
    expect(document.body).toHaveTextContent('Récupération en (4, 5)')
    expect(screen.getByText('Il n\'y avait plus rien à récupérer : d\'autres sont passés avant vous.')).toBeInTheDocument()
    expect(screen.getByText('La case est vide.')).toBeInTheDocument()
    expect(screen.getByText('Capacité : 200')).toBeInTheDocument()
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
    render(<ReportDetails report={report({ type: ReportType.EXPLORATION, resources: resources(0, 200, 0) })} />)
    expect(document.body).toHaveTextContent('Épaves découvertes : 200 champignon')
    expect(screen.queryByText(/Ressources transportées/)).toBeNull()
  })

  it('renders an older battle report without any wreckage line', () => {
    render(<ReportDetails report={report({
      type: ReportType.BATTLE,
      battle: {
        battle_id: 'b',
        movement_id: 'm',
        perspective: 'attacker',
        attacker_player_id: 'a',
        defender_player_id: 'd',
        attacker_faction_code: 'the_confederation',
        defender_faction_code: 'the_ash_liturgy',
        target_kind: 'field',
        winner: 'attacker',
        attacker_strategy: 'balanced',
        defender_strategy: 'balanced',
        rounds_played: 1,
        outcome: { occupied: true, destroyed_temp_outpost: false, loot_applied: false, attacker_retreated: false },
        casualties_attacker: [],
        casualties_defender: [],
        round_summaries: [],
        sheltered: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
      } as unknown as Report['battle'],
    })} />)
    expect(screen.getByText('Occupation réussie')).toBeInTheDocument()
    expect(screen.queryByText('Épaves')).toBeNull()
  })
})
