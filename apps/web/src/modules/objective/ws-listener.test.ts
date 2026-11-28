import { describe, expect, it, vi } from 'vitest'

vi.mock('#helpers/websocket', () => ({ wsClient: { on: vi.fn() } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: vi.fn(), getQueryData: vi.fn() } }))

import { ObjectiveToaster } from './ws-listener'
import { completionToastText } from './translations'

describe('objective toasts (slice 052)', () => {
  const setup = () => {
    let now = 0
    const api = { show: vi.fn(), update: vi.fn(), dismiss: vi.fn() }
    const toaster = new ObjectiveToaster(api, () => now)
    return { api, toaster, advance: (ms: number) => { now += ms } }
  }

  it('shows up to 3 completions at once', () => {
    const { api, toaster } = setup()
    toaster.push('a', { link: true })
    toaster.push('b', { link: false })
    toaster.push('c', { link: false })
    expect(api.show.mock.calls.map(([ text ]) => text)).toEqual([ 'a', 'b', 'c' ])
    expect(api.dismiss).not.toHaveBeenCalled()
  })

  it('groups more than 3 completions within 2 s into one counting toast', () => {
    const { api, toaster, advance } = setup()
    toaster.push('a', { link: true })
    toaster.push('b', { link: false })
    advance(500)
    toaster.push('c', { link: false })
    toaster.push('d', { link: false })
    expect(api.dismiss).toHaveBeenCalledTimes(3)
    expect(api.show).toHaveBeenLastCalledWith('4 objectifs accomplis', expect.objectContaining({ link: true }))
    toaster.push('e', { link: false })
    expect(api.update).toHaveBeenLastCalledWith(api.show.mock.calls[3][1].toastId, '5 objectifs accomplis')

    advance(2500)
    toaster.push('f', { link: false })
    expect(api.show).toHaveBeenLastCalledWith('f', expect.objectContaining({ link: false }))
  })

  it('words each kind of completion', () => {
    expect(completionToastText({ kind: 'guide', code: 'guide_scouts', tier: null }))
      .toBe('Objectif accompli : Premiers éclaireurs — récompense disponible')
    expect(completionToastText({ kind: 'daily', code: 'task_build', tier: null })).toBe('Tâche accomplie : Chantiers')
    expect(completionToastText({ kind: 'story', code: 'lore_before_01', tier: null }, 'Avant la chute')).toBe('Quête accomplie : Avant la chute')
    expect(completionToastText({ kind: 'achievement', code: 'builder', tier: 'silver' })).toBe('Succès débloqué : Bâtisseur (Argent)')
    expect(completionToastText({ kind: 'achievement', code: 'conqueror', tier: 'gold' }))
      .toBe('Succès débloqué : Conquérant (Or) — nouveau titre disponible')
    expect(completionToastText({ kind: 'reward', code: 'storm', tier: null })).toBe('Récompense d\'événement disponible')
  })
})
