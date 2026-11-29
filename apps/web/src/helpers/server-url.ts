/**
 * Where the server lives (slice 062). `VITE_API_URL` (build time) wins; otherwise the dev server runs the API on
 * http://localhost:3000 and a production build talks to the origin that served it (one origin for the web app, the API
 * and the WebSocket).
 */
export const serverOrigin = (): string => {
  const configured = import.meta.env.VITE_API_URL
  if (typeof configured === 'string' && configured.trim() !== '') {
    return configured.trim().replace(/\/+$/, '')
  }
  if (import.meta.env.DEV) {
    return 'http://localhost:3000'
  }
  return window.location.origin
}

/** Every API route is under `/api` on the server. */
export const apiBaseUrl = (): string => `${serverOrigin()}/api`

/** `ws://` or `wss://` URL of a WebSocket path, matching the server's scheme. */
export const webSocketUrl = (path: string): string => `${serverOrigin().replace(/^http/, 'ws')}${path}`
