import { RequestError } from '@eoneom/api-client'
import {
  WebSocketServer, WebSocket, RawData
} from 'ws'
import {
  IncomingMessage, Server
} from 'http'
import { authorizeAuth } from '#app/command/auth/authorize'
import { isObservabilityAdmin } from '#app/query/admin/observability-access'
import { getPlayerFactionCode } from '#app/query/player/faction'
import { AppEventBus } from '#app/event-bus'
import { AppLogger } from '#app/port/logger'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { now } from '#shared/time'
import { isAllowedOrigin } from '#web/config'

/** Game socket path (slice 062: no longer any path, and no token in the URL). */
export const GAME_WS_PATH = '/ws'
export const ADMIN_OBSERVABILITY_WS_PATH = '/admin/observability/ws'
/** The client must send `{ "type": "auth", "token": "…" }` within this delay after opening (slice 062). */
export const WS_AUTH_TIMEOUT_MS = 5_000
/** Largest incoming message; bigger ones close the socket (1009). Clients send nothing but the auth message. */
export const WS_MAX_PAYLOAD_BYTES = 4 * 1024
/** Close codes and reasons of the connection gate (slices 017, 062). */
const WS_UNAUTHORIZED_CLOSE_CODE = 4001
const WS_FORBIDDEN_CLOSE_CODE = 4003
const WS_ORIGIN_FORBIDDEN_REASON = 'origin:forbidden'

const game_connections = new Map<string, WebSocket>()
/** Faction of each connected player, for faction chat fan-out (slice 032). */
const game_connection_factions = new Map<string, FactionCode>()
const admin_observability_connections = new Map<string, WebSocket>()

/** Sends one message to several connected players (chat fan-out, slice 032). */
function sendToGamePlayers(
  message: Record<string, unknown>,
  is_recipient: (player_id: string) => boolean
): void {
  const data = JSON.stringify(message)
  game_connections.forEach((ws, player_id) => {
    if (ws.readyState === WebSocket.OPEN && is_recipient(player_id)) {
      ws.send(data)
    }
  })
}

/** `exchange:book-updated` goes out at most once per 2 s per faction book (slice 035). */
export const EXCHANGE_BOOK_UPDATE_THROTTLE_MS = 2000

/** `world-event:score-updated` goes out at most once per 30 s per event (slice 053). */
const WORLD_EVENT_SCORE_THROTTLE_MS = 30_000

/** `guild:board-updated` goes out at most once per 5 s per board (slice 056). */
const GUILD_BOARD_UPDATE_THROTTLE_MS = 5_000

/** `world:sites-updated` goes out at most once per 10 s (slice 049). */
const WORLD_SITES_UPDATE_THROTTLE_MS = 10_000

/**
 * Leading-edge throttle per key: the first call runs at once; calls during the next `interval_ms` collapse into one
 * trailing run at the end of the window.
 */
type ThrottleWindow = { pending: (() => void) | null }

function createKeyedThrottle(interval_ms: number): (key: string, run: () => void) => void {
  const windows: Map<string, ThrottleWindow> = new Map()
  const open = (key: string) => {
    const window: ThrottleWindow = { pending: null }
    windows.set(key, window)
    setTimeout(() => {
      windows.delete(key)
      if (window.pending) {
        const pending = window.pending
        open(key)
        pending()
      }
    }, interval_ms)
  }
  return (key, run) => {
    const window = windows.get(key)
    if (window) {
      window.pending = run
      return
    }
    open(key)
    run()
  }
}

async function authorizeWsPlayerId(token: string): Promise<string> {
  const { player_id } = await authorizeAuth({
    token,
    action_at: now()
  })
  return player_id
}

/** The token of a `{ "type": "auth", "token": "…" }` message, `null` for anything else. */
function parseWsAuthMessage(data: RawData | string): string | null {
  try {
    const message = JSON.parse(data.toString())
    if (message?.type !== 'auth' || typeof message.token !== 'string') {
      return null
    }
    const token = message.token.trim()
    return token.length > 0 && token.length <= 512 ? token : null
  } catch {
    return null
  }
}

/**
 * Connection gate shared by both sockets (slice 062): the upgrade must come from `WEB_ORIGIN` (else close 4003), then
 * the first client message must be the auth message carrying a valid session token, within `WS_AUTH_TIMEOUT_MS`
 * (else close 4001). Every later client message is ignored. Resolves with the player id, or `null` once closed.
 */
