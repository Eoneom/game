import { registerCityWsListeners } from '#city/ws-listener'
import { registerBuildingWsListeners } from '#building/ws-listener'
import { registerTechnologyWsListeners } from '#technology/ws-listener'
import { registerTroopWsListeners } from '#troop/ws-listener'
import { registerDefenseWsListeners } from '#defense/ws-listener'
import { registerOutpostWsListeners } from '#outpost/ws-listener'
import { registerCommunicationWsListeners } from '#communication/ws-listener'
import { registerAllianceWsListeners } from '#alliance/ws-listener'
import { registerExchangeWsListeners } from '#exchange/ws-listener'
import { registerObjectiveWsListeners } from '#objective/ws-listener'
import { registerExpeditionWsListeners } from '#expedition/ws-listener'
import { registerRelicWsListeners } from '#relic/ws-listener'
import { registerWorldEventWsListeners } from '#world-event/ws-listener'
import { registerMapWsListeners } from '#map/ws-listener'
import { registerGuildWsListeners } from '#guild/ws-listener'
import { registerRouteWsListeners } from '#route/ws-listener'
import { registerTerraformWsListeners } from '#terraform/ws-listener'
import { registerOnboardingWsListeners } from '#onboarding/ws-listener'
import { registerTerritoryWsListeners } from '#territory/ws-listener'
import { registerOccupationWsListeners } from '#occupation/ws-listener'
import { registerUpkeepWsListeners } from '#troop/upkeep/ws-listener'

/** Realtime listeners are module-wide: register them once, however many times a session starts (StrictMode mounts effects twice). */
let registered = false

/** Every module's WebSocket listeners (cache updates, radio messages), loaded with the session (slice 072 §5). */
export const registerRealtimeListeners = (): void => {
  if (registered) return
  registered = true
  registerCityWsListeners()
  registerBuildingWsListeners()
  registerTechnologyWsListeners()
  registerTroopWsListeners()
  registerDefenseWsListeners()
  registerOutpostWsListeners()
  registerCommunicationWsListeners()
  registerAllianceWsListeners()
  registerExchangeWsListeners()
  registerObjectiveWsListeners()
  registerExpeditionWsListeners()
  registerRelicWsListeners()
  registerWorldEventWsListeners()
  registerMapWsListeners()
  registerGuildWsListeners()
  registerRouteWsListeners()
  registerTerraformWsListeners()
  registerOnboardingWsListeners()
  registerTerritoryWsListeners()
  registerOccupationWsListeners()
  registerUpkeepWsListeners()
}
