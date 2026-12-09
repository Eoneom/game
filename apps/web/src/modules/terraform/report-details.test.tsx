import React from 'react'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReportType } from '@eoneom/api-client'

import { terraformView } from '#terraform/report-details'
import { EMPTY_DIRECTORY } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'

const text = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const value = container.textContent ?? ''
  unmount()
  return value
}

const view = (terraform: Record<string, unknown> | undefined) => terraformView(
  { id: 'r1', type: ReportType.TERRAFORM, destination: { x: 4, y: 7 }, terraform } as unknown as Report,
  { directory: EMPTY_DIRECTORY, viewerId: 'me', origin: null, now: 0 }
) as ReportViewModel

const base = {
  event: 'finished',
  location: { kind: 'city', id: 'c1', name: 'Bourg-Sud' },
  resource: 'mushroom',
  project: 'soil',
  tier: 'large',
  gain: 0.1,
  coefficient_before: 1,
  coefficient_after: 1.1,
  reason: null,
}

describe('terraform report view (slice 075 §3.5)', () => {
  it('says a run finished, where, and what it added', () => {
    const model = view(base)
    expect(text(model.headline)).toMatch(/^Chantier terminé à Bourg-Sud : /)
    expect(model.tone).toBe('success')
    expect(model.facts.map(fact => fact.label)).toEqual([ 'Chantier', 'Coefficient' ])
    expect(text(model.facts[0].value)).toMatch(/^Régénération des sols · /)
  })

  it.each([
    [ 'captured', 'La place a été prise : les travaux sont perdus.' ],
    [ null, 'Travaux interrompus.' ],
  ])('says why an outpost run stopped (%s)', (reason, line) => {
    const model = view({ ...base, event: 'cancelled', location: { kind: 'outpost', id: 'o1', name: null }, project: 'deep_drill', tier: 'standard', reason })
    expect(text(model.headline)).toBe('Travaux interrompus à l\'avant-poste (4, 7)')
    expect(model.tone).toBe('failure')
    expect(text(model.facts[0].value)).toBe('Foreuse profonde · Aménagement')
    expect(text(model.facts[1].value)).toBe(line)
  })

  it('falls back without metadata', () => {
    expect(view(undefined)).toBeNull()
  })
})
