import { afterEach, describe, expect, it } from 'vitest'

import {
  getClientErrors,
  recordApiFailure,
  recordClientError,
  resetClientErrorBuffer,
  startClientErrorBuffer,
  stripStack,
} from './error-buffer'

/** Slice 063 §2: the client error ring buffer. */
describe('client error buffer', () => {
  afterEach(() => {
    resetClientErrorBuffer()
  })

  it('keeps the last 10 errors, oldest first', () => {
    for (let index = 0; index < 13; index++) recordClientError('error', `erreur ${index}`, index)
    const errors = getClientErrors()
    expect(errors).toHaveLength(10)
    expect(errors[0]).toEqual({ at: 3, kind: 'error', message: 'erreur 3' })
    expect(errors[9].message).toBe('erreur 12')
  })

  it('strips stacks and cuts messages to 300 characters', () => {
    expect(stripStack('TypeError: boom\n    at render (app.js:1:2)\n    at x (app.js:3:4)')).toBe('TypeError: boom')
    expect(stripStack('boom\nrender@https://eoneom/app.js:1:2')).toBe('boom')
    recordClientError('rejection', `${'x'.repeat(400)}\n    at y (file.js:1:1)`)
    const [ entry ] = getClientErrors()
    expect(entry.message).toHaveLength(300)
    expect(entry.message).not.toContain('at y')
  })

  it('records failed API calls with their error code', () => {
    recordApiFailure({ method: 'PUT', path: '/building/upgrade', error_code: 'building:not-enough-resources' })
    recordApiFailure({ method: 'GET', path: '/city', error_code: null, message: 'Failed to fetch' })
    expect(getClientErrors().map(entry => [ entry.kind, entry.message ])).toEqual([
      [ 'api', 'PUT /building/upgrade → building:not-enough-resources' ],
      [ 'api', 'GET /city → Failed to fetch' ],
    ])
  })

  it('listens to uncaught errors and unhandled rejections once started', () => {
    startClientErrorBuffer()
    const error = new TypeError('cannot read x')
    error.stack = 'TypeError: cannot read x\n    at foo (app.js:1:1)'
    window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught TypeError: cannot read x', error }))
    // A failed image load reaches window listeners without message nor error: ignored.
    window.dispatchEvent(new ErrorEvent('error'))
    const rejection = new Event('unhandledrejection') as Event & { reason?: unknown }
    rejection.reason = new Error('network down')
    window.dispatchEvent(rejection)

    expect(getClientErrors().map(entry => [ entry.kind, entry.message ])).toEqual([
      [ 'error', 'TypeError: cannot read x' ],
      [ 'rejection', 'Error: network down' ],
    ])
  })
})
