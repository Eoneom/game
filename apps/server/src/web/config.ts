/**
 * HTTP settings read from the environment (slice 062). Read at call time so tests can change `process.env`.
 */

export const DEFAULT_WEB_ORIGIN = 'http://localhost:3001'

/** `WEB_ORIGIN`: the origin(s) of the web app, comma-separated; CORS and the WebSocket Origin check accept only these. */
export function webOrigins(raw: string | undefined = process.env.WEB_ORIGIN): string[] {
  const origins = (raw ?? '')
    .split(',')
    .map(origin => origin.trim().replace(/\/+$/, ''))
    .filter(origin => origin.length > 0)
  return origins.length > 0 ? origins : [ DEFAULT_WEB_ORIGIN ]
}

export function isAllowedOrigin(origin: string | undefined, origins: string[] = webOrigins()): boolean {
  return Boolean(origin) && origins.includes(origin as string)
}

/**
 * `TRUST_PROXY`: Express `trust proxy`, so `req.ip` is the client behind the reverse proxy. Empty or `false` = off,
 * `true` = trust every hop, a number = that many hops (1 behind Caddy), anything else is passed as is
 * (e.g. `loopback` or a subnet list).
 */
export function trustProxySetting(raw: string | undefined = process.env.TRUST_PROXY): boolean | number | string {
  const value = (raw ?? '').trim()
  if (value === '' || value === 'false') {
    return false
  }
  if (value === 'true') {
    return true
  }
  if (/^\d+$/.test(value)) {
    return Number.parseInt(value, 10)
  }
  return value
}

/** `WEB_DIST_DIR`: when set, the server also serves this built web app (same origin as the API). */
export function webDistDir(raw: string | undefined = process.env.WEB_DIST_DIR): string | null {
  const value = (raw ?? '').trim()
  return value === '' ? null : value
}

/** WebSocket origins matching the web origins (`https` → `wss`), for the Content-Security-Policy `connect-src`. */
export function webSocketOrigins(origins: string[] = webOrigins()): string[] {
  return origins.map(origin => origin.replace(/^http(s?):\/\//, 'ws$1://'))
}