function authenticateWsConnection(ws: WebSocket, req: IncomingMessage): Promise<string | null> {
  // Without an `error` listener a protocol error (e.g. a message over `maxPayload`) would crash the process; `ws`
  // closes the socket itself (1009, 1002…) right after emitting it.
  ws.on('error', () => undefined)

  return new Promise((resolve) => {
    if (!isAllowedOrigin(req.headers?.origin)) {
      ws.close(WS_FORBIDDEN_CLOSE_CODE, WS_ORIGIN_FORBIDDEN_REASON)
      resolve(null)
      return
    }

    let state: 'waiting' | 'checking' | 'done' = 'waiting'
    const finish = (player_id: string | null, close?: { code: number, reason: string }) => {
      clearTimeout(timer)
      state = 'done'
      if (close) {
        ws.close(close.code, close.reason)
      }
      resolve(player_id)
    }
    const timer = setTimeout(() => {
      if (state !== 'done') {
        finish(null, {
          code: WS_UNAUTHORIZED_CLOSE_CODE,
          reason: RequestError.TOKEN_NOT_FOUND
        })
      }
    }, WS_AUTH_TIMEOUT_MS)

    const onAuthMessage = async (data: RawData) => {
      if (state !== 'waiting') {
        return
      }
      state = 'checking'
      const token = parseWsAuthMessage(data)
      if (!token) {
        finish(null, {
          code: WS_UNAUTHORIZED_CLOSE_CODE,
          reason: RequestError.TOKEN_NOT_FOUND
        })
        return
      }
      try {
        finish(await authorizeWsPlayerId(token))
      } catch {
        finish(null, {
          code: WS_UNAUTHORIZED_CLOSE_CODE,
          reason: 'unauthorized'
        })
      }
    }
    // `void`: a failed authorization is caught above and closes the socket; nothing else in it rejects.
    ws.on('message', (data: RawData) => {
      void onAuthMessage(data)
    })
  })
}

