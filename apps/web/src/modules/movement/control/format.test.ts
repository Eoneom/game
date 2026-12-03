import { describe, expect, it } from 'vitest'
import { TroopError } from '@eoneom/api-client'

import { translateError, translateErrorWithDetail } from '#helpers/error-translations'
import { ControlledMovement, controlReasonLabel, haltConsequences } from '#movement/control/format'
import { pausedLine } from '#movement/control/paused'
import type { LocationDirectory } from '#movement/location-label'

const movement = (overrides: Partial<ControlledMovement> = {}): ControlledMovement => ({
  id: 'm1',
  controls: { can_halt: true, can_redirect: true, reason: null },
  route_id: null,
  resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  current: { coordinates: { x: 14, y: 22 } },
  ...overrides,
})

const directory: LocationDirectory = {
  cities: [],
  outposts: [ { id: 'o1', coordinates: { x: 14, y: 22 } } ],
  allied_cities: [],
}

describe('halt consequences (slice 068 §15)', () => {
  it('names the cell and the 24 h stay', () => {
    expect(haltConsequences(movement())).toEqual([ 'Les troupes s\'arrêtent en (14, 22) et y restent 24 h au plus.' ])
  })

  it('reads « dernière case atteinte » without the current cell (list rows)', () => {
    expect(haltConsequences(movement({ current: undefined }))).toEqual([
      'Les troupes s\'arrêtent sur la dernière case atteinte et y restent 24 h au plus.',
    ])
  })

  it('warns that the route pauses, and that water is lost on an own outpost', () => {
    const lines = haltConsequences(movement({ route_id: 'r1', resources: { plastic: 0, mushroom: 0, plasma: 0, water: 30 } }), directory)
    expect(lines).toEqual([
      'Les troupes s\'arrêtent en (14, 22) et y restent 24 h au plus.',
      'La route sera mise en pause.',
      'L\'eau transportée sera perdue.',
    ])
    // Elsewhere the water stays in the post's cargo.
    expect(haltConsequences(movement({ current: { coordinates: { x: 1, y: 1 } }, resources: { plastic: 0, mushroom: 0, plasma: 0, water: 30 } }), directory))
      .toHaveLength(1)
  })

  it('says why neither halt nor redirection is possible', () => {
    expect(controlReasonLabel({ can_halt: false, can_redirect: false, reason: 'in_battle' })).toBe('Bataille en cours')
    expect(controlReasonLabel({ can_halt: false, can_redirect: false, reason: 'exchange' })).toBe('Convoi de bourse')
    expect(controlReasonLabel({ can_halt: true, can_redirect: true, reason: null })).toBeNull()
  })

  it('adds the server detail to the refusal', () => {
    const base = translateError(TroopError.MOVEMENT_CONTROL_NOT_ALLOWED)
    expect(translateErrorWithDetail(TroopError.MOVEMENT_CONTROL_NOT_ALLOWED, 'guild_delivery')).toBe(`${base} (Livraison de guilde)`)
    expect(translateErrorWithDetail(TroopError.MOVEMENT_CONTROL_NOT_ALLOWED, 'unknown')).toBe(base)
  })
})

describe('paused line (slice 068 §2.3)', () => {
  const NOW = new Date(2026, 11, 3, 14, 0).getTime()

  it('counts the regroup down after a redirection', () => {
    expect(pausedLine({ paused_until: NOW + 30_000, leg_start_index: 0 }, NOW)).toMatch(/^Regroupement : /)
    expect(pausedLine({ paused_until: NOW - 1, leg_start_index: 0 }, NOW)).toMatch(/^Regroupement : /)
  })

  it('shows the end of the delay after a field battle', () => {
    expect(pausedLine({ paused_until: new Date(2026, 11, 3, 14, 20).getTime(), leg_start_index: 3 }, NOW)).toBe('Retardé jusqu\'à 14:20')
  })

  it('is empty while marching', () => {
    expect(pausedLine({ paused_until: null, leg_start_index: 2 }, NOW)).toBe('')
  })
})
