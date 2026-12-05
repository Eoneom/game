import { Factory } from '#adapter/factory'
import { AppEvent } from '#core/events'
import type { AdminSystemPlayerStatsSnapshot } from '#core/system-player/observability/view'

export function emitSystemPlayerStatsUpdated(snapshot: AdminSystemPlayerStatsSnapshot): void {
  Factory.getEventBus().emit(AppEvent.SystemPlayerStatsUpdated, snapshot)
}
