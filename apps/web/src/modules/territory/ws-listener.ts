import {
  AppEvent,
  type TerritoryPassageEventPayload,
  type TerritoryPostEventPayload,
  type WorldTerritoryUpdatedEventPayload,
} from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { reportKeys } from '#communication/report/hooks'
import { disableRadioExtra, pushRadio } from '#ui/radio/store'
import { formatDetail } from '#ui/shell/detail'
import { PASSAGE_GONE, SHOW_ON_MAP, passageRadioText, postRadioText } from '#territory/format'
import { fetchPassagePosition, territoryKeyIntersects } from '#territory/hooks'

/** The radio id of a passage report: grouped passages replace the message in place (slice 065 §6). */
const passageRadioId = (report_id: string): string => `territory-passage-${report_id}`

/** The session token outside React (the radio button runs from the store). */
const sessionToken = (): string | null => {
  try {
    return window.localStorage.getItem('token')
  } catch {
    return null
  }
}

/**
 * « Passage hostile sur votre territoire » (ALERTE) with « Voir sur la carte » on the latest movement and « Lire » to
 * the report. « Voir sur la carte » turns disabled once the server answers `territory:passage-not-visible`.
 */
const pushPassageRadio = (payload: TerritoryPassageEventPayload): string => {
  const id = passageRadioId(payload.report_id)
  return pushRadio({
    id,
    channel: 'alerte',
    text: passageRadioText(payload),
    action: 'Lire',
    link: { to: '/inbox/report', search: { detail: formatDetail('report', payload.report_id) } },
    extra: {
      label: SHOW_ON_MAP,
      run: async ({ showOnMap }) => {
        const token = sessionToken()
        if (!token) return
        const coordinates = await fetchPassagePosition(token, payload.movement_id).catch(() => undefined)
        if (coordinates) showOnMap(coordinates)
        else if (coordinates === null) disableRadioExtra(id, PASSAGE_GONE)
      },
    },
  })
}

/**
 * « Des troupes de [TAG] Joueur stationnent sur votre territoire en (x, y) » (slice 068 §4.4, ALERTE), replaced in place
 * when grouped (id `territory-post-<report_id>`), with « Voir sur la carte » on the latest post and « Lire ».
 */
const pushTerritoryPostRadio = (payload: TerritoryPostEventPayload): string => pushRadio({
  id: `territory-post-${payload.report_id}`,
  channel: 'alerte',
  text: postRadioText(payload),
  action: 'Lire',
  link: { to: '/inbox/report', search: { detail: formatDetail('report', payload.report_id) } },
  extra: {
    label: SHOW_ON_MAP,
    run: ({ showOnMap }) => showOnMap(payload.coordinates),
  },
})

let registered = false

/** Slice 065: passage alerts on the radio; territory changes refresh the map and the send wizard's cell reads. */
export function registerTerritoryWsListeners(): void {
  if (registered) return
  registered = true

  wsClient.on<TerritoryPassageEventPayload>(AppEvent.TerritoryPassage, payload => {
    void queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    void queryClient.invalidateQueries({ queryKey: reportKeys.detail(payload.report_id) })
    pushPassageRadio(payload)
  })

  wsClient.on<TerritoryPostEventPayload>(AppEvent.TerritoryPost, payload => {
    void queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    void queryClient.invalidateQueries({ queryKey: reportKeys.detail(payload.report_id) })
    pushTerritoryPostRadio(payload)
  })

  wsClient.on<WorldTerritoryUpdatedEventPayload>(AppEvent.WorldTerritoryUpdated, bounds => {
    void queryClient.invalidateQueries({ predicate: query => territoryKeyIntersects(query.queryKey, bounds) })
    void queryClient.invalidateQueries({ queryKey: [ 'world', 'destination-info' ] })
  })
}
