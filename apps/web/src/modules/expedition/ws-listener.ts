import {
  AppEvent,
  type ExpeditionEventPendingEventPayload,
  type JournalFragmentAddedEventPayload,
} from '@eoneom/api-client'
import { createElement } from 'react'
import { toast } from 'react-toastify'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { expeditionKeys } from '#expedition/hooks'
import { ExpeditionToastContent } from '#expedition/toast-content'
import { troopKeys } from '#troop/hooks'
import { reportKeys } from '#communication/report/hooks'
import { mapKeys } from '#map/hooks'

/** « Vos troupes attendent vos ordres — Bunker effondré (42, 57) » */
export const pendingToastText = (event: ExpeditionEventPendingEventPayload): string =>
  `Vos troupes attendent vos ordres — ${event.site_name} (${event.coordinates.x}, ${event.coordinates.y})`

/** « Nouveau fragment : “Inventaire du niveau −3” » */
export const fragmentToastText = (event: JournalFragmentAddedEventPayload): string => `Nouveau fragment : “${event.title}”`

/** Slice 049: toasts and cache refreshes for expeditions, the Journal and sites. */
export function registerExpeditionWsListeners(): void {
  wsClient.on<ExpeditionEventPendingEventPayload>(AppEvent.ExpeditionEventPending, event => {
    queryClient.invalidateQueries({ queryKey: expeditionKeys.pending })
    queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    toast.info(createElement(ExpeditionToastContent, {
      text: pendingToastText(event),
      label: 'Décider',
      to: `/expedition/${event.site_event_id}`,
    }), { toastId: `expedition-${event.site_event_id}`, autoClose: 10_000 })
  })

  wsClient.on(AppEvent.ExpeditionEventResolved, () => {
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
    toast.success(createElement(ExpeditionToastContent, {
      text: fragmentToastText(event),
      label: 'Lire',
      to: '/journal',
      search: { fragment: event.fragment_id },
    }), { toastId: `fragment-${event.fragment_id}`, autoClose: 8000 })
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
