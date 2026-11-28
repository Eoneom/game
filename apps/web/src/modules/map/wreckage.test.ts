import { describe, expect, it } from 'vitest'
import { WorldWreckageKnowledge } from '@eoneom/api-client'

import { isWreckageFresh, wreckageHoverLine, wreckageSeenLine } from '#map/wreckage'

const HOUR = 3_600_000
const NOW = 100 * HOUR

const entry = (overrides: Partial<WorldWreckageKnowledge> = {}): WorldWreckageKnowledge => ({
  x: 3,
  y: 4,
  wreckage: { plastic: 100, mushroom: 0, plasma: 0 },
  seen_at: NOW - 3 * HOUR,
  source: 'spy',
  visible: false,
  world_event_id: null,
  ...overrides,
})

describe('map wreckage (slice 048)', () => {
  it('is solid when seen less than 24 h ago or visible, faded afterwards', () => {
    expect(isWreckageFresh(entry(), NOW)).toBe(true)
    expect(isWreckageFresh(entry({ seen_at: NOW - 25 * HOUR }), NOW)).toBe(false)
    expect(isWreckageFresh(entry({ seen_at: null, source: null, visible: true }), NOW)).toBe(true)
  })

  it('says how and when the wreckage was seen', () => {
    expect(wreckageSeenLine(entry(), NOW)).toBe('vues il y a 3 h · par espionnage')
    expect(wreckageSeenLine(entry({ source: 'battle' }), NOW)).toBe('vues il y a 3 h · par bataille')
    expect(wreckageSeenLine(entry({ seen_at: null, source: null, visible: true }), NOW)).toBe('en ce moment')
    expect(wreckageHoverLine(entry(), NOW)).toBe('Épaves connues (vues il y a 3 h)')
    expect(wreckageHoverLine(entry({ seen_at: null, source: null, visible: true }), NOW)).toBe('Épaves visibles')
  })
})
