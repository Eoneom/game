import { adminObservabilityWsClient } from './admin-observability-websocket'
import type { Mock } from 'vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type MockWsInstance = {
  onopen: (() => void) | null
  send: Mock
  onmessage: ((event: { data: string }) => void) | null
  onerror: (() => void) | null
  onclose: (() => void) | null
  close: Mock
}

let mockWsInstance: MockWsInstance

beforeEach(() => {
  mockWsInstance = {
    onopen: null,
    send: vi.fn(),
    onmessage: null,
    onerror: null,
    onclose: null,
    close: vi.fn(),
  }

  global.WebSocket = vi.fn().mockImplementation(function () {
    return mockWsInstance
  }) as unknown as typeof WebSocket

  adminObservabilityWsClient.disconnect()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AdminObservabilityWsClient', () => {
  it('opens the admin observability WebSocket path and sends the token once open (slice 062)', () => {
    adminObservabilityWsClient.connect('my-token')

    expect(global.WebSocket).toHaveBeenCalledWith('ws://localhost:3000/admin/observability/ws')
    mockWsInstance.onopen?.()
    expect(mockWsInstance.send).toHaveBeenCalledWith(JSON.stringify({ type: 'auth', token: 'my-token' }))
  })
})
