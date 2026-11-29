import { wsClient } from './websocket'
import type { Mock } from 'vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type MockWsInstance = {
  onopen: (() => void) | null
  onmessage: ((event: { data: string }) => void) | null
  onerror: (() => void) | null
  onclose: ((event?: { code?: number }) => void) | null
  close: Mock
  send: Mock
}

let mockWsInstance: MockWsInstance

beforeEach(() => {
  // A fresh instance per socket; `mockWsInstance` is always the latest one.
  global.WebSocket = vi.fn().mockImplementation(function () {
    mockWsInstance = {
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      close: vi.fn(),
      send: vi.fn(),
    }
    return mockWsInstance
  }) as unknown as typeof WebSocket

  wsClient.disconnect()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('WsClient', () => {
  describe('connect', () => {
    it('opens the game WebSocket path without the token in the URL', () => {
      wsClient.connect('my-token')

      expect(global.WebSocket).toHaveBeenCalledWith('ws://localhost:3000/ws')
    })

    it('sends the token as the first message once open (slice 062)', () => {
      wsClient.connect('my-token')
      expect(mockWsInstance.send).not.toHaveBeenCalled()

      mockWsInstance.onopen?.()

      expect(mockWsInstance.send).toHaveBeenCalledWith(JSON.stringify({ type: 'auth', token: 'my-token' }))
    })

    it('closes an existing connection before opening a new one', () => {
      wsClient.connect('token-1')
      const firstInstance = mockWsInstance

      wsClient.connect('token-2')

      expect(firstInstance.close).toHaveBeenCalledTimes(1)
      expect(global.WebSocket).toHaveBeenCalledTimes(2)
    })
  })

  describe('on / message handling', () => {
    it('calls the registered handler with the parsed payload on a matching message', () => {
      const handler = vi.fn()
      wsClient.connect('token')
      wsClient.on('city:event', handler)

      mockWsInstance.onmessage?.({ data: JSON.stringify({ type: 'city:event', city_id: 'x' }) })

      expect(handler).toHaveBeenCalledTimes(1)
      expect(handler).toHaveBeenCalledWith({ city_id: 'x' })
    })

    it('does not call a handler registered for a different event type', () => {
      const handler = vi.fn()
      wsClient.connect('token')
      wsClient.on('other:event', handler)

      mockWsInstance.onmessage?.({ data: JSON.stringify({ type: 'city:event', city_id: 'x' }) })

      expect(handler).not.toHaveBeenCalled()
    })

    it('stops calling a handler once unsubscribed', () => {
      const handler = vi.fn()
      wsClient.connect('token')
      const unsubscribe = wsClient.on('unsubscribe:event', handler)

      unsubscribe()
      mockWsInstance.onmessage?.({ data: JSON.stringify({ type: 'unsubscribe:event' }) })

      expect(handler).not.toHaveBeenCalled()
    })

    it('silently ignores malformed JSON messages', () => {
      wsClient.connect('token')

      expect(() => {
        mockWsInstance.onmessage?.({ data: 'not-valid-json' })
      }).not.toThrow()
    })
  })

  describe('connection lifecycle', () => {
    it('does nothing when connecting again with the same token (React mounts effects twice in development)', () => {
      wsClient.connect('token')
      const first = mockWsInstance

      wsClient.connect('token')

      expect(global.WebSocket).toHaveBeenCalledTimes(1)
      expect(first.close).not.toHaveBeenCalled()
    })

    it('keeps the new socket when the replaced one finishes closing', () => {
      wsClient.connect('token-1')
      const first = mockWsInstance
      wsClient.connect('token-2')
      const second = mockWsInstance

      first.onclose?.({ code: 1000 })
      wsClient.disconnect()

      expect(second.close).toHaveBeenCalledTimes(1)
    })

    it('tells reconnect listeners when the socket opens again, not on the first open', () => {
      vi.useFakeTimers()
      const listener = vi.fn()
      const stop = wsClient.onReconnect(listener)
      wsClient.connect('token')
      mockWsInstance.onopen?.()
      expect(listener).not.toHaveBeenCalled()

      mockWsInstance.onclose?.({ code: 1006 })
      vi.advanceTimersByTime(1_000)
      mockWsInstance.onopen?.()
      expect(listener).toHaveBeenCalledTimes(1)

      stop()
      mockWsInstance.onclose?.({ code: 1006 })
      vi.advanceTimersByTime(1_000)
      mockWsInstance.onopen?.()
      expect(listener).toHaveBeenCalledTimes(1)
      vi.useRealTimers()
    })

    it('reconnects with a growing delay after the server closes the socket', () => {
      vi.useFakeTimers()
      wsClient.connect('token')
      mockWsInstance.onclose?.({ code: 1006 })

      vi.advanceTimersByTime(999)
      expect(global.WebSocket).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(1)
      expect(global.WebSocket).toHaveBeenCalledTimes(2)

      mockWsInstance.onclose?.({ code: 1006 })
      vi.advanceTimersByTime(1_999)
      expect(global.WebSocket).toHaveBeenCalledTimes(2)
      vi.advanceTimersByTime(1)
      expect(global.WebSocket).toHaveBeenCalledTimes(3)
      vi.useRealTimers()
    })

    it('does not reconnect when the token is refused or after disconnect', () => {
      vi.useFakeTimers()
      wsClient.connect('bad-token')
      mockWsInstance.onclose?.({ code: 4001 })
      vi.advanceTimersByTime(60_000)
      expect(global.WebSocket).toHaveBeenCalledTimes(1)

      wsClient.connect('token')
      wsClient.disconnect()
      vi.advanceTimersByTime(60_000)
      expect(global.WebSocket).toHaveBeenCalledTimes(2)
      vi.useRealTimers()
    })
  })

  describe('disconnect', () => {
    it('closes the WebSocket and clears the reference', () => {
      wsClient.connect('token')

      wsClient.disconnect()

      expect(mockWsInstance.close).toHaveBeenCalledTimes(1)
    })
  })
})
