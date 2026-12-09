import { gameTimeScale } from '#shared/game-time-scale'

export const CITY_RESOURCES_GATHER_INTERVAL_MS = 5_000
export const OUTPOST_RESOURCES_GATHER_INTERVAL_MS = 5_000
export const REPORT_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000
export const CHAT_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000
/** Hourly `ranking.compute` snapshot (slice 034). */
export const RANKING_COMPUTE_INTERVAL_MS = 60 * 60 * 1000
/** Hourly `exchange.order.expire` (slice 035). */
export const EXCHANGE_ORDER_EXPIRE_INTERVAL_MS = 60 * 60 * 1000
export const SYSTEM_PLAYER_TICK_INTERVAL_MS = 60_000
/** Delay between chained combat round jobs; 0 = resolve all rounds in one burst. */
export const COMBAT_ROUND_INTERVAL_MS = 0

/** Real time between two `troop.upkeep` ticks: one game minute, at least 5 s (slice 077 §2.1). */
export const upkeepTickIntervalMs = (): number => Math.max(5_000, Math.round(60_000 / gameTimeScale))

/** Real time between two AI ticks: one game minute, at least 2 s (slice 058: the AI keeps pace with a scaled game). */
export const systemPlayerTickIntervalMs = (): number => Math.max(2_000, Math.round(SYSTEM_PLAYER_TICK_INTERVAL_MS / gameTimeScale))
