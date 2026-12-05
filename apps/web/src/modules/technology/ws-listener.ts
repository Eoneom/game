import { AppEvent } from '@eoneom/api-client'
import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { translateError } from '#helpers/error-translations'
import { technologyKeys } from '#technology/hooks'
import { activityKeys } from '#location/activity-hooks'
import { droppedRadio, finishedResearchCode, researchFinishedRadio } from '#location/worksite'
import { pushRadio } from '#ui/radio/store'
import { notifyCompletion } from '#ui/shell/completion'

export function registerTechnologyWsListeners(): void {
  wsClient.on(AppEvent.TechnologyResearchFinished, () => {
    pushRadio(researchFinishedRadio())
    notifyCompletion('technologies', finishedResearchCode())
    queryClient.invalidateQueries({ queryKey: technologyKeys.all })
    queryClient.invalidateQueries({ queryKey: [ 'technology' ] })
    queryClient.invalidateQueries({ queryKey: [ 'building' ] })
    queryClient.invalidateQueries({ queryKey: [ 'troop' ] })
    queryClient.invalidateQueries({ queryKey: activityKeys.all })
  })

  wsClient.on<{ technology_code: string, city_id: string, error_code: string }>(
    AppEvent.TechnologyQueueItemDropped,
    ({ city_id, error_code }) => {
      pushRadio(droppedRadio(`Recherche retirée de la file : ${translateError(error_code)}`, `/city/${city_id}/base/technology`))
      queryClient.invalidateQueries({ queryKey: technologyKeys.all })
      queryClient.invalidateQueries({ queryKey: activityKeys.all })
    }
  )
}
