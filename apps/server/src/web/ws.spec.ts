import { setImmediate as nextMacrotask } from 'node:timers/promises'
import { RequestError } from '@eoneom/api-client'
import {
  vi, type MockInstance 
} from 'vitest'
vi.mock('ws', () => ({
  WebSocketServer: vi.fn().mockImplementation(function () {
    return {
      on: vi.fn(),
      handleUpgrade: vi.fn(),
      emit: vi.fn(),
    }
  }),
  WebSocket: { OPEN: 1 },
}))

vi.mock('#app/command/auth/authorize', () => ({ authorizeAuth: vi.fn() }))
vi.mock('#app/query/admin/observability-access', () => ({ isObservabilityAdmin: vi.fn().mockResolvedValue(false) }))
vi.mock('#app/query/player/faction', () => ({ getPlayerFactionCode: vi.fn() }))

import {
  EXCHANGE_BOOK_UPDATE_THROTTLE_MS,
  WS_AUTH_TIMEOUT_MS,
  WS_MAX_PAYLOAD_BYTES,
  setupWebSocketServer
} from './ws'
import {
  WebSocketServer, WebSocket 
} from 'ws'
import { AppEvent } from '#core/events'
import { authorizeAuth } from '#app/command/auth/authorize'
import { isObservabilityAdmin } from '#app/query/admin/observability-access'
import { getPlayerFactionCode } from '#app/query/player/faction'
import { Server } from 'http'

const WEB_ORIGIN = 'http://localhost:3001'

function makeMockWs(readyState: number = WebSocket.OPEN) {
  const handlers: Map<string, (...args: any[]) => any> = new Map()
  return {
    close: vi.fn(),
    send: vi.fn(),
    on: vi.fn((event: string, handler: (...args: any[]) => any) => {
      handlers.set(event, handler)
    }),
    readyState,
    _handlers: handlers,
  }
}

type TestRequest = {
  url: string
  headers: { origin?: string }
  /** What the client sends as its first message (slice 062): `{ type: 'auth', token }`; `null` = without a token. */
  auth_token: string | null
}

/** A connection from the web app whose first message carries `token` (never in the URL since slice 062). */
function authRequest(token: string | null, origin: string | undefined = WEB_ORIGIN): TestRequest {
  return {
    url: '/ws',
    headers: { origin },
    auth_token: token
  }
}

