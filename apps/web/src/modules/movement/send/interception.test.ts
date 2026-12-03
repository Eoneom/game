import { describe, expect, it } from 'vitest'
import { MovementAction, TroopCode } from '@eoneom/api-client'

import { interceptionLine } from '#movement/send/interception'
import { isInterception, parseMovementSendSearch, resolveStep, serializeMovementSendState } from '#movement/send/search'
import { AMBUSH_HINT, actionChoices, isCombatOrder } from '#movement/send/actions'

const at = (hours: number, minutes: number) => new Date(2026, 11, 3, hours, minutes).getTime()

describe('send wizard: interception (slice 068 §6.2)', () => {
  it('describes the meeting, its time and the wait', () => {
    expect(interceptionLine({ coordinates: { x: 30, y: 20 }, meet_at: at(14, 5), arrive_at: at(13, 58), wait_ms: 7 * 60_000 }))
      .toBe('Rencontre en (30, 20) à 14:05 — vos troupes y seront à 13:58 (attente 7 min)')
    // Never « attente 0 min ».
    expect(interceptionLine({ coordinates: { x: 30, y: 20 }, meet_at: at(14, 5), arrive_at: at(14, 5), wait_ms: 0 })).toMatch(/attente 1 min/)
  })

  it('skips the destination step for an interception', () => {
    const state = parseMovementSendSearch({ action: MovementAction.INTERCEPT, target: 'm-42' })
    expect(isInterception(state)).toBe(true)
    expect(resolveStep(state)).toBe('ordre')
    expect(resolveStep({ ...state, step: 'recap' })).toBe('ordre')
    expect(resolveStep({ ...state, step: 'recap', troops: { [TroopCode.LEGIONNAIRE]: 5 } })).toBe('recap')
    // A redirection needs no troops in the URL: they are the movement's.
    expect(resolveStep(parseMovementSendSearch({ step: 'recap', x: 3, y: 4, action: MovementAction.ATTACK, redirect: 'm1' }))).toBe('recap')
    // Without a target it is not an interception.
    expect(isInterception(parseMovementSendSearch({ action: MovementAction.INTERCEPT }))).toBe(false)
  })

  it('carries the redirected movement, the post and the target as plain ids only', () => {
    const state = parseMovementSendSearch({ redirect: 'm1', post: 'post-1', target: 'bad id;' })
    expect(state).toMatchObject({ redirect: 'm1', post: 'post-1', target: undefined })
    expect(serializeMovementSendState(state)).toEqual({ redirect: 'm1', post: 'post-1' })
  })

  it('treats interceptions and ambushes as combat orders', () => {
    expect(isCombatOrder(MovementAction.INTERCEPT)).toBe(true)
    expect(isCombatOrder(MovementAction.AMBUSH)).toBe(true)
    expect(isCombatOrder(MovementAction.TRANSPORT)).toBe(false)
    const ambush = actionChoices({ kind: 'empty', espionage_level: 0 }).find(choice => choice.action === MovementAction.AMBUSH)
    expect(ambush).toMatchObject({ label: 'Embuscade', hint: AMBUSH_HINT })
  })
})
