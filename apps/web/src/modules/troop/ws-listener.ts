import { AppEvent, type MovementIncomingEventPayload } from '@eoneom/api-client'
import { translateError } from '#helpers/error-translations'
import { formatDate } from '#helpers/transform'
import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { troopKeys } from '#troop/hooks'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { reportKeys } from '#communication/report/hooks'
import { activityKeys } from '#location/activity-hooks'
import { mapKeys } from '#map/hooks'
import { wreckageKey } from '#map/wreckage'
import { playerKeys } from '#player/hooks'
import { droppedRadio, finishedCode, recruitmentFinishedRadio } from '#location/worksite'
import { pushRadio } from '#ui/radio/store'
import { notifyCompletion } from '#ui/shell/completion'
import { formatDetail } from '#ui/shell/detail'
import { readStoredLocation } from '#location/storage'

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
    queryClient.invalidateQueries({ queryKey: ['movement'] })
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
    queryClient.invalidateQueries({ queryKey: ['movement'] })
    queryClient.invalidateQueries({ queryKey: ['troops'] })
    queryClient.invalidateQueries({ queryKey: reportKeys.unreadCount })
    queryClient.invalidateQueries({ queryKey: ['reports'] })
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
      text: `Attaque entrante ! Arrivée prévue ${formatDate(arrive_at)}`,
      link: incomingLink(movement_id),
    })
    queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
  })

  // A finished Détection level adds detail to incoming attacks at once.
  wsClient.on(AppEvent.TechnologyResearchFinished, () => {
    queryClient.invalidateQueries({ queryKey: troopKeys.incomingMovements })
  })

  wsClient.on<{ city_id: string }>(AppEvent.TroopRecruitmentUpdated, ({ city_id }) => {
    // A progress event per recruited unit: badge and (throttled) burst each time, the radio at the batch end.
    const finished = recruitmentFinishedRadio(city_id)
    if (finished) pushRadio(finished)
    notifyCompletion('troops', finishedCode(city_id, 'recruitment'))
    queryClient.invalidateQueries({ queryKey: troopKeys.cityList(city_id) })
    queryClient.invalidateQueries({ queryKey: cityKeys.detail(city_id) })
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
