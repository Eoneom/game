import type { WorldEventView } from '@eoneom/api-client'

/** A world event view for web tests (slice 053). */
export const worldEventView = (overrides: Partial<WorldEventView> = {}): WorldEventView => ({
  id: 'event-1',
  kind: 'environment',
  code: 'radioactive_storm',
  status: 'active',
  announce_at: 0,
  starts_at: 0,
  ends_at: 5 * 3_600_000 + 10 * 60_000,
  finished_at: null,
  region: { center: { x: 42, y: 57 }, radius: 6, drift: null, current_center: { x: 42, y: 57 } },
  point: null,
  effects: { polarity: 'harmful', production_multiplier: 0.7, movement_duration_multiplier: 1.25 },
  clearings: [],
  horde: null,
  caravan: null,
  convoy: null,
  story: null,
  ...overrides,
})
