import { AppEvent } from '@eoneom/api-client'
import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { translateError } from '#helpers/error-translations'
import { buildingKeys } from '#building/hooks'
import { cityKeys } from '#city/hooks'
import { defenseKeys } from '#defense/hooks'
import { troopKeys } from '#troop/hooks'
import { activityKeys } from '#location/activity-hooks'
import { buildingFinishedRadio, droppedRadio, finishedCode } from '#location/worksite'
import { pushRadio } from '#ui/radio/store'
import { notifyCompletion } from '#ui/shell/completion'

export function registerBuildingWsListeners(): void {
  wsClient.on<{ city_id: string }>(AppEvent.BuildingUpgradeFinished, ({ city_id }) => {
    // The finished building is read from the cached activity before it is invalidated (slice 057).
    pushRadio(buildingFinishedRadio(city_id))
    notifyCompletion('buildings', finishedCode(city_id, 'building'))
    queryClient.invalidateQueries({ queryKey: buildingKeys.list(city_id) })
    queryClient.invalidateQueries({ queryKey: [ 'building', city_id ] })
    queryClient.invalidateQueries({ queryKey: cityKeys.detail(city_id) })
    // Enceinte level → defense capacity (city dashboard « Défense » / « Fortification », slice 042).
    queryClient.invalidateQueries({ queryKey: defenseKeys.list(city_id) })
    queryClient.invalidateQueries({ queryKey: [ 'technology' ] })
    queryClient.invalidateQueries({ queryKey: [ 'troop' ] })
    queryClient.invalidateQueries({ queryKey: troopKeys.cityList(city_id) })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  })

  wsClient.on<{ building_code: string, city_id: string, error_code: string }>(
    AppEvent.BuildingQueueItemDropped,
    ({ city_id, error_code }) => {
      pushRadio(droppedRadio(`Construction retirée de la file : ${translateError(error_code)}`, `/city/${city_id}/base/building`))
      queryClient.invalidateQueries({ queryKey: buildingKeys.list(city_id) })
      queryClient.invalidateQueries({ queryKey: activityKeys.all })
    }
  )
}
