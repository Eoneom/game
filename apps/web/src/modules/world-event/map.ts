import type { WorldEventClearingView, WorldEventView } from '@eoneom/api-client'

import {
  effectLines,
  formatCountdown,
  formatSignedPercent,
  isFavourableEvent,
  resourceEffects,
  untilText,
  worldEventName,
} from '#world-event/translations'

/** « champignons +40 %, eau pure +20 % », « plasma +40 %, énergie solaire +50 % », « déplacements −20 %, plastique +25 % » (slice 076). */
const embellieEffects = (event: Pick<WorldEventView, 'effects'>): string => {
  const effects = event.effects
  if (!effects) return ''
  return [
    effects.movement_duration_multiplier !== undefined ? `déplacements ${formatSignedPercent(effects.movement_duration_multiplier)}` : null,
    resourceEffects(effects.resource_multipliers ?? {}) || null,
    effects.solar_multiplier !== undefined ? `énergie solaire ${formatSignedPercent(effects.solar_multiplier)}` : null,
  ].filter(Boolean).join(', ')
}

/** Hover line of an event on the map (slice 053): name, first effect (every effect of an Embellie, slice 076), time left. */
export const worldEventHoverLine = (event: WorldEventView, now: number): string => {
  const when = event.status === 'announced'
    ? `dans ${formatCountdown(event.starts_at - now)}`
    : `encore ${formatCountdown(event.ends_at - now)}`
  const effect = isFavourableEvent(event) ? embellieEffects(event) : effectLines(event, { dome: false })[0]
  return [ worldEventName(event), effect, when ].filter(Boolean).join(' — ')
}

/** « Trouée — ouverte par Joueur [TAG] · jusqu'à 16:40 » (slice 076). */
export const clearingHoverLine = (clearing: WorldEventClearingView, now: number): string =>
  `Trouée — ouverte par ${clearing.player_name}${clearing.alliance_tag ? ` [${clearing.alliance_tag}]` : ''} · ${untilText(clearing.ends_at, now)}`

/** A Trouée covers the cells within its Manhattan radius while it is open. */
export const clearingContains = (clearing: Pick<WorldEventClearingView, 'center' | 'radius' | 'starts_at' | 'ends_at'>, cell: { x: number, y: number }, now: number): boolean =>
  clearing.starts_at <= now && now < clearing.ends_at
  && Math.abs(clearing.center.x - cell.x) + Math.abs(clearing.center.y - cell.y) <= clearing.radius
