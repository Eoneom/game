import {
  AppEvent,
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
import { HORDE_TIER_LABELS, WORLD_EVENT_NAMES, formatPercent } from '#world-event/translations'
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
export const coverageRadioText = (event: WorldEventCoverageEventPayload): string | null => {
  const place = `${event.location.name ?? 'Avant-poste'} ${formatCoordinates(event.coordinates)}`
  if (event.code === 'radioactive_storm') {
    return event.change === 'reached'
      ? `La tempête radioactive atteint ${place} : production −30 %.`
      : `La tempête radioactive quitte ${place}.`
  }
  if (event.code === 'mist') {
    return event.change === 'reached' ? `La brume recouvre ${place}.` : `La brume se lève sur ${place}.`
  }
  return null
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

  wsClient.on<WorldEventScoreUpdatedEventPayload>(AppEvent.WorldEventScoreUpdated, event => {
    void queryClient.invalidateQueries({ queryKey: worldEventKeys.list })
    void queryClient.invalidateQueries({ queryKey: worldEventKeys.horde(event.world_event_id) })
    const text = tierToastText(event)
    if (text) pushRadio({ id: `horde-tier-${event.world_event_id}-${event.tier}`, channel: 'monde', text, link: { to: '/events' } })
  })
}
