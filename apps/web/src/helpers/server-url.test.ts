import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiBaseUrl, serverOrigin, webSocketUrl } from './server-url'

describe('server URL (slice 062)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('uses localhost:3000 in development', () => {
    expect(serverOrigin()).toBe('http://localhost:3000')
    expect(apiBaseUrl()).toBe('http://localhost:3000/api')
    expect(webSocketUrl('/ws')).toBe('ws://localhost:3000/ws')
  })

  it('uses VITE_API_URL when set, and wss for https', () => {
    vi.stubEnv('VITE_API_URL', 'https://eoneom.example/')

    expect(apiBaseUrl()).toBe('https://eoneom.example/api')
    expect(webSocketUrl('/admin/observability/ws')).toBe('wss://eoneom.example/admin/observability/ws')
  })

  it('uses the page origin in a production build', () => {
    vi.stubEnv('DEV', false)

    expect(serverOrigin()).toBe(window.location.origin)
  })
})
