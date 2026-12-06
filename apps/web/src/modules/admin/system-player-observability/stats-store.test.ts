import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSystemPlayerStatsSnapshot } from '@eoneom/api-client'

import {
  clearSystemPlayerStatsSnapshots,
  getSystemPlayerStatsSnapshots,
  patchSystemPlayerStatsSnapshot,
  replaceSystemPlayerStatsSnapshots,
  subscribeSystemPlayerStatsSnapshots,
} from './stats-store'

const snapshot = (player_id: string, player_name: string, overrides: Partial<AdminSystemPlayerStatsSnapshot> = {}) =>
  ({ player_id, player_name, ongoing_movements: [], ...overrides }) as unknown as AdminSystemPlayerStatsSnapshot

describe('system player stats store', () => {
  afterEach(() => clearSystemPlayerStatsSnapshots())

  it('keeps the snapshots sorted by player name and defaults the movements to none', () => {
    replaceSystemPlayerStatsSnapshots([
      snapshot('p2', 'Zeta'),
      snapshot('p1', 'Alpha', { ongoing_movements: undefined }),
    ])

    expect(getSystemPlayerStatsSnapshots().map(row => [ row.player_name, row.ongoing_movements ])).toEqual([
      [ 'Alpha', [] ],
      [ 'Zeta', [] ],
    ])
  })

  it('patches one player, keeping its movements when the patch carries none', () => {
    const movements = [ { movement_id: 'm1' } ] as unknown as AdminSystemPlayerStatsSnapshot['ongoing_movements']
    replaceSystemPlayerStatsSnapshots([ snapshot('p1', 'Alpha', { ongoing_movements: movements }) ])

    patchSystemPlayerStatsSnapshot(snapshot('p1', 'Alpha', { ongoing_movements: undefined, tick: 2 } as never))
    patchSystemPlayerStatsSnapshot(snapshot('p3', 'Beta', { ongoing_movements: undefined }))

    expect(getSystemPlayerStatsSnapshots()).toEqual([
      expect.objectContaining({ player_id: 'p1', tick: 2, ongoing_movements: movements }),
      expect.objectContaining({ player_id: 'p3', ongoing_movements: [] }),
    ])
  })

  it('notifies its subscribers until they leave, and clears', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSystemPlayerStatsSnapshots(listener)

    replaceSystemPlayerStatsSnapshots([ snapshot('p1', 'Alpha') ])
    unsubscribe()
    clearSystemPlayerStatsSnapshots()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(getSystemPlayerStatsSnapshots()).toEqual([])
  })
})
