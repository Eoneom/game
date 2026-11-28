import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

import {
  RADIO_FADE_MS,
  dismissRadio,
  pushRadio,
  radioError,
  radioInfo,
  resetRadio,
  updateRadio,
  useRadioMessages,
} from '#ui/radio/store'

describe('radio messages (slice 057)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetRadio()
  })

  afterEach(() => {
    resetRadio()
    vi.useRealTimers()
  })

  it('fades confirmations after 6 s and keeps errors and ALERTE until dismissed', () => {
    const { result } = renderHook(() => useRadioMessages())
    act(() => {
      radioInfo('Lettre envoyée')
      radioError('Ressources insuffisantes')
      pushRadio({ channel: 'alerte', text: 'Attaque entrante !' })
    })
    expect(result.current.map(message => [ message.channel, message.persistent ])).toEqual([
      [ 'info', false ], [ 'alerte', true ], [ 'alerte', true ],
    ])
    act(() => {
      vi.advanceTimersByTime(RADIO_FADE_MS)
    })
    expect(result.current.map(message => message.text)).toEqual([ 'Ressources insuffisantes', 'Attaque entrante !' ])
    act(() => dismissRadio(result.current[0].id))
    expect(result.current.map(message => message.text)).toEqual([ 'Attaque entrante !' ])
  })

  it('keeps an error on another channel (a dropped queue item) until dismissed', () => {
    const { result } = renderHook(() => useRadioMessages())
    act(() => {
      pushRadio({ channel: 'chantier', text: 'Construction retirée de la file', error: true })
      vi.advanceTimersByTime(RADIO_FADE_MS * 2)
    })
    expect(result.current).toHaveLength(1)
    expect(result.current[0]).toMatchObject({ channel: 'chantier', persistent: true })
  })

  it('shows at most 3: the oldest fading message leaves first, the newest always stays', () => {
    const { result } = renderHook(() => useRadioMessages())
    act(() => {
      pushRadio({ channel: 'alerte', text: 'a' })
      pushRadio({ channel: 'info', text: 'b' })
      pushRadio({ channel: 'monde', text: 'c' })
      pushRadio({ channel: 'rapport', text: 'd' })
    })
    expect(result.current.map(message => message.text)).toEqual([ 'a', 'c', 'd' ])
    act(() => {
      pushRadio({ channel: 'alerte', text: 'e' })
      pushRadio({ channel: 'alerte', text: 'f' })
      pushRadio({ channel: 'alerte', text: 'g' })
    })
    expect(result.current.map(message => message.text)).toEqual([ 'e', 'f', 'g' ])
  })

  it('replaces a message with the same id in place and updates its text', () => {
    const { result } = renderHook(() => useRadioMessages())
    act(() => {
      pushRadio({ id: 'battle-1', channel: 'rapport', text: 'premier' })
      pushRadio({ id: 'battle-1', channel: 'rapport', text: 'second' })
      updateRadio('battle-1', '4 objectifs accomplis')
    })
    expect(result.current.map(message => message.text)).toEqual([ '4 objectifs accomplis' ])
  })
})
