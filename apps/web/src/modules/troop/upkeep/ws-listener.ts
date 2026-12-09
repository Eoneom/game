import { AppEvent, UPKEEP_SHORTAGE_GRACE_HOURS, type UpkeepUpdatedPayload } from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { formatResourceAmount } from '#ui/resource/format'
import { cityKeys } from '#city/hooks'
import { reportKeys } from '#communication/report/hooks'
import { readStoredLocation } from '#location/storage'
import { pushRadio, type RadioInput, type RadioLink } from '#ui/radio/store'
import { upkeepKeys } from '#troop/upkeep/hooks'

/** Every upkeep message opens the troop page, where the « Entretien de l'armée » card sits (slice 077 §7). */
const upkeepLink = (): RadioLink | undefined => {
  const stored = readStoredLocation()
  if (!stored) return undefined
  return stored.kind === 'city' ? { to: `/city/${stored.id}/base/troop` } : { to: `/outpost/${stored.id}/troop` }
}

/** The radio line of an upkeep notice (§7), `null` when the tick only refreshes the figures. */
export const upkeepRadio = (payload: UpkeepUpdatedPayload): Omit<RadioInput, 'link'> | null => {
  switch (payload.alert) {
  case 'charged':
    return {
      id: 'upkeep-charged',
      channel: 'info',
      text: `Entretien des troupes : vos villes nourrissent désormais l'armée (−${formatResourceAmount('mushroom', Math.round(payload.rate_per_hour), 'compact')}/h).`,
    }
  case 'low_reserves':
    return {
      id: 'upkeep-low-reserves',
      channel: 'alerte',
      text: `Vivres : vos réserves de champignons tiendront encore ${Math.max(0, Math.floor(payload.reserves_hours ?? 0))} h.`,
    }
  case 'shortage':
    return {
      id: 'upkeep-shortage',
      channel: 'alerte',
      text: `Pénurie de vivres : l'entretien n'est plus payé. Premières désertions dans ${UPKEEP_SHORTAGE_GRACE_HOURS} h.`,
    }
  case 'desertion':
    return {
      id: 'upkeep-desertion',
      channel: 'alerte',
      text: `Désertions : ${payload.deserted} unité${payload.deserted > 1 ? 's ont' : ' a'} quitté vos rangs faute de vivres.`,
    }
  case 'restored':
    return {
      id: 'upkeep-restored',
      channel: 'rapport',
      text: 'Ravitaillement rétabli : vos troupes sont de nouveau nourries.',
    }
  default:
    return null
  }
}

export function registerUpkeepWsListeners(): void {
  wsClient.on<UpkeepUpdatedPayload>(AppEvent.UpkeepUpdated, (payload) => {
    queryClient.invalidateQueries({ queryKey: upkeepKeys.view })
    // The cities' shares (HUD net rate) and, after desertions, the garrisons.
    queryClient.invalidateQueries({ queryKey: [ 'city' ] })
    queryClient.invalidateQueries({ queryKey: cityKeys.all })
    if (payload.deserted > 0) {
      queryClient.invalidateQueries({ queryKey: [ 'troops' ] })
    }
    if (payload.report_id) {
      queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
      queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    }
    const radio = upkeepRadio(payload)
    if (radio) {
      pushRadio({ ...radio, link: upkeepLink() })
    }
  })
}
