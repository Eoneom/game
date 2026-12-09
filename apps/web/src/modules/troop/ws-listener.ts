import {
  AppEvent,
  type InterceptionUpdatedEventPayload,
  type MovementIncomingEventPayload,
  type MovementIncomingWithdrawnEventPayload,
  type TroopMovementUpdatedEventPayload,
  type TroopRecruitmentFinishedEventPayload,
} from '@eoneom/api-client'
import { translateError } from '#helpers/error-translations'
import { formatGameTime } from '#ui/game-time'
import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { invalidateMovementDetails, troopKeys } from '#troop/hooks'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { reportKeys } from '#communication/report/hooks'
import { activityKeys } from '#location/activity-hooks'
import { mapKeys } from '#map/hooks'
import { wreckageKey } from '#map/wreckage'
import { playerKeys } from '#player/hooks'
import { droppedRadio, recruitmentFinishedRadio } from '#location/worksite'
import { pushRadio } from '#ui/radio/store'
import { notifyCompletion } from '#ui/shell/completion'
import { formatDetail } from '#ui/shell/detail'
import { readStoredLocation } from '#location/storage'
import { postKeys } from '#movement/post/hooks'

/** Slice 068 §6.5: why an interception missed, on the radio (INFO). */
export const INTERCEPTION_MISSED_RADIO: Record<NonNullable<InterceptionUpdatedEventPayload['outcome']>, string> = {
  target_lost: 'Interception manquée : cible perdue',
  too_late: 'Interception manquée : trop tard',
  cell_taken: 'Interception manquée : case occupée',
  never_came: 'Interception manquée : la cible n\'est jamais passée',
}

/** The « Entrants » tab of the current location's movements, with the attack in the detail panel (slice 057). */
const incomingLink = (movement_id: string) => {
  const stored = readStoredLocation()
  const base = stored ? `/${stored.kind}/${stored.id}/world/movement` : null
  return base
    ? { to: base, search: { tab: 'entrants', detail: formatDetail('incoming', movement_id) } }
    : undefined
}

export function registerTroopWsListeners(): void {
  wsClient.on(AppEvent.TroopMovementFinished, () => {
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    invalidateMovementDetails(queryClient)
    queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
    // Map (slice 044): explore / spy successes explore cells, spy reports feed the targets, settlements may change.
    queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
    queryClient.invalidateQueries({ queryKey: mapKeys.targets })
    queryClient.invalidateQueries({ queryKey: mapKeys.markers })
    // Spy, explore and collect arrivals rewrite the viewer's wreckage records (slice 048).
    queryClient.invalidateQueries({ queryKey: wreckageKey })
  })

  wsClient.on(AppEvent.BattleFinished, () => {
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    invalidateMovementDetails(queryClient)
    queryClient.invalidateQueries({ queryKey: [ 'troops' ] })
    queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    queryClient.invalidateQueries({ queryKey: [ 'reports' ] })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
    queryClient.invalidateQueries({ queryKey: mapKeys.targets })
    queryClient.invalidateQueries({ queryKey: mapKeys.markers })
    // Participants learn what the battle left on the cell (slice 048).
    queryClient.invalidateQueries({ queryKey: wreckageKey })
    // The battle record of every participant changed (slice 054), the viewer's own profile included.
    queryClient.invalidateQueries({ queryKey: playerKeys.profiles })
  })

  // Slice 030: an attack was launched at one of our positions (only sent once detection ≥ 1).
  wsClient.on<MovementIncomingEventPayload>(AppEvent.MovementIncoming, ({ movement_id, arrive_at }) => {
    pushRadio({
      id: `movement-incoming-${movement_id}`,
      channel: 'alerte',
      text: `Attaque entrante ! Arrivée prévue ${formatGameTime(arrive_at, Date.now())}`,
      link: incomingLink(movement_id),
    })
    queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
  })

  // Slice 068: an own movement was halted, redirected or delayed by a field battle.
  wsClient.on<TroopMovementUpdatedEventPayload>(AppEvent.TroopMovementUpdated, ({ movement_id }) => {
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    queryClient.invalidateQueries({ queryKey: troopKeys.movement(movement_id) })
    queryClient.invalidateQueries({ queryKey: troopKeys.movementCapacity })
    queryClient.invalidateQueries({ queryKey: postKeys.list })
    queryClient.invalidateQueries({ queryKey: mapKeys.sightings })
  })

  // Slice 068 §6.5: an interception waits on its cell, or missed its target.
  wsClient.on<InterceptionUpdatedEventPayload>(AppEvent.InterceptionUpdated, ({ movement_id, post_id, event, outcome, report_id }) => {
    queryClient.invalidateQueries({ queryKey: troopKeys.movements })
    queryClient.invalidateQueries({ queryKey: postKeys.list })
    if (event === 'missed' && outcome) {
      pushRadio({
        id: `interception-${movement_id ?? post_id ?? report_id ?? outcome}`,
        channel: 'rapport',
        text: INTERCEPTION_MISSED_RADIO[outcome],
        action: report_id ? 'Lire' : undefined,
        link: report_id ? { to: '/inbox/report', search: { detail: formatDetail('report', report_id) } } : undefined,
      })
      queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    }
  })

  // Slice 068: a halted or redirected attack leaves « Entrants ».
  wsClient.on<MovementIncomingWithdrawnEventPayload>(AppEvent.MovementIncomingWithdrawn, () => {
    queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
  })

  // A finished Détection level adds detail to incoming attacks at once.
  wsClient.on(AppEvent.TechnologyResearchFinished, () => {
    queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
  })

  wsClient.on<{ city_id: string }>(AppEvent.TroopRecruitmentUpdated, ({ city_id }) => {
    // A progress event per recruited unit: data refresh only, the feedback waits for the batch end (slice 078).
    queryClient.invalidateQueries({ queryKey: troopKeys.cityList(city_id) })
    queryClient.invalidateQueries({ queryKey: cityKeys.detail(city_id) })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  })

  // Slice 078: once per batch, the radio message, the badge, the burst and the glow.
  wsClient.on<TroopRecruitmentFinishedEventPayload>(AppEvent.TroopRecruitmentFinished, (payload) => {
    pushRadio(recruitmentFinishedRadio(payload))
    notifyCompletion('troops', payload.troop_code)
    queryClient.invalidateQueries({ queryKey: troopKeys.cityList(payload.city_id) })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  })

  wsClient.on<{ city_id: string, troop_code: string, error_code: string }>(
    AppEvent.TroopQueueItemDropped,
    ({ city_id, error_code }) => {
      pushRadio(droppedRadio(`Recrutement retiré de la file : ${translateError(error_code)}`, `/city/${city_id}/base/troop`))
      queryClient.invalidateQueries({ queryKey: troopKeys.cityList(city_id) })
      queryClient.invalidateQueries({ queryKey: activityKeys.all })
    }
  )

  wsClient.on(AppEvent.OutpostCreated, () => {
    queryClient.invalidateQueries({ queryKey: outpostKeys.all })
    queryClient.invalidateQueries({ queryKey: mapKeys.exploration })
    queryClient.invalidateQueries({ queryKey: mapKeys.markers })
  })

  wsClient.on<{ outpost_id: string }>(AppEvent.OutpostDeleted, ({ outpost_id }) => {
    queryClient.invalidateQueries({ queryKey: outpostKeys.all })
    queryClient.invalidateQueries({ queryKey: outpostKeys.detail(outpost_id) })
    queryClient.invalidateQueries({ queryKey: mapKeys.markers })
  })
}
