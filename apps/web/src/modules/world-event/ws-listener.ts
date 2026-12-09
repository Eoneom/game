import {
  AppEvent,
  type WorldEventClearingEventPayload,
  type WorldEventClearingNoticeEventPayload,
  type WorldEventCoverageEventPayload,
  type WorldEventHordeWaveEventPayload,
  type WorldEventScoreUpdatedEventPayload,
  type WorldEventUpdatedEventPayload,
} from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { reportKeys } from '#communication/report/hooks'
import { troopKeys } from '#troop/hooks'
import { expeditionKeys } from '#expedition/hooks'
import { invalidateWorldEvents, worldEventKeys } from '#world-event/hooks'
import { HORDE_TIER_LABELS, WORLD_EVENT_NAMES, formatPercent, formatSignedPercent, untilText } from '#world-event/translations'
import { STORM_PRODUCTION_MULTIPLIER } from '@server-core/world-event/constant/rules'
import { pushRadio } from '#ui/radio/store'
import { formatCoordinates } from '#helpers/coordinates'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'

/** « Nouvel événement : Caravane marchande » when an event is announced (or starts without announcement). */
export const updatedToastText = (event: WorldEventUpdatedEventPayload): string | null => {
  const name = WORLD_EVENT_NAMES[event.code]
  if (event.status === 'announced' && name) return `Nouvel événement : ${name}`
  if (event.status === 'active' && event.kind === 'horde') return 'La Nuit des cendres commence'
  if (event.status === 'active' && name) return `Événement en cours : ${name}`
  return null
}

/** « Nuit des cendres : vague 3/6 en approche ». */
export const waveToastText = (event: WorldEventHordeWaveEventPayload): string =>
  `Nuit des cendres : vague ${event.wave}/${event.wave_count} en approche`

let last_tier = new Map<string, number>()

/** « Palier Argent atteint : 60 % des hordes repoussées », once per tier and event in this session. */
export const tierToastText = (event: WorldEventScoreUpdatedEventPayload): string | null => {
  const previous = last_tier.get(event.world_event_id) ?? 0
  last_tier.set(event.world_event_id, Math.max(previous, event.tier))
  if (event.tier <= previous || event.tier === 0) return null
  return `Palier ${HORDE_TIER_LABELS[event.tier as 1 | 2 | 3]} atteint : ${formatPercent(event.destroyed_ratio)} des hordes repoussées`
}

/**
 * « La tempête radioactive atteint Aube (12, 40) : production −30 %. », « La brume se lève sur Aube (12, 40). »: a
 * drifting cloud reached or left one of the player's settlements (slice 071 §4).
 */
export const coverageRadioText = (event: WorldEventCoverageEventPayload, now = Date.now()): string | null => {
  const place = `${event.location.name ?? 'Avant-poste'} ${formatCoordinates(event.coordinates)}`
  const city = event.location.kind === 'city'
  const reached = event.change === 'reached'
  // Slice 076: inside an open Trouée, the cloud does nothing there for now.
  const clearing = reached && event.clearing_until !== undefined ? `, mais la trouée tient ${untilText(event.clearing_until, now)}` : null
  switch (event.code) {
  case 'radioactive_storm': {
    if (!reached) return `La tempête radioactive quitte ${place}.`
    if (clearing) return `La tempête radioactive atteint ${place}${clearing}.`
    const multiplier = event.production_multiplier ?? STORM_PRODUCTION_MULTIPLIER
    const dome = multiplier > STORM_PRODUCTION_MULTIPLIER ? ' (Coupole antiradiations)' : ''
    // The radio lines keep a plain space before « % » (slice 071 copy).
    return `La tempête radioactive atteint ${place} : production ${formatSignedPercent(multiplier).replace(' ', ' ')}${dome}.`
  }
  case 'mist':
    if (!reached) return `La brume se lève sur ${place}.`
    return clearing ? `La brume recouvre ${place}${clearing}.` : `La brume recouvre ${place}.`
  case 'fertile_rain':
    if (!reached) return `La pluie fertile quitte ${place}.`
    return city
      ? `La pluie fertile atteint ${place} : champignons +40 %, eau pure +20 %.`
      : `La pluie fertile atteint ${place} : champignons +40 %.`
  case 'clear_sky':
    // The clear sky does nothing in an outpost: no line.
    if (!city) return null
    return reached
      ? `Le ciel se dégage au-dessus de ${place} : plasma +40 %, énergie solaire +50 %.`
      : `Les nuages se referment sur ${place}.`
  case 'tailwind':
    return reached
      ? `Un vent porteur souffle sur ${place} : déplacements −20 %, plastique +25 %.`
      : `Le vent porteur retombe sur ${place}.`
  default:
    return null
  }
}

