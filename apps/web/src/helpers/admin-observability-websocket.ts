import { webSocketUrl } from '#helpers/server-url'

type WsEventHandler<T = unknown> = (payload: T) => void

const ADMIN_OBSERVABILITY_WS_PATH = '/admin/observability/ws'

class AdminObservabilityWsClient {
  private ws: WebSocket | null = null
  private handlers: Map<string, Array<WsEventHandler>> = new Map()

  connect(token: string): void {
    if (this.ws) {
      this.ws.close()
    }

    const socket = new WebSocket(webSocketUrl(ADMIN_OBSERVABILITY_WS_PATH))
    this.ws = socket

    // The token goes in the first message, never in the URL (slice 062).
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'auth', token }))
    }

    this.ws.onmessage = (event) => {
      try {
        const { type, ...payload } = JSON.parse(event.data as string)
        this.handlers.get(type)?.forEach((handler) => handler(payload))
      } catch {
        // ignore malformed messages
      }
    }

    this.ws.onerror = () => {
      this.ws = null
    }

    this.ws.onclose = () => {
      this.ws = null
    }
  }

  disconnect(): void {
    this.ws?.close()
    this.ws = null
  }

  on<T = unknown>(type: string, handler: WsEventHandler<T>): void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, [])
    }
    this.handlers.get(type)?.push(handler as WsEventHandler)
  }
}

export const adminObservabilityWsClient = new AdminObservabilityWsClient()
