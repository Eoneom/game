import { describe, expect, it } from 'vitest'
import type { RouteItem } from '@eoneom/api-client'

import {
  formatAmounts,
  formatCargo,
  formatEndpoint,
  formatInterval,
  formatRouteStatus,
  formatRule,
  intervalMs,
  intervalParts,
  loadOf,
  tripsPerDay,
} from '#route/format'

const HOUR = 3_600_000

const routeFixture = (overrides: Partial<RouteItem> = {}): RouteItem => ({
  id: 'r1',
  name: 'Avant-poste → Alpha',
  origin: { kind: 'outpost', id: 'o1', label: 'Avant-poste', coordinates: { x: 5, y: 6 }, owner: null },
  destination: { kind: 'city', id: 'c1', label: 'Alpha', coordinates: { x: 3, y: 4 }, owner: null },
  carriers: [],
  capacity: 22_000,
  cargo: {
    plastic: { amount: 10_000, reserve: 2_000 },
    mushroom: { amount: 0, reserve: 0 },
    plasma: { amount: 0, reserve: 0 },
    water: { amount: 0, reserve: 0 },
  },
  rule: { kind: 'interval', every_ms: 6 * HOUR },
  state: 'active',
  pause_reason: null,
  last_departure_at: null,
  on_trip: false,
  next_departure_at: null,
  next_check_at: null,
  history: [],
  ...overrides,
})

describe('route formatting (slice 061)', () => {
  it('reads the departure rules', () => {
    expect(formatRule({ kind: 'interval', every_ms: 6 * HOUR })).toBe('Toutes les 6 h')
    expect(formatRule({ kind: 'interval', every_ms: 90 * 60_000 })).toBe('Toutes les 1 h 30')
    expect(formatRule({ kind: 'interval', every_ms: 15 * 60_000 })).toBe('Toutes les 15 min')
    expect(formatInterval(48 * HOUR)).toBe('2 j')
    expect(formatRule({ kind: 'origin_fill', percent: 80 })).toBe('Départ ≥ 80 % plein')
    expect(formatRule({ kind: 'destination_below', resource: 'mushroom', amount: 5_000 })).toMatch(/^Destination < 5\s000 champignon$/)
  })

  it('summarises cargo with reserves, amounts and the transport load', () => {
    expect(formatCargo(routeFixture().cargo)).toMatch(/^10\s000 plastique \(réserve 2\s000\)$/)
    expect(formatAmounts({ plastic: 0, mushroom: 0, plasma: 0, water: 0 })).toBe('—')
    expect(formatAmounts({ plastic: 0, mushroom: 0, plasma: 3, water: 10 })).toBe('3 plasma · 10 eau pure')
    expect(loadOf({ plastic: 1_000, mushroom: 500, plasma: 2, water: 100 })).toBe(1_000 + 500 + 200 + 200)
  })

  it('names endpoints, allies with their tag, and places that are gone', () => {
    expect(formatEndpoint(routeFixture().origin)).toBe('Avant-poste (5.6)')
    expect(formatEndpoint({
      kind: 'city',
      id: 'c9',
      label: 'Bastion',
      coordinates: { x: 7, y: 8 },
      owner: { player_id: 'p', name: 'Joueur', tag: 'TAG' },
    })).toBe('[TAG] Joueur · Bastion (7.8)')
    expect(formatEndpoint({ kind: 'city', id: 'c0', label: null, coordinates: null, owner: null })).toBe('Lieu disparu')
  })

  it('gives the state: pause reason, convoy under way, next departure, skip reason, waiting threshold', () => {
    const now = 1_000_000
    expect(formatRouteStatus(routeFixture({ state: 'paused', pause_reason: 'convoy_lost' }), now)).toBe('Convoi perdu')
    expect(formatRouteStatus(routeFixture({ on_trip: true }), now)).toBe('Convoi en route')
    expect(formatRouteStatus(routeFixture({ next_departure_at: now + 2 * HOUR }), now)).toBe('Départ dans 2 h 00')
    expect(formatRouteStatus(routeFixture({
      next_departure_at: now - 1,
      history: [ { id: 'l', kind: 'skip', at: now, reason: 'no_slot', count: 2 } ],
    }), now)).toBe('Départ au prochain contrôle · Aucune place de mouvement')
    expect(formatRouteStatus(routeFixture({ rule: { kind: 'origin_fill', percent: 50 } }), now)).toBe('En attente du seuil')
  })

  it('converts the interval inputs and counts trips per day', () => {
    expect(intervalMs({ hours: 1, minutes: 30 })).toBe(90 * 60_000)
    expect(intervalParts(90 * 60_000)).toEqual({ hours: 1, minutes: 30 })
    expect(tripsPerDay(6 * HOUR)).toBe(4)
    expect(tripsPerDay(7 * HOUR)).toBe(3.4)
  })
})