export function setupWebSocketServer(
  server: Server,
  {
    eventBus,
    logger
  }: {
    eventBus: AppEventBus
    logger: AppLogger
  }
): void {
  const game_wss = new WebSocketServer({
    noServer: true,
    maxPayload: WS_MAX_PAYLOAD_BYTES
  })
  const admin_observability_wss = new WebSocketServer({
    noServer: true,
    maxPayload: WS_MAX_PAYLOAD_BYTES
  })

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '', 'http://localhost').pathname
    const wss = pathname === ADMIN_OBSERVABILITY_WS_PATH
      ? admin_observability_wss
      : pathname === GAME_WS_PATH ? game_wss : null

    if (!wss) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request)
    })
  })

  const onGameConnection = async (ws: WebSocket, req: IncomingMessage) => {
    const player_id = await authenticateWsConnection(ws, req)
    if (!player_id) {
      return
    }

    const connected_player_id = player_id
    game_connections.set(connected_player_id, ws)
    logger.info('game player connected', { player_id: connected_player_id })
    ws.send(JSON.stringify({ type: 'auth:ok' }))

    ws.on('close', () => {
      if (game_connections.get(connected_player_id) === ws) {
        game_connections.delete(connected_player_id)
        game_connection_factions.delete(connected_player_id)
      }
      logger.info('game player disconnected', { player_id: connected_player_id })
    })

    try {
      const faction_code = await getPlayerFactionCode({ player_id })
      if (game_connections.get(player_id) === ws) {
        game_connection_factions.set(player_id, faction_code)
      }
    } catch (err) {
      // Without a faction the player still gets every event except faction chat.
      logger.warn('game player faction unavailable', {
        player_id,
        err
      })
    }
  }
  game_wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    onGameConnection(ws, req).catch((err: unknown) => {
      logger.error('game connection failed', { err })
    })
  })

  const onAdminObservabilityConnection = async (ws: WebSocket, req: IncomingMessage) => {
    const player_id = await authenticateWsConnection(ws, req)
    if (!player_id) {
      return
    }

    try {
      const is_admin = await isObservabilityAdmin({ player_id })
      if (!is_admin) {
        ws.close(WS_FORBIDDEN_CLOSE_CODE, 'forbidden')
        return
      }

      admin_observability_connections.set(player_id, ws)
      logger.info('admin observability connected', { player_id })
      ws.send(JSON.stringify({ type: 'auth:ok' }))

      ws.on('close', () => {
        if (admin_observability_connections.get(player_id) === ws) {
          admin_observability_connections.delete(player_id)
        }
        logger.info('admin observability disconnected', { player_id })
      })
    } catch {
      ws.close(WS_UNAUTHORIZED_CLOSE_CODE, 'unauthorized')
    }
  }
  admin_observability_wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    onAdminObservabilityConnection(ws, req).catch((err: unknown) => {
      logger.error('admin observability connection failed', { err })
    })
  })


  eventBus.on(AppEvent.CityResourcesGathered, ({
    city_id, player_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.CityResourcesGathered,
        city_id
      }))
    }
  })

  eventBus.on(AppEvent.BuildingUpgradeFinished, ({
    city_id, player_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.BuildingUpgradeFinished,
        city_id
      }))
    }
  })

  eventBus.on(AppEvent.BuildingQueueItemDropped, ({
    player_id,
    city_id,
    building_code,
    error_code
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.BuildingQueueItemDropped,
        city_id,
        building_code,
        error_code
      }))
    }
  })

  eventBus.on(AppEvent.TechnologyResearchFinished, ({ player_id }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: AppEvent.TechnologyResearchFinished }))
    }
  })

  eventBus.on(AppEvent.TechnologyQueueItemDropped, ({
    player_id,
    city_id,
    technology_code,
    error_code
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.TechnologyQueueItemDropped,
        city_id,
        technology_code,
        error_code
      }))
    }
  })

  eventBus.on(AppEvent.TroopMovementFinished, ({ player_id }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: AppEvent.TroopMovementFinished }))
    }
  })

  eventBus.on(AppEvent.BattleFinished, ({
    player_id, report_id, perspective, winner
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.BattleFinished,
        player_id,
        report_id,
        perspective,
        winner,
      }))
    }
  })

  eventBus.on(AppEvent.MovementIncoming, ({
    player_id, movement_id, arrive_at
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.MovementIncoming,
        player_id,
        movement_id,
        arrive_at,
      }))
    }
  })

  eventBus.on(AppEvent.MailReceived, ({
    player_id, mail_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.MailReceived,
        mail_id,
      }))
    }
  })

  eventBus.on(AppEvent.ChatMessage, ({
    channel, faction_code, member_ids, excluded_player_ids, message
  }) => {
    const excluded = new Set(excluded_player_ids)
    const members = member_ids ? new Set(member_ids) : null
    sendToGamePlayers(
      {
        type: AppEvent.ChatMessage,
        channel,
        message,
      },
      (player_id) => !excluded.has(player_id)
        && (faction_code === null || game_connection_factions.get(player_id) === faction_code)
        && (members === null || members.has(player_id))
    )
  })

  eventBus.on(AppEvent.AllianceUpdated, ({
    player_ids, alliance_id
  }) => {
    const recipients = new Set(player_ids)
    sendToGamePlayers(
      {
        type: AppEvent.AllianceUpdated,
        alliance_id,
      },
      (player_id) => recipients.has(player_id)
    )
  })

  eventBus.on(AppEvent.AllianceInvitationReceived, ({
    player_id, invitation_id, alliance_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.AllianceInvitationReceived,
        invitation_id,
        alliance_id,
      }))
    }
  })

  eventBus.on(AppEvent.AllianceApplicationReceived, ({
    player_ids, application_id, alliance_id
  }) => {
    const recipients = new Set(player_ids)
    sendToGamePlayers(
      {
        type: AppEvent.AllianceApplicationReceived,
        application_id,
        alliance_id,
      },
      (player_id) => recipients.has(player_id)
    )
  })

  eventBus.on(AppEvent.AllianceJoined, ({
    player_id, alliance_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.AllianceJoined,
        alliance_id,
      }))
    }
  })

  eventBus.on(AppEvent.AllianceLeft, ({
    player_id, alliance_id, reason
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.AllianceLeft,
        alliance_id,
        reason,
      }))
    }
  })

  eventBus.on(AppEvent.ReinforcementArrived, ({
    player_id, city_id, owner_player_id, report_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.ReinforcementArrived,
        city_id,
        owner_player_id,
        report_id,
      }))
    }
  })

  eventBus.on(AppEvent.ReinforcementRecalled, ({
    player_id, city_id, owner_player_id, movement_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.ReinforcementRecalled,
        city_id,
        owner_player_id,
        movement_id,
      }))
    }
  })

  eventBus.on(AppEvent.ExchangeFilled, ({
    player_id, order_id, lots, price
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.ExchangeFilled,
        order_id,
        lots,
        price,
      }))
    }
  })

  const throttleBookUpdate = createKeyedThrottle(EXCHANGE_BOOK_UPDATE_THROTTLE_MS)
  // Slice 052: badge count and toasts; `objective:progressed` stays internal.
  eventBus.on(AppEvent.ObjectiveUpdated, ({
    player_id, claimable_count
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.ObjectiveUpdated,
        claimable_count,
      }))
    }
  })

  eventBus.on(AppEvent.ObjectiveCompleted, ({
    player_id, kind, code, tier
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.ObjectiveCompleted,
        kind,
        code,
        tier,
      }))
    }
  })

  // Slice 049: expeditions, Journal and sites.
  const sendToPlayer = (player_id: string, message: Record<string, unknown>) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message))
    }
  }

  eventBus.on(AppEvent.ExpeditionEventPending, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.ExpeditionEventPending,
    ...payload,
  }))

  eventBus.on(AppEvent.ExpeditionEventResolved, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.ExpeditionEventResolved,
    ...payload,
  }))

  eventBus.on(AppEvent.JournalFragmentAdded, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.JournalFragmentAdded,
    ...payload,
  }))

  eventBus.on(AppEvent.SiteUpdated, ({
    player_id, site_id
  }) => sendToPlayer(player_id, {
    type: AppEvent.SiteUpdated,
    site_id,
  }))

  // Slice 050: relics. The world effect broadcast carries a flavour line only, never the holder.
  for (const event of [
    AppEvent.RelicAcquired,
    AppEvent.RelicLost,
    AppEvent.RelicEffectStarted,
    AppEvent.RelicEffectEnded,
    AppEvent.RelicRebuildFinished,
    AppEvent.RelicStudyFinished,
    AppEvent.RelicAwakened,
  ] as const) {
    eventBus.on(event, ({
      player_id, ...payload
    }: { player_id: string } & Record<string, unknown>) => sendToPlayer(player_id, {
      type: event,
      ...payload,
    }))
  }

  eventBus.on(AppEvent.RelicWorldEffect, ({
    relic_code, message
  }) => sendToGamePlayers({
    type: AppEvent.RelicWorldEffect,
    relic_code,
    message,
  }, () => true))

  // Slice 053: world events go to every connected player; the horde score is throttled per event.
  eventBus.on(AppEvent.WorldEventUpdated, payload => sendToGamePlayers({
    type: AppEvent.WorldEventUpdated,
    ...payload,
  }, () => true))

  // Slice 071: a drifting cloud reached or left one of the player's settlements (radio « MONDE »).
  eventBus.on(AppEvent.WorldEventCoverage, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.WorldEventCoverage,
    ...payload,
  }))

  // Slice 076: a Trouée opened (map, cards); the notices go to the launcher and the target's owner.
  eventBus.on(AppEvent.WorldEventClearing, payload => sendToGamePlayers({
    type: AppEvent.WorldEventClearing,
    ...payload,
  }, () => true))

  eventBus.on(AppEvent.WorldEventClearingNotice, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.WorldEventClearingNotice,
    ...payload,
  }))

  eventBus.on(AppEvent.WorldEventHordeWave, payload => sendToGamePlayers({
    type: AppEvent.WorldEventHordeWave,
    ...payload,
  }, () => true))

  const throttleScoreUpdate = createKeyedThrottle(WORLD_EVENT_SCORE_THROTTLE_MS)
  const latest_scores = new Map<string, { destroyed_ratio: number, tier: number }>()
  eventBus.on(AppEvent.WorldEventScoreUpdated, ({
    world_event_id, destroyed_ratio, tier
  }) => {
    latest_scores.set(world_event_id, {
      destroyed_ratio,
      tier,
    })
    throttleScoreUpdate(world_event_id, () => {
      const latest = latest_scores.get(world_event_id)
      sendToGamePlayers({
        type: AppEvent.WorldEventScoreUpdated,
        world_event_id,
        destroyed_ratio: latest?.destroyed_ratio ?? destroyed_ratio,
        tier: latest?.tier ?? tier,
      }, () => true)
    })
  })

  // Slice 056: guilds. The board update goes to the board's faction (anyone may post there), throttled per board.
  eventBus.on(AppEvent.GuildBoostChanged, ({
    player_id, boost_steps
  }) => sendToPlayer(player_id, {
    type: AppEvent.GuildBoostChanged,
    boost_steps,
  }))
  eventBus.on(AppEvent.GuildJobUpdated, ({
    player_ids, job_id, status
  }) => {
    for (const player_id of player_ids) {
      sendToPlayer(player_id, {
        type: AppEvent.GuildJobUpdated,
        job_id,
        status,
      })
    }
  })
  const throttleBoardUpdate = createKeyedThrottle(GUILD_BOARD_UPDATE_THROTTLE_MS)
  eventBus.on(AppEvent.GuildBoardUpdated, ({
    faction_code, guild_code
  }) => {
    throttleBoardUpdate(`${faction_code}:${guild_code}`, () => sendToGamePlayers(
      {
        type: AppEvent.GuildBoardUpdated,
        guild_code,
      },
      (player_id) => game_connection_factions.get(player_id) === faction_code
    ))
  })
  // Slice 061: resource routes, to their owner; deliveries to the ally who received the cargo.
  eventBus.on(AppEvent.RouteUpdated, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.RouteUpdated,
    ...payload,
  }))
  eventBus.on(AppEvent.RouteDelivered, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.RouteDelivered,
    ...payload,
  }))
  // Slice 060: terraforming, to the settlement's owner.
  eventBus.on(AppEvent.TerraformStarted, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.TerraformStarted,
    ...payload,
  }))
  eventBus.on(AppEvent.TerraformFinished, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.TerraformFinished,
    ...payload,
  }))
  // Slice 064: the fog. Map reveals to the revealer and their allies; knowledge and vision changes; first contacts and
  // field posts to their owner.
  eventBus.on(AppEvent.WorldMapRevealed, ({
    player_ids, ...payload
  }) => {
    for (const player_id of player_ids) {
      sendToPlayer(player_id, {
        type: AppEvent.WorldMapRevealed,
        ...payload,
        sites_found: player_id === payload.revealer_id ? payload.sites_found : [],
      })
    }
  })
  eventBus.on(AppEvent.WorldKnowledgeChanged, ({ player_ids }) => {
    for (const player_id of player_ids) {
      sendToPlayer(player_id, { type: AppEvent.WorldKnowledgeChanged })
    }
  })
  eventBus.on(AppEvent.WorldVisionChanged, ({ player_ids }) => {
    for (const player_id of player_ids) {
      sendToPlayer(player_id, { type: AppEvent.WorldVisionChanged })
    }
  })
  eventBus.on(AppEvent.WorldFirstContact, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.WorldFirstContact,
    ...payload,
  }))
  eventBus.on(AppEvent.FieldPostUpdated, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.FieldPostUpdated,
    ...payload,
  }))
  // Slice 065: passage alerts to the territory owner; territory changes broadcast with their bounds.
  eventBus.on(AppEvent.TerritoryPassage, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.TerritoryPassage,
    player_id,
    ...payload,
  }))
  // Slice 068: movement control, interceptions, stationing alerts.
  eventBus.on(AppEvent.TerritoryPost, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.TerritoryPost,
    player_id,
    ...payload,
  }))
  eventBus.on(AppEvent.TroopMovementUpdated, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.TroopMovementUpdated,
    ...payload,
  }))
  eventBus.on(AppEvent.InterceptionUpdated, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.InterceptionUpdated,
    ...payload,
  }))
  // Slice 077: troop upkeep.
  eventBus.on(AppEvent.UpkeepUpdated, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.UpkeepUpdated,
    ...payload,
  }))
  // Slice 070: occupations.
  eventBus.on(AppEvent.OccupationStarted, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.OccupationStarted,
    ...payload,
  }))
  eventBus.on(AppEvent.OccupationUpdated, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.OccupationUpdated,
    ...payload,
  }))
  eventBus.on(AppEvent.OccupationEnded, ({
    player_id, ...payload
  }) => sendToPlayer(player_id, {
    type: AppEvent.OccupationEnded,
    ...payload,
  }))
  eventBus.on(AppEvent.MovementIncomingWithdrawn, ({
    player_id, movement_id
  }) => sendToPlayer(player_id, {
    type: AppEvent.MovementIncomingWithdrawn,
    player_id,
    movement_id,
  }))
  eventBus.on(AppEvent.WorldTerritoryUpdated, (bounds) => sendToGamePlayers({
    type: AppEvent.WorldTerritoryUpdated,
    ...bounds,
  }, () => true))
  eventBus.on(AppEvent.WorldRoadsUpdated, ({ road_revision }) => sendToGamePlayers({
    type: AppEvent.WorldRoadsUpdated,
    road_revision,
  }, () => true))

  const throttleSitesUpdate = createKeyedThrottle(WORLD_SITES_UPDATE_THROTTLE_MS)
  eventBus.on(AppEvent.WorldSitesUpdated, () => {
    throttleSitesUpdate('world', () => sendToGamePlayers({ type: AppEvent.WorldSitesUpdated }, () => true))
  })

  eventBus.on(AppEvent.ExchangeBookUpdated, ({
    faction_code, resource
  }) => {
    throttleBookUpdate(`${faction_code}:${resource}`, () => sendToGamePlayers(
      {
        type: AppEvent.ExchangeBookUpdated,
        resource,
      },
      (player_id) => game_connection_factions.get(player_id) === faction_code
    ))
  })

  eventBus.on(AppEvent.TroopRecruitmentUpdated, ({
    city_id, player_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.TroopRecruitmentUpdated,
        city_id
      }))
    }
  })

  eventBus.on(AppEvent.TroopQueueItemDropped, ({
    player_id,
    city_id,
    troop_code,
    error_code
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.TroopQueueItemDropped,
        city_id,
        troop_code,
        error_code
      }))
    }
  })

  // Slice 078: once per batch, the one notification (the per-unit events only refresh).
  eventBus.on(AppEvent.TroopRecruitmentFinished, (payload) => {
    const ws = game_connections.get(payload.player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.TroopRecruitmentFinished,
        ...payload,
      }))
    }
  })

  eventBus.on(AppEvent.DefenseBuildFinished, (payload) => {
    const ws = game_connections.get(payload.player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.DefenseBuildFinished,
        ...payload,
      }))
    }
  })

  eventBus.on(AppEvent.DefenseBuildUpdated, ({
    city_id, player_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.DefenseBuildUpdated,
        city_id
      }))
    }
  })

  eventBus.on(AppEvent.DefenseQueueItemDropped, ({
    player_id,
    city_id,
    defense_code,
    error_code
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.DefenseQueueItemDropped,
        city_id,
        defense_code,
        error_code
      }))
    }
  })

  eventBus.on(AppEvent.OutpostCreated, ({ player_id }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: AppEvent.OutpostCreated }))
    }
  })

  eventBus.on(AppEvent.OutpostDeleted, ({
    player_id, outpost_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.OutpostDeleted,
        outpost_id
      }))
    }
  })

  eventBus.on(AppEvent.OutpostResourcesGathered, ({
    outpost_id, player_id
  }) => {
    const ws = game_connections.get(player_id)
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: AppEvent.OutpostResourcesGathered,
        outpost_id
      }))
    }
  })

  eventBus.on(AppEvent.SystemPlayerActionCommitted, (payload) => {
    for (const [ admin_player_id, ws ] of admin_observability_connections) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: AppEvent.SystemPlayerActionCommitted,
          committed_at: payload.committed_at,
          player_id: payload.player_id,
          player_name: payload.player_name,
          tick_index: payload.tick_index,
          outcome: payload.outcome,
          attempts: payload.attempts,
          summary: payload.summary,
          committed_actions: payload.committed_actions,
          payload: payload.payload,
        }))
      } else {
        admin_observability_connections.delete(admin_player_id)
      }
    }
  })

  eventBus.on(AppEvent.SystemPlayerStatsUpdated, (snapshot) => {
    for (const [ admin_player_id, ws ] of admin_observability_connections) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: AppEvent.SystemPlayerStatsUpdated,
          ...snapshot,
        }))
      } else {
        admin_observability_connections.delete(admin_player_id)
      }
    }
  })
}
