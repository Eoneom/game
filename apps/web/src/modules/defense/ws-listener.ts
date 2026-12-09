import { AppEvent, type DefenseBuildFinishedEventPayload } from '@eoneom/api-client'
import { translateError } from '#helpers/error-translations'
import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { cityKeys } from '#city/hooks'
import { defenseKeys } from '#defense/hooks'
import { activityKeys } from '#location/activity-hooks'
import { droppedRadio, fortificationFinishedRadio } from '#location/worksite'
import { pushRadio } from '#ui/radio/store'
import { notifyCompletion } from '#ui/shell/completion'

export function registerDefenseWsListeners(): void {
  wsClient.on<{ city_id: string }>(AppEvent.DefenseBuildUpdated, ({ city_id }) => {
    // A progress event per built unit: data refresh only, the feedback waits for the batch end (slice 078).
    queryClient.invalidateQueries({ queryKey: defenseKeys.list(city_id) })
    queryClient.invalidateQueries({ queryKey: cityKeys.detail(city_id) })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  })

  // Slice 078: once per batch, the radio message, the badge, the burst and the glow.
  wsClient.on<DefenseBuildFinishedEventPayload>(AppEvent.DefenseBuildFinished, (payload) => {
    pushRadio(fortificationFinishedRadio(payload))
    notifyCompletion('defense', payload.defense_code)
    queryClient.invalidateQueries({ queryKey: defenseKeys.list(payload.city_id) })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  })

  wsClient.on<{ city_id: string, defense_code: string, error_code: string }>(
    AppEvent.DefenseQueueItemDropped,
    ({ city_id, error_code }) => {
      pushRadio(droppedRadio(`Fortification retirée de la file : ${translateError(error_code)}`, `/city/${city_id}/base/defense`))
      queryClient.invalidateQueries({ queryKey: defenseKeys.list(city_id) })
      queryClient.invalidateQueries({ queryKey: activityKeys.all })
    }
  )

  // A new Enceinte level raises the capacity and shortens build times.
  wsClient.on<{ city_id: string }>(AppEvent.BuildingUpgradeFinished, ({ city_id }) => {
    queryClient.invalidateQueries({ queryKey: defenseKeys.list(city_id) })
  })

  // Battles destroy defenses and batteries spend plasma.
  wsClient.on(AppEvent.BattleFinished, () => {
    queryClient.invalidateQueries({ queryKey: defenseKeys.all })
  })
}
