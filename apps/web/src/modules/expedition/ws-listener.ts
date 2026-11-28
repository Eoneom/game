import {
  AppEvent,
  type ExpeditionEventPendingEventPayload,
  type JournalFragmentAddedEventPayload,
} from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { expeditionKeys } from '#expedition/hooks'
import { troopKeys } from '#troop/hooks'
import { reportKeys } from '#communication/report/hooks'
import { mapKeys } from '#map/hooks'
import { pushRadio } from '#ui/radio/store'
import { burstOnDock } from '#ui/shell/completion'

/** « Vos troupes attendent vos ordres — Bunker effondré (42, 57) » */
export const pendingToastText = (event: ExpeditionEventPendingEventPayload): string =>
  `Vos troupes attendent vos ordres — ${event.site_name} (${event.coordinates.x}, ${event.coordinates.y})`

/** « Nouveau fragment : “Inventaire du niveau −3” » */
export const fragmentToastText = (event: JournalFragmentAddedEventPayload): string => `Nouveau fragment : “${event.title}”`

/** Slice 049: radio messages (slice 057) and cache refreshes for expeditions, the Journal and sites. */
export function registerExpeditionWsListeners(): void {
  wsClient.on<ExpeditionEventPendingEventPayload>(AppEvent.ExpeditionEventPending, event => {
    queryClient.invalidateQueries({ queryKey: expeditionKeys.pending })
    queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    // The troops wait for a choice that times out: an « ALERTE », kept until dismissed.
    pushRadio({
      id: `expedition-${event.site_event_id}`,
      channel: 'alerte',
      text: pendingToastText(event),
      action: 'Décider',
      link: { to: `/expedition/${event.site_event_id}` },
    })
  })

  wsClient.on(AppEvent.ExpeditionEventResolved, () => {
    burstOnDock('movements')
    queryClient.invalidateQueries({ queryKey: expeditionKeys.pending })
    queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
    queryClient.invalidateQueries({ queryKey: [ 'expedition', 'event' ] })
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    queryClient.invalidateQueries({ queryKey: [ 'movement' ] })
    queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
  })

  wsClient.on<JournalFragmentAddedEventPayload>(AppEvent.JournalFragmentAdded, event => {
    queryClient.invalidateQueries({ queryKey: expeditionKeys.journal })
    pushRadio({
      id: `fragment-${event.fragment_id}`,
      channel: 'monde',
      text: fragmentToastText(event),
      action: 'Lire',
      link: { to: '/journal', search: { fragment: event.fragment_id } },
    })
  })

  wsClient.on(AppEvent.SiteUpdated, () => {
    queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
    queryClient.invalidateQueries({ queryKey: expeditionKeys.journal })
  })

  wsClient.on(AppEvent.WorldSitesUpdated, () => {
    queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
  })

  wsClient.on(AppEvent.TroopMovementFinished, () => {
    queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
  })
}
