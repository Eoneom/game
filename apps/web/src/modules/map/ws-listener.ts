import {
  AppEvent,
  type FieldPostUpdatedEventPayload,
  type WorldFirstContactEventPayload,
  type WorldMapRevealedEventPayload,
} from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { formatCoordinates } from '#helpers/coordinates'
import { pushRadio } from '#ui/radio/store'
import { formatDetail } from '#ui/shell/detail'
import { mapKeys } from '#map/hooks'
import { WorldTerrainGrid, patchTerrain } from '#map/relief'
import { wreckageKey } from '#map/wreckage'
import { expeditionKeys } from '#expedition/hooks'
import { reportKeys } from '#communication/report/hooks'
import { troopKeys } from '#troop/hooks'
import { postKeys } from '#movement/post/hooks'

/** Everything drawn from what the viewer's side knows: settlements, sites, targets, wreckage. */
const invalidateKnowledge = () => {
  queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
  queryClient.invalidateQueries({ queryKey: mapKeys.markers })
  queryClient.invalidateQueries({ queryKey: mapKeys.targets })
  queryClient.invalidateQueries({ queryKey: expeditionKeys.sites })
  queryClient.invalidateQueries({ queryKey: wreckageKey })
}

/** Radio INFO lines of the field posts (slices 064 / 068): expiries, losses, halts and interceptions waiting. */
const POST_RADIO: Partial<Record<FieldPostUpdatedEventPayload['event'], string>> = {
  expired: 'Fin du stationnement : vos troupes rentrent',
  lost: 'Poste perdu',
  halted: 'Vos troupes font halte',
  intercept_waiting: 'Interception en place : vos troupes attendent leur cible',
}

/** The fog of war (slice 064): reveals patch the terrain in place, knowledge and vision changes refetch the rest. */
export function registerMapWsListeners(): void {
  wsClient.on<WorldMapRevealedEventPayload>(AppEvent.WorldMapRevealed, ({ cells, sites_found }) => {
    queryClient.setQueryData<WorldTerrainGrid>(mapKeys.terrain, grid => grid ? patchTerrain(grid, cells) : grid)
    invalidateKnowledge()
    for (const site of sites_found) {
      pushRadio({
        id: `site-found-${site.x}-${site.y}`,
        channel: 'monde',
        text: `Site repéré : ${site.name} ${formatCoordinates(site)}`,
      })
    }
  })

  // An alliance joined or left: the shared map changed as a whole (the terrain revalidates on its ETag).
  wsClient.on(AppEvent.WorldKnowledgeChanged, () => {
    queryClient.invalidateQueries({ queryKey: mapKeys.terrain })
    invalidateKnowledge()
    queryClient.invalidateQueries({ queryKey: mapKeys.sightings })
  })

  // A vision source appeared, moved or fell: what is En vue changed.
  wsClient.on(AppEvent.WorldVisionChanged, () => {
    queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
    queryClient.invalidateQueries({ queryKey: mapKeys.markers })
    queryClient.invalidateQueries({ queryKey: mapKeys.sightings })
  })

  wsClient.on<WorldFirstContactEventPayload>(AppEvent.WorldFirstContact, ({ report_id, other, coordinates }) => {
    pushRadio({
      id: `first-contact-${other.player_id}`,
      channel: 'rapport',
      text: `Premier contact : ${other.name} ${formatCoordinates(coordinates)}`,
      action: 'Lire',
      link: { to: '/inbox/report', search: { detail: formatDetail('report', report_id) } },
    })
    queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
  })

  wsClient.on<FieldPostUpdatedEventPayload>(AppEvent.FieldPostUpdated, ({ post_id, event, coordinates, report_id }) => {
    queryClient.invalidateQueries({ queryKey: postKeys.list })
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    queryClient.invalidateQueries({ queryKey: troopKeys.movementCapacity })
    queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
    queryClient.invalidateQueries({ queryKey: mapKeys.sightings })
    const text = POST_RADIO[event]
    if (text) {
      pushRadio({
        id: `field-post-${post_id}`,
        channel: 'rapport',
        text: `${text} ${formatCoordinates(coordinates)}`,
        link: report_id ? { to: '/inbox/report', search: { detail: formatDetail('report', report_id) } } : undefined,
      })
    }
  })
}
