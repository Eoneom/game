import {
  AppEvent,
  type RouteDeliveredEventPayload,
  type RouteItem,
  type RouteUpdatedEventPayload,
} from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { reportKeys } from '#communication/report/hooks'
import { readStoredLocation } from '#location/storage'
import { invalidateRoutes, routeKeys } from '#route/hooks'
import { RoutePauseReasonLabels, formatAmounts } from '#route/format'
import { pushRadio, type RadioLink } from '#ui/radio/store'
import { formatDetail } from '#ui/shell/detail'

/** The « Routes » tab of the current location's movements with the route in the detail panel. */
const routeLink = (route_id: string): RadioLink | undefined => {
  const stored = readStoredLocation()
  return stored
    ? { to: `/${stored.kind}/${stored.id}/world/movement`, search: { tab: 'routes', detail: formatDetail('route', route_id) } }
    : undefined
}

const routeName = (route_id: string): string => {
  const routes = queryClient.getQueryData<RouteItem[]>(routeKeys.list)
  return routes?.find(route => route.id === route_id)?.name ?? 'une route'
}

/** Radio message of a route paused by the game: ALERTE for a lost convoy, INFO otherwise (slice 061 §7). */
export const routePausedRadio = (event: RouteUpdatedEventPayload, name: string): Parameters<typeof pushRadio>[0] | null => {
  if (event.event !== 'paused' || !event.pause_reason || event.pause_reason === 'player') return null
  if (event.pause_reason === 'convoy_lost') {
    return {
      id: `route-lost-${event.route_id}`,
      channel: 'alerte',
      text: `Convoi perdu sur la route « ${name} » : route en pause`,
      action: event.report_id ? 'Voir le rapport' : 'Voir la route',
      link: event.report_id
        ? { to: '/inbox/report', search: { detail: formatDetail('report', event.report_id) } }
        : routeLink(event.route_id),
    }
  }
  return {
    id: `route-paused-${event.route_id}`,
    channel: 'info',
    text: `Route « ${name} » en pause : ${RoutePauseReasonLabels[event.pause_reason]}`,
    link: routeLink(event.route_id),
  }
}

/** Slice 061: route changes refresh the routes, trips and garrisons; deliveries reach the ally on the radio. */
export function registerRouteWsListeners(): void {
  wsClient.on<RouteUpdatedEventPayload>(AppEvent.RouteUpdated, event => {
    // Read the name before the refetch: a deleted route is gone from the list afterwards.
    const radio = routePausedRadio(event, routeName(event.route_id))
    invalidateRoutes(queryClient)
    if (radio) pushRadio(radio)
  })
  wsClient.on<RouteDeliveredEventPayload>(AppEvent.RouteDelivered, event => {
    void queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    void queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    void queryClient.invalidateQueries({ queryKey: [ 'city' ] })
    const sender = event.sender_tag ? `[${event.sender_tag}] ${event.sender_name}` : event.sender_name
    pushRadio({
      channel: 'info',
      text: `Livraison de ${sender} : ${formatAmounts(event.resources)}`,
      link: { to: '/inbox/report', search: { detail: formatDetail('report', event.report_id) } },
    })
  })
}
