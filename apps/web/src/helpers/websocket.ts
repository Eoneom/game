import { webSocketUrl } from '#helpers/server-url'

type WsEventHandler<T = unknown> = (payload: T) => void

/** Game socket path; the token goes in the first message, never in the URL (slice 062). */
export const GAME_WS_PATH = '/ws'

/** Close code the server sends for a missing or unknown token: reconnecting would fail the same way. */
const UNAUTHORIZED_CLOSE_CODE = 4001
const RECONNECT_BASE_DELAY_MS = 1_000
const RECONNECT_MAX_DELAY_MS = 30_000

class WsClient {
  private ws: WebSocket | null = null
  private token: string | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempts = 0
  private handlers: Map<string, Array<WsEventHandler>> = new Map()
  /** A socket already opened for the current token: the next open is a reconnection. */
  private opened = false
  private reconnectListeners = new Set<() => void>()

  /**
   * Opens the realtime connection for this token. Calling it again with the same token while a socket is open or
   * opening does nothing (React runs mount effects twice in development); a different token replaces the socket.
   */
  connect(token: string): void {
    if (this.ws && this.token === token) return
    this.token = token
    this.reconnectAttempts = 0
    this.opened = false
    this.clearReconnect()
    this.closeSocket()
    this.open()
  }

  disconnect(): void {
    this.token = null
    this.clearReconnect()
    this.closeSocket()
  }

  /**
   * Called each time the socket opens again after a drop (a deploy restarts the server), not on the first open of a
   * token. Returns a function that removes the listener.
   */
  onReconnect(listener: () => void): () => void {
    this.reconnectListeners.add(listener)
    return () => {
      this.reconnectListeners.delete(listener)
    }
  }

  /** Returns a function that removes the handler (for component-scoped listeners). */
  on<T = unknown>(type: string, handler: WsEventHandler<T>): () => void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, [])
    }
    this.handlers.get(type)?.push(handler as WsEventHandler)

    return () => {
      const handlers = this.handlers.get(type)
      if (!handlers) return
      this.handlers.set(type, handlers.filter(candidate => candidate !== handler))
    }
  }

  private open(): void {
    const token = this.token
    if (!token) return
    const socket = new WebSocket(webSocketUrl(GAME_WS_PATH))
    this.ws = socket

    socket.onopen = () => {
      if (this.ws !== socket) return
      this.reconnectAttempts = 0
      socket.send(JSON.stringify({ type: 'auth', token }))
      if (this.opened) this.reconnectListeners.forEach(listener => listener())
      this.opened = true
    }

    socket.onmessage = (event) => {
      try {
        const { type, ...payload } = JSON.parse(event.data as string)
        this.handlers.get(type)?.forEach((handler) => handler(payload))
      } catch {
        // ignore malformed messages
      }
    }

    // A replaced socket must not touch the current one: only the socket in `this.ws` reacts to its own close.
    socket.onclose = (event?: { code?: number }) => {
      if (this.ws !== socket) return
      this.ws = null
      if (event?.code === UNAUTHORIZED_CLOSE_CODE) return
      this.scheduleReconnect()
    }
  }

  /** Server restart or network drop: try again with a growing delay (1 s, 2 s, 4 s … 30 s). */
  private scheduleReconnect(): void {
    if (!this.token || this.reconnectTimer) return
    const delay = Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_BASE_DELAY_MS * 2 ** this.reconnectAttempts)
    this.reconnectAttempts += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.ws) this.open()
    }, delay)
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }

  private closeSocket(): void {
    const socket = this.ws
    this.ws = null
    if (!socket) return
    socket.onopen = null
    socket.onmessage = null
    socket.onclose = null
    socket.close()
  }
}

export const wsClient = new WsClient()