/**
 * « Ensemencement réussi : trouée au-dessus de Aube (12, 40) jusqu'à 16:40. », « Joueur a ouvert une trouée au-dessus
 * de … », « La trouée se referme : la tempête retombe sur … » (slice 076).
 */
export const clearingNoticeText = (event: WorldEventClearingNoticeEventPayload, now = Date.now()): string => {
  const place = `${event.target.name ?? 'Avant-poste'} ${formatCoordinates(event.target.coordinates)}`
  if (event.change === 'closed') {
    return `La trouée se referme : ${event.code === 'mist' ? 'la brume' : 'la tempête'} retombe sur ${place}.`
  }
  const until = untilText(event.ends_at, now)
  return event.by_player_name
    ? `${event.by_player_name} a ouvert une trouée au-dessus de ${place} ${until}.`
    : `Ensemencement réussi : trouée au-dessus de ${place} ${until}.`
}

/** Test helper. */
export const resetTierToasts = (): void => {
  last_tier = new Map()
}

/** Slice 053: world events refresh the HUD badges, the page, the map and the incoming attacks; a few radio messages (« MONDE », « ALERTE »). */
export function registerWorldEventWsListeners(): void {
  wsClient.on<WorldEventUpdatedEventPayload>(AppEvent.WorldEventUpdated, event => {
    invalidateWorldEvents(queryClient)
    void queryClient.invalidateQueries({ queryKey: [ 'world', 'sites' ] })
    void queryClient.invalidateQueries({ queryKey: [ 'world', 'wreckage' ] })
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    // A story event may unlock a « Chroniques du monde » entry, which can make the Journal appear (slice 059).
    void queryClient.invalidateQueries({ queryKey: expeditionKeys.journal, exact: true })
    const text = updatedToastText(event)
    if (text) pushRadio({ id: `world-event-${event.world_event_id}-${event.status}`, channel: 'monde', text, link: { to: '/events' } })
  })

  wsClient.on<WorldEventHordeWaveEventPayload>(AppEvent.WorldEventHordeWave, event => {
    invalidateWorldEvents(queryClient)
    void queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
    void queryClient.invalidateQueries({ queryKey: worldEventKeys.horde(event.world_event_id) })
    pushRadio({ id: `horde-wave-${event.world_event_id}-${event.wave}`, channel: 'alerte', text: waveToastText(event), link: { to: '/events' } })
  })

  wsClient.on<WorldEventCoverageEventPayload>(AppEvent.WorldEventCoverage, event => {
    // Production (storm) and the incoming attacks a leaving mist uncovers.
    void queryClient.invalidateQueries({ queryKey: event.location.kind === 'city' ? cityKeys.detail(event.location.id) : outpostKeys.detail(event.location.id) })
    if (event.code === 'mist') void queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
    const text = coverageRadioText(event)
    if (text) {
      pushRadio({
        id: `world-event-coverage-${event.world_event_id}-${event.location.id}-${event.change}`,
        channel: 'monde',
        text,
        link: { to: '/events' },
      })
    }
  })

  // Slice 076: a Trouée opened somewhere: the map and the cards refetch; the launcher's stock was debited.
  wsClient.on<WorldEventClearingEventPayload>(AppEvent.WorldEventClearing, () => {
    invalidateWorldEvents(queryClient)
  })

  wsClient.on<WorldEventClearingNoticeEventPayload>(AppEvent.WorldEventClearingNotice, event => {
    void queryClient.invalidateQueries({ queryKey: event.target.kind === 'city' ? cityKeys.detail(event.target.id) : outpostKeys.detail(event.target.id) })
    if (event.change === 'opened') void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    if (event.code === 'mist') void queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
    pushRadio({
      id: `world-event-clearing-${event.world_event_id}-${event.target.id}-${event.change}`,
      channel: 'monde',
      text: clearingNoticeText(event),
      link: { to: '/events' },
    })
  })

  wsClient.on<WorldEventScoreUpdatedEventPayload>(AppEvent.WorldEventScoreUpdated, event => {
    void queryClient.invalidateQueries({ queryKey: worldEventKeys.list })
    void queryClient.invalidateQueries({ queryKey: worldEventKeys.horde(event.world_event_id) })
    const text = tierToastText(event)
    if (text) pushRadio({ id: `horde-tier-${event.world_event_id}-${event.tier}`, channel: 'monde', text, link: { to: '/events' } })
  })
}