describe('setupWebSocketServer', () => {
  let mockLogger: { info: MockInstance; error: MockInstance; warn: MockInstance; debug: MockInstance; child: MockInstance }
  let capturedEventListeners: Map<string, (payload: unknown) => void>
  let upgradeHandler: (request: { url: string }, socket: { write: MockInstance, destroy: MockInstance }, head: Buffer) => void
  let rawGameConnectionHandler: (ws: ReturnType<typeof makeMockWs>, req: TestRequest) => void
  let rawAdminConnectionHandler: (ws: ReturnType<typeof makeMockWs>, req: TestRequest) => void

  /**
   * The socket listeners return nothing (slice 072 §6: their promise is handled inside), so a test waits one macrotask:
   * every mocked promise of the connection has settled by then.
   */
  const settle = () => nextMacrotask()

  /** Opens the socket, sends the auth message, waits for the gate; forgets the `auth:ok` reply so tests count events. */
  const connectWith = (handler: () => (ws: ReturnType<typeof makeMockWs>, req: TestRequest) => void) => async (ws: ReturnType<typeof makeMockWs>, req: TestRequest) => {
    handler()(ws, req)
    const on_message = ws._handlers.get('message')
    if (on_message) {
      on_message(Buffer.from(JSON.stringify(req.auth_token === null ? { type: 'auth' } : {
        type: 'auth',
        token: req.auth_token
      })))
    }
    await settle()
    ws.send.mockClear()
  }
  const gameConnectionHandler = connectWith(() => rawGameConnectionHandler)
  const adminObservabilityConnectionHandler = connectWith(() => rawAdminConnectionHandler)

  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.WEB_ORIGIN
    capturedEventListeners = new Map()

    mockLogger = {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
      child: vi.fn(),
    }

    const eventBus = {
      emit: vi.fn(),
      on: vi.fn((event: string, handler: (payload: unknown) => void) => {
        capturedEventListeners.set(event, handler)
      }),
    }

    const server = { on: vi.fn() }
    setupWebSocketServer(server as unknown as Server, {
      eventBus: eventBus as any,
      logger: mockLogger as any
    })
    upgradeHandler = server.on.mock.calls.find(([ event ]) => event === 'upgrade')?.[1]

    const wss_instances = (WebSocketServer as unknown as MockInstance).mock.results.map(result => result.value)
    const game_wss = wss_instances[wss_instances.length - 2]
    const admin_wss = wss_instances[wss_instances.length - 1]

    rawGameConnectionHandler = (game_wss.on as MockInstance).mock.calls.find(([ event ]) => event === 'connection')[1]
    rawAdminConnectionHandler = (admin_wss.on as MockInstance).mock.calls.find(([ event ]) => event === 'connection')[1]
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('closes the connection when the auth message has no token', async () => {
    const mockWs = makeMockWs()

    await gameConnectionHandler(mockWs, authRequest(null))

    expect(mockWs.close).toHaveBeenCalledWith(4001, RequestError.TOKEN_NOT_FOUND)
    expect(authorizeAuth).not.toHaveBeenCalled()
  })

  it('closes the connection when authorization fails', async () => {
    (authorizeAuth as MockInstance).mockRejectedValue(new Error('invalid token'))
    const mockWs = makeMockWs()

    await gameConnectionHandler(mockWs, authRequest('bad-token'))

    expect(mockWs.close).toHaveBeenCalledWith(4001, 'unauthorized')
  })

  describe('connection gate (slice 062)', () => {
    it('limits incoming messages to 4 KB on both sockets', () => {
      const options = (WebSocketServer as unknown as MockInstance).mock.calls.slice(-2).map(([ option ]) => option)
      expect(WS_MAX_PAYLOAD_BYTES).toBe(4096)
      expect(options).toEqual([
        {
          noServer: true,
          maxPayload: 4096
        },
        {
          noServer: true,
          maxPayload: 4096
        },
      ])
    })

    it('refuses an upgrade from a foreign Origin with 4003', async () => {
      const mockWs = makeMockWs()

      rawGameConnectionHandler(mockWs, authRequest('valid-token', 'https://evil.example'))
      await settle()

      expect(mockWs.close).toHaveBeenCalledWith(4003, 'origin:forbidden')
      expect(mockWs._handlers.has('message')).toBe(false)
      expect(mockWs._handlers.has('error')).toBe(true)
      expect(authorizeAuth).not.toHaveBeenCalled()
    })

    it('refuses an upgrade without Origin, on the admin socket too', async () => {
      const mockWs = makeMockWs()

      rawAdminConnectionHandler(mockWs, {
        ...authRequest('valid-token'),
        headers: {}
      })

      expect(mockWs.close).toHaveBeenCalledWith(4003, 'origin:forbidden')
    })

    it('accepts every origin listed in WEB_ORIGIN', async () => {
      process.env.WEB_ORIGIN = 'https://eoneom.example, http://localhost:3001'
      ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id: 'player-origin' })
      const mockWs = makeMockWs()

      await gameConnectionHandler(mockWs, authRequest('valid-token', 'https://eoneom.example'))

      expect(mockWs.close).not.toHaveBeenCalled()
    })

    it('closes with 4001 when the first message is not the auth message', async () => {
      const mockWs = makeMockWs()
      rawGameConnectionHandler(mockWs, authRequest('valid-token'))

      mockWs._handlers.get('message')?.(Buffer.from('{"type":"chat","body":"hi"}'))
      await settle()

      expect(mockWs.close).toHaveBeenCalledWith(4001, RequestError.TOKEN_NOT_FOUND)
      expect(authorizeAuth).not.toHaveBeenCalled()
    })

    it('closes with 4001 when no auth message arrives in time', async () => {
      vi.useFakeTimers()
      const mockWs = makeMockWs()
      rawGameConnectionHandler(mockWs, authRequest('valid-token'))

      vi.advanceTimersByTime(WS_AUTH_TIMEOUT_MS)

      expect(mockWs.close).toHaveBeenCalledWith(4001, RequestError.TOKEN_NOT_FOUND)
    })

    it('replies auth:ok and ignores every later client message', async () => {
      (authorizeAuth as MockInstance).mockResolvedValue({ player_id: 'player-gate' })
      const mockWs = makeMockWs()
      rawGameConnectionHandler(mockWs, authRequest('valid-token'))
      const on_message = mockWs._handlers.get('message')

      on_message?.(Buffer.from(JSON.stringify({
        type: 'auth',
        token: 'valid-token'
      })))
      await settle()
      on_message?.(Buffer.from(JSON.stringify({
        type: 'auth',
        token: 'other-token'
      })))
      await settle()

      expect(authorizeAuth).toHaveBeenCalledTimes(1)
      expect(vi.mocked(authorizeAuth).mock.calls[0][0]).toEqual(expect.objectContaining({ token: 'valid-token' }))
      expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({ type: 'auth:ok' }))
      expect(mockWs.close).not.toHaveBeenCalled()
    })

    it('answers 404 to upgrades on any other path', () => {
      const socket = {
        write: vi.fn(),
        destroy: vi.fn()
      }

      upgradeHandler({ url: '/?token=abc' }, socket, Buffer.alloc(0))

      expect(socket.write).toHaveBeenCalledWith(expect.stringContaining('404'))
      expect(socket.destroy).toHaveBeenCalled()
    })

    it('logs a connection that fails after the gate instead of leaving the rejection unhandled (slice 072)', async () => {
      (authorizeAuth as MockInstance).mockResolvedValueOnce({ player_id: 'player-failing' })
      const failure = new Error('socket gone')
      const game_ws = makeMockWs()
      game_ws.send.mockImplementationOnce(() => {
        throw failure
      })
      await gameConnectionHandler(game_ws, authRequest('valid-token'))

      expect(mockLogger.error).toHaveBeenCalledWith('game connection failed', { err: failure })

      // The failed socket stays registered (it threw before its close listener): a new one replaces it, then leaves.
      ;(authorizeAuth as MockInstance).mockResolvedValueOnce({ player_id: 'player-failing' })
      const replacement = makeMockWs()
      await gameConnectionHandler(replacement, authRequest('valid-token'))
      replacement._handlers.get('close')?.()
    })
  })

  it('forwards CityResourcesGathered event to the connected player WebSocket', async () => {
    const player_id = 'player-1'
    const city_id = 'city-1'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.CityResourcesGathered)
    eventHandler?.({
      city_id,
      player_id 
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.CityResourcesGathered,
      city_id 
    }))
  })

  it('does not send when the WebSocket is not open', async () => {
    const player_id = 'player-2'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(0)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.CityResourcesGathered)
    eventHandler?.({
      city_id: 'city-1',
      player_id 
    })

    expect(mockWs.send).not.toHaveBeenCalled()
  })

  it('removes the player connection on WebSocket close and stops forwarding events', async () => {
    const player_id = 'player-3'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    mockWs._handlers.get('close')?.()

    const eventHandler = capturedEventListeners.get(AppEvent.CityResourcesGathered)
    eventHandler?.({
      city_id: 'city-1',
      player_id 
    })

    expect(mockWs.send).not.toHaveBeenCalled()
  })

  it('forwards BuildingUpgradeFinished event with city_id to the connected player WebSocket', async () => {
    const player_id = 'player-4'
    const city_id = 'city-2'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.BuildingUpgradeFinished)
    eventHandler?.({
      city_id,
      player_id 
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.BuildingUpgradeFinished,
      city_id 
    }))
  })

  it('forwards TechnologyResearchFinished event to the connected player WebSocket', async () => {
    const player_id = 'player-5'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.TechnologyResearchFinished)
    eventHandler?.({ player_id })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({ type: AppEvent.TechnologyResearchFinished }))
  })

  it('forwards TroopMovementFinished event to the connected player WebSocket', async () => {
    const player_id = 'player-6'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.TroopMovementFinished)
    eventHandler?.({ player_id })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({ type: AppEvent.TroopMovementFinished }))
  })

  it('forwards BattleFinished event with player_id to the connected player WebSocket', async () => {
    const player_id = 'player-6c'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.BattleFinished)
    eventHandler?.({ player_id })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.BattleFinished,
      player_id,
    }))
  })

  it('forwards MovementIncoming event to the defender WebSocket (slice 030)', async () => {
    const player_id = 'player-defender'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.MovementIncoming)
    eventHandler?.({
      player_id,
      movement_id: 'movement-id',
      arrive_at: 1000
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.MovementIncoming,
      player_id,
      movement_id: 'movement-id',
      arrive_at: 1000,
    }))
  })

  it('forwards a passage alert to the territory owner only, and territory changes to every player (slice 065)', async () => {
    const player_id = 'player-owner'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const passage = {
      report_id: 'report-1',
      movement_id: 'movement-1',
      mover: {
        id: 'mover',
        name: 'Mover',
        alliance_tag: null,
      },
      action: 'attack',
      entry_at: 1000,
      passage_count: 1,
      grouped: false,
    }
    capturedEventListeners.get(AppEvent.TerritoryPassage)?.({
      player_id: 'someone-else',
      ...passage,
    })
    expect(mockWs.send).not.toHaveBeenCalled()
    capturedEventListeners.get(AppEvent.TerritoryPassage)?.({
      player_id,
      ...passage,
    })
    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.TerritoryPassage,
      player_id,
      ...passage,
    }))

    capturedEventListeners.get(AppEvent.WorldTerritoryUpdated)?.({
      min_x: 1,
      max_x: 7,
      min_y: 2,
      max_y: 8,
    })
    expect(mockWs.send).toHaveBeenLastCalledWith(JSON.stringify({
      type: AppEvent.WorldTerritoryUpdated,
      min_x: 1,
      max_x: 7,
      min_y: 2,
      max_y: 8,
    }))
  })

  it('forwards TroopRecruitmentUpdated event with city_id to the connected player WebSocket', async () => {
    const player_id = 'player-6b'
    const city_id = 'city-recruit'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.TroopRecruitmentUpdated)
    eventHandler?.({
      player_id,
      city_id
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.TroopRecruitmentUpdated,
      city_id
    }))
  })

  it('forwards the batch finish events with their whole payload (slice 078)', async () => {
    const player_id = 'player-6c'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const troop = {
      player_id,
      city_id: 'city-recruit',
      city_name: 'Ville-Exemple',
      troop_code: 'explorer',
      count: 40,
      started_at: 1000,
    }
    capturedEventListeners.get(AppEvent.TroopRecruitmentFinished)?.(troop)
    const defense = {
      player_id,
      city_id: 'city-recruit',
      city_name: 'Ville-Exemple',
      defense_code: 'turret',
      count: null,
      started_at: 2000,
    }
    capturedEventListeners.get(AppEvent.DefenseBuildFinished)?.(defense)

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.TroopRecruitmentFinished,
      ...troop,
    }))
    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.DefenseBuildFinished,
      ...defense,
    }))
  })

  it('forwards OutpostCreated event to the connected player WebSocket', async () => {
    const player_id = 'player-7'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.OutpostCreated)
    eventHandler?.({ player_id })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({ type: AppEvent.OutpostCreated }))
  })

  it('forwards OutpostDeleted event with outpost_id to the connected player WebSocket', async () => {
    const player_id = 'player-8'
    const outpost_id = 'outpost-1'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.OutpostDeleted)
    eventHandler?.({
      player_id,
      outpost_id 
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.OutpostDeleted,
      outpost_id 
    }))
  })

  it('forwards OutpostResourcesGathered event with outpost_id to the connected player WebSocket', async () => {
    const player_id = 'player-11'
    const outpost_id = 'outpost-2'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.OutpostResourcesGathered)
    eventHandler?.({
      player_id,
      outpost_id
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.OutpostResourcesGathered,
      outpost_id
    }))
  })

  it('forwards SystemPlayerActionCommitted to admin observability WebSockets only', async () => {
    const admin_player_id = 'admin-1'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id: admin_player_id })
    ;(isObservabilityAdmin as MockInstance).mockResolvedValue(true)
    const mockWs = makeMockWs(WebSocket.OPEN)

    await adminObservabilityConnectionHandler(
      mockWs,
      authRequest('valid-token')
    )

    const eventHandler = capturedEventListeners.get(AppEvent.SystemPlayerActionCommitted)
    eventHandler?.({
      committed_at: 1,
      player_id: 'system-1',
      player_name: 'Alpha',
      tick_index: 3,
      outcome: 'success',
      attempts: [
        {
          category: 'upgrade',
          result: 'success',
        },
      ],
      summary: 'Joueur système Alpha — test',
      committed_actions: [
        {
          category: 'upgrade',
          payload: { building_code: 'mushroom_farm' },
        },
      ],
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.SystemPlayerActionCommitted,
      committed_at: 1,
      player_id: 'system-1',
      player_name: 'Alpha',
      tick_index: 3,
      outcome: 'success',
      attempts: [
        {
          category: 'upgrade',
          result: 'success',
        },
      ],
      summary: 'Joueur système Alpha — test',
      committed_actions: [
        {
          category: 'upgrade',
          payload: { building_code: 'mushroom_farm' },
        },
      ],
    }))
  })

  it('does not forward SystemPlayerActionCommitted on the game WebSocket', async () => {
    const admin_player_id = 'admin-2'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id: admin_player_id })
    ;(isObservabilityAdmin as MockInstance).mockResolvedValue(true)
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.SystemPlayerActionCommitted)
    eventHandler?.({
      committed_at: 1,
      player_id: 'system-1',
      player_name: 'Alpha',
      tick_index: 1,
      outcome: 'idle',
      attempts: [],
      summary: 'idle',
      payload: {},
    })

    expect(mockWs.send).not.toHaveBeenCalled()
  })

  it('forwards SystemPlayerStatsUpdated to admin observability WebSockets only', async () => {
    const admin_player_id = 'admin-1'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id: admin_player_id })
    ;(isObservabilityAdmin as MockInstance).mockResolvedValue(true)
    const mockWs = makeMockWs(WebSocket.OPEN)

    await adminObservabilityConnectionHandler(
      mockWs,
      authRequest('valid-token')
    )

    const eventHandler = capturedEventListeners.get(AppEvent.SystemPlayerStatsUpdated)
    const snapshot = {
      player_id: 'system-1',
      player_name: 'Alpha',
      cities: [],
      outposts: [],
      technologies: [],
      buildings_by_city: [],
      updated_at: 2,
    }
    eventHandler?.(snapshot)

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.SystemPlayerStatsUpdated,
      ...snapshot,
    }))
  })

  it('closes admin observability WebSocket when player is not allowlisted', async () => {
    (authorizeAuth as MockInstance).mockResolvedValue({ player_id: 'player-x' })
    ;(isObservabilityAdmin as MockInstance).mockResolvedValue(false)
    const mockWs = makeMockWs(WebSocket.OPEN)

    await adminObservabilityConnectionHandler(
      mockWs,
      authRequest('valid-token')
    )

    expect(mockWs.close).toHaveBeenCalledWith(4003, 'forbidden')
  })

  it('does not forward an event to a different player WebSocket', async () => {
    const player_id = 'player-9'
    const other_player_id = 'player-10'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    const eventHandler = capturedEventListeners.get(AppEvent.CityResourcesGathered)
    eventHandler?.({
      city_id: 'city-1',
      player_id: other_player_id 
    })

    expect(mockWs.send).not.toHaveBeenCalled()
  })

  it('forwards MailReceived to the recipient WebSocket (slice 032)', async () => {
    const player_id = 'player-mail'
    ;(authorizeAuth as MockInstance).mockResolvedValue({ player_id })
    const mockWs = makeMockWs(WebSocket.OPEN)

    await gameConnectionHandler(mockWs, authRequest('valid-token'))

    capturedEventListeners.get(AppEvent.MailReceived)?.({
      player_id,
      mail_id: 'mail-1'
    })

    expect(mockWs.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.MailReceived,
      mail_id: 'mail-1',
    }))
  })

  it('forwards alliance:updated to members and reinforcement events to the host (slice 033)', async () => {
    (authorizeAuth as unknown as MockInstance).mockResolvedValueOnce({ player_id: 'alliance-member' })
    const member = makeMockWs(WebSocket.OPEN)
    await gameConnectionHandler(member, authRequest('valid-token'))
    ;(authorizeAuth as unknown as MockInstance).mockResolvedValueOnce({ player_id: 'alliance-outsider' })
    const outsider = makeMockWs(WebSocket.OPEN)
    await gameConnectionHandler(outsider, authRequest('valid-token'))

    capturedEventListeners.get(AppEvent.AllianceUpdated)?.({
      player_ids: [ 'alliance-member' ],
      alliance_id: 'a1'
    })
    capturedEventListeners.get(AppEvent.ReinforcementArrived)?.({
      player_id: 'alliance-member',
      city_id: 'city-1',
      owner_player_id: 'ally',
      report_id: 'report-1'
    })

    expect(member.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.AllianceUpdated,
      alliance_id: 'a1',
    }))
    expect(member.send).toHaveBeenCalledWith(JSON.stringify({
      type: AppEvent.ReinforcementArrived,
      city_id: 'city-1',
      owner_player_id: 'ally',
      report_id: 'report-1',
    }))
    expect(outsider.send).not.toHaveBeenCalled()
  })

  describe('ChatMessage fan-out (slice 032)', () => {
    const connect = async (player_id: string, faction_code: string) => {
      (authorizeAuth as MockInstance).mockResolvedValueOnce({ player_id })
      ;(getPlayerFactionCode as unknown as MockInstance).mockResolvedValueOnce(faction_code)
      const mockWs = makeMockWs(WebSocket.OPEN)
      await gameConnectionHandler(mockWs, authRequest('valid-token'))
      return mockWs
    }

    const message = {
      id: 'chat-1',
      author: {
        id: 'chat-author',
        name: 'Alice',
        faction_code: 'the_confederation'
      },
      body: 'salut',
      created_at: 1
    }

    it('sends a faction message to connected members of that faction except blockers', async () => {
      const author = await connect('chat-author', 'the_confederation')
      const ally = await connect('chat-ally', 'the_confederation')
      const blocker = await connect('chat-blocker', 'the_confederation')
      const enemy = await connect('chat-enemy', 'the_ash_liturgy')

      capturedEventListeners.get(AppEvent.ChatMessage)?.({
        channel: 'faction',
        faction_code: 'the_confederation',
        excluded_player_ids: [ 'chat-blocker' ],
        message
      })

      const expected = JSON.stringify({
        type: AppEvent.ChatMessage,
        channel: 'faction',
        message
      })
      expect(author.send).toHaveBeenCalledWith(expected)
      expect(ally.send).toHaveBeenCalledWith(expected)
      expect(blocker.send).not.toHaveBeenCalled()
      expect(enemy.send).not.toHaveBeenCalled()
    })

    it('sends a global message to every faction except blockers', async () => {
      const ally = await connect('chat-global-ally', 'the_confederation')
      const enemy = await connect('chat-global-enemy', 'the_ash_liturgy')
      const blocker = await connect('chat-global-blocker', 'the_ash_liturgy')

      capturedEventListeners.get(AppEvent.ChatMessage)?.({
        channel: 'global',
        faction_code: null,
        excluded_player_ids: [ 'chat-global-blocker' ],
        message
      })

      expect(ally.send).toHaveBeenCalledTimes(1)
      expect(enemy.send).toHaveBeenCalledTimes(1)
      expect(blocker.send).not.toHaveBeenCalled()
    })

    it('sends an alliance message to current members only (slice 033)', async () => {
      const member = await connect('chat-alliance-member', 'the_confederation')
      const outsider = await connect('chat-alliance-outsider', 'the_confederation')

      capturedEventListeners.get(AppEvent.ChatMessage)?.({
        channel: 'alliance',
        faction_code: null,
        member_ids: [ 'chat-alliance-member' ],
        excluded_player_ids: [],
        message
      })

      expect(member.send).toHaveBeenCalledTimes(1)
      expect(outsider.send).not.toHaveBeenCalled()
    })

    it('keeps a connection whose faction cannot be read, without faction chat', async () => {
      (authorizeAuth as MockInstance).mockResolvedValueOnce({ player_id: 'chat-no-faction' })
      ;(getPlayerFactionCode as unknown as MockInstance).mockRejectedValueOnce(new Error('db down'))
      const mockWs = makeMockWs(WebSocket.OPEN)
      await gameConnectionHandler(mockWs, authRequest('valid-token'))

      expect(mockWs.close).not.toHaveBeenCalled()

      capturedEventListeners.get(AppEvent.ChatMessage)?.({
        channel: 'faction',
        faction_code: 'the_confederation',
        excluded_player_ids: [],
        message
      })
      expect(mockWs.send).not.toHaveBeenCalled()

      capturedEventListeners.get(AppEvent.ChatMessage)?.({
        channel: 'global',
        faction_code: null,
        excluded_player_ids: [],
        message
      })
      expect(mockWs.send).toHaveBeenCalledTimes(1)
    })
  })

  describe('faction exchange (slice 035)', () => {
    const connect = async (player_id: string, faction_code: string) => {
      vi.mocked(authorizeAuth).mockResolvedValueOnce({ player_id } as never)
      vi.mocked(getPlayerFactionCode).mockResolvedValueOnce(faction_code as never)
      const mockWs = makeMockWs(WebSocket.OPEN)
      await gameConnectionHandler(mockWs, authRequest('valid-token'))
      return mockWs
    }

    it('sends exchange:filled to the party only', async () => {
      const party = await connect('exchange-party', 'the_confederation')
      const other = await connect('exchange-other', 'the_confederation')

      capturedEventListeners.get(AppEvent.ExchangeFilled)?.({
        player_id: 'exchange-party',
        order_id: 'order-1',
        lots: 3,
        price: 9
      })

      expect(party.send).toHaveBeenCalledWith(JSON.stringify({
        type: AppEvent.ExchangeFilled,
        order_id: 'order-1',
        lots: 3,
        price: 9
      }))
      expect(other.send).not.toHaveBeenCalled()
    })

    it('sends exchange:book-updated to the faction, at most once per 2 s per book', async () => {
      vi.useFakeTimers()
      try {
        const member = await connect('exchange-member', 'the_confederation')
        const foreigner = await connect('exchange-foreigner', 'the_ash_liturgy')
        const update = (resource: string) => capturedEventListeners.get(AppEvent.ExchangeBookUpdated)?.({
          faction_code: 'the_confederation',
          resource
        })

        update('plastic')
        update('plastic')
        update('plastic')
        update('plasma')
        expect(member.send).toHaveBeenCalledTimes(2)
        expect(member.send).toHaveBeenCalledWith(JSON.stringify({
          type: AppEvent.ExchangeBookUpdated,
          resource: 'plastic'
        }))
        expect(foreigner.send).not.toHaveBeenCalled()

        // The collapsed plastic updates go out once at the end of the window.
        vi.advanceTimersByTime(EXCHANGE_BOOK_UPDATE_THROTTLE_MS)
        expect(member.send).toHaveBeenCalledTimes(3)
        vi.advanceTimersByTime(EXCHANGE_BOOK_UPDATE_THROTTLE_MS)
        expect(member.send).toHaveBeenCalledTimes(3)
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('event routing to the addressed player only', () => {
    const connect = async (player_id: string, faction_code = 'the_confederation') => {
      (authorizeAuth as MockInstance).mockResolvedValueOnce({ player_id })
      ;(getPlayerFactionCode as unknown as MockInstance).mockResolvedValueOnce(faction_code)
      const mockWs = makeMockWs(WebSocket.OPEN)
      await gameConnectionHandler(mockWs, authRequest('valid-token'))
      return mockWs
    }
    const sentTypes = (ws: ReturnType<typeof makeMockWs>) => ws.send.mock.calls.map(([ raw ]) => JSON.parse(raw as string).type)

    const PLAYER_EVENTS = [
      AppEvent.BuildingQueueItemDropped,
      AppEvent.TechnologyQueueItemDropped,
      AppEvent.AllianceInvitationReceived,
      AppEvent.AllianceJoined,
      AppEvent.AllianceLeft,
      AppEvent.ReinforcementRecalled,
      AppEvent.ObjectiveUpdated,
      AppEvent.ObjectiveCompleted,
      AppEvent.ExpeditionEventPending,
      AppEvent.ExpeditionEventResolved,
      AppEvent.JournalFragmentAdded,
      AppEvent.SiteUpdated,
      AppEvent.RelicAcquired,
      AppEvent.RelicLost,
      AppEvent.RelicEffectStarted,
      AppEvent.RelicEffectEnded,
      AppEvent.RelicRebuildFinished,
      AppEvent.RelicStudyFinished,
      AppEvent.RelicAwakened,
      AppEvent.WorldEventCoverage,
      AppEvent.GuildBoostChanged,
      AppEvent.RouteUpdated,
      AppEvent.RouteDelivered,
      AppEvent.TerraformStarted,
      AppEvent.TerraformFinished,
      AppEvent.WorldFirstContact,
      AppEvent.FieldPostUpdated,
      AppEvent.TerritoryPost,
      AppEvent.TroopMovementUpdated,
      AppEvent.InterceptionUpdated,
      AppEvent.OccupationStarted,
      AppEvent.OccupationUpdated,
      AppEvent.OccupationEnded,
      AppEvent.MovementIncomingWithdrawn,
      AppEvent.TroopQueueItemDropped,
      AppEvent.TroopRecruitmentFinished,
      AppEvent.DefenseBuildUpdated,
      AppEvent.DefenseQueueItemDropped,
      AppEvent.DefenseBuildFinished,
    ]

    it.each(PLAYER_EVENTS)('sends %s to its player and to nobody else', async (event) => {
      const addressee = await connect(`to-${event}`)
      const bystander = await connect(`other-${event}`)

      capturedEventListeners.get(event)?.({
        player_id: `to-${event}`,
        city_id: 'city-1',
      })

      expect(sentTypes(addressee)).toEqual([ event ])
      expect(bystander.send).not.toHaveBeenCalled()
    })

    it.each([
      AppEvent.GuildJobUpdated,
      AppEvent.WorldMapRevealed,
      AppEvent.WorldKnowledgeChanged,
      AppEvent.WorldVisionChanged,
    ])('sends %s to each listed player', async (event) => {
      const first = await connect('listed-1')
      const second = await connect('listed-2')
      const bystander = await connect('not-listed')

      capturedEventListeners.get(event)?.({
        player_ids: [
          'listed-1',
          'listed-2',
          'offline',
        ],
      })

      expect(sentTypes(first)).toEqual([ event ])
      expect(sentTypes(second)).toEqual([ event ])
      expect(bystander.send).not.toHaveBeenCalled()
    })

    it.each([
      AppEvent.RelicWorldEffect,
      AppEvent.WorldEventUpdated,
      AppEvent.WorldEventHordeWave,
      AppEvent.WorldTerritoryUpdated,
      AppEvent.WorldRoadsUpdated,
      AppEvent.WorldSitesUpdated,
    ])('broadcasts %s to every connected player', async (event) => {
      const first = await connect('everyone-1', 'the_confederation')
      const second = await connect('everyone-2', 'the_ash_liturgy')

      capturedEventListeners.get(event)?.({ road_revision: 3 })

      expect(sentTypes(first)).toEqual([ event ])
      expect(sentTypes(second)).toEqual([ event ])
    })

    it('sends the latest world event score once per window', async () => {
      vi.useFakeTimers()
      const player = await connect('score-watcher')
      const score = (destroyed_ratio: number) => capturedEventListeners.get(AppEvent.WorldEventScoreUpdated)?.({
        world_event_id: 'event-1',
        destroyed_ratio,
        tier: 1,
      })

      score(0.1)
      score(0.2)
      score(0.3)
      vi.advanceTimersByTime(30_000)

      const scores = player.send.mock.calls.map(([ raw ]) => JSON.parse(raw as string).destroyed_ratio)
      expect(scores).toEqual([
        0.1,
        0.3,
      ])
    })

    it('tells only the faction about its guild board, at most once per window', async () => {
      vi.useFakeTimers()
      const member = await connect('board-member', 'the_confederation')
      const foreigner = await connect('board-foreigner', 'the_ash_liturgy')
      const update = () => capturedEventListeners.get(AppEvent.GuildBoardUpdated)?.({
        faction_code: 'the_confederation',
        guild_code: 'merchants',
      })

      update()
      update()
      expect(sentTypes(member)).toEqual([ AppEvent.GuildBoardUpdated ])
      vi.advanceTimersByTime(5_000)
      expect(sentTypes(member)).toEqual([
        AppEvent.GuildBoardUpdated,
        AppEvent.GuildBoardUpdated,
      ])
      expect(foreigner.send).not.toHaveBeenCalled()
    })

    it('warns the territory owner of a passage', async () => {
      const owner = await connect('territory-owner')
      capturedEventListeners.get(AppEvent.TerritoryPassage)?.({
        player_id: 'territory-owner',
        movement_id: 'movement-1',
      })
      expect(sentTypes(owner)).toEqual([ AppEvent.TerritoryPassage ])
    })
  })

  describe('admin observability socket', () => {
    it('forgets an admin socket once it closes', async () => {
      (authorizeAuth as MockInstance).mockResolvedValue({ player_id: 'admin-closing' })
      ;(isObservabilityAdmin as MockInstance).mockResolvedValue(true)
      const admin = makeMockWs(WebSocket.OPEN)
      await adminObservabilityConnectionHandler(admin, authRequest('valid-token'))

      admin._handlers.get('close')?.()
      capturedEventListeners.get(AppEvent.SystemPlayerStatsUpdated)?.({ generated_at: 1 })

      expect(admin.send).not.toHaveBeenCalled()
      expect(mockLogger.info).toHaveBeenCalledWith('admin observability disconnected', { player_id: 'admin-closing' })
    })

    it('closes with 4001 when the admin check fails', async () => {
      (authorizeAuth as MockInstance).mockResolvedValue({ player_id: 'admin-unknown' })
      ;(isObservabilityAdmin as MockInstance).mockRejectedValue(new Error('database:lost'))
      const admin = makeMockWs(WebSocket.OPEN)

      await adminObservabilityConnectionHandler(admin, authRequest('valid-token'))

      expect(admin.close).toHaveBeenCalledWith(4001, 'unauthorized')
    })

    it('logs an admin connection that fails after the gate', async () => {
      (authorizeAuth as MockInstance).mockResolvedValue({ player_id: 'admin-failing' })
      ;(isObservabilityAdmin as MockInstance).mockResolvedValue(true)
      const failure = new Error('socket gone')
      const admin = makeMockWs(WebSocket.OPEN)
      admin.send.mockImplementationOnce(() => {
        throw failure
      })
      admin.close.mockImplementationOnce(() => {
        throw failure
      })

      await adminObservabilityConnectionHandler(admin, authRequest('valid-token'))

      expect(mockLogger.error).toHaveBeenCalledWith('admin observability connection failed', { err: failure })
    })

    it('refuses an auth token longer than 512 characters', async () => {
      const ws = makeMockWs()
      await gameConnectionHandler(ws, authRequest('x'.repeat(513)))
      expect(ws.close).toHaveBeenCalledWith(4001, RequestError.TOKEN_NOT_FOUND)
      expect(authorizeAuth).not.toHaveBeenCalled()
    })
  })
})
