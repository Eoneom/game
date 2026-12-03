import {
  AppEvent,
  type OccupationEndedEventPayload,
  type OccupationStartedEventPayload,
  type OccupationUpdatedEventPayload,
} from '@eoneom/api-client'

import { client } from '#helpers/api'
import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { pushRadio } from '#ui/radio/store'
import { formatDetail } from '#ui/shell/detail'
import { invalidateOccupations } from '#occupation/hooks'
import { ALERT_TEXTS, endedRadioText, placeLabel, startedRadioText } from '#occupation/format'

/** The session token outside React. */
const sessionToken = (): string | null => {
  try {
    return window.localStorage.getItem('token')
  } catch {
    return null
  }
}

const reportLink = (report_id: string | null) => report_id
  ? { action: 'Lire', link: { to: '/inbox/report', search: { detail: formatDetail('report', report_id) } } }
  : {}

/** The occupier's name for the owner's alert (« Rivebrune est occupée par … »); `null` when unreadable. */
const readStart = async (occupation_id: string): Promise<{ viewer_is_owner: boolean, occupier: string | null }> => {
  const token = sessionToken()
  if (!token) return { viewer_is_owner: false, occupier: null }
  try {
    const res = await client.occupation.get(token, { occupation_id })
    if (res.status !== 'ok' || !res.data) return { viewer_is_owner: false, occupier: null }
    return { viewer_is_owner: res.data.occupation.role === 'owner', occupier: res.data.occupation.occupier.name }
  } catch {
    return { viewer_is_owner: false, occupier: null }
  }
}

let registered = false

/**
 * Slice 070 §9: an occupation starts (ALERTE to the owner, RAPPORT to the occupier and the allies), its radio alerts
 * (resistance 75, coverage below 1, revolt or liberation, tribute full), and its end (RAPPORT). Every event refreshes
 * the occupations and the places' reads.
 */
export function registerOccupationWsListeners(): void {
  if (registered) return
  registered = true

  wsClient.on<OccupationStartedEventPayload>(AppEvent.OccupationStarted, payload => {
    invalidateOccupations(queryClient)
    void queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    void readStart(payload.occupation.id).then(({ viewer_is_owner, occupier }) => {
      pushRadio({
        channel: viewer_is_owner ? 'alerte' : 'rapport',
        text: startedRadioText(payload.occupation, viewer_is_owner ? payload.occupation.owner_player_id : null, occupier),
        ...reportLink(payload.report_id),
      })
    })
  })

  wsClient.on<OccupationUpdatedEventPayload>(AppEvent.OccupationUpdated, payload => {
    invalidateOccupations(queryClient)
    if (!payload.alert) return
    pushRadio({
      id: `occupation-${payload.occupation.id}-${payload.alert}`,
      channel: payload.alert === 'tribute_full' ? 'info' : 'alerte',
      text: ALERT_TEXTS[payload.alert](placeLabel(payload.occupation)),
    })
  })

  wsClient.on<OccupationEndedEventPayload>(AppEvent.OccupationEnded, payload => {
    invalidateOccupations(queryClient)
    void queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    pushRadio({
      channel: 'rapport',
      text: endedRadioText(payload.occupation, payload.reason),
      ...reportLink(payload.report_id),
    })
  })
}
