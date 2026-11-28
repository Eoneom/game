import { Factory } from '#adapter/factory'
import { WorldEventPort } from '#app/port/world-event'
import type { RelicCode } from '#core/journal/constant/arc'

/** Until world events ship (slice 053), nothing reacts: wreckage, relic story triggers and surfacing ends are logged. */
export class NoopWorldEventPort implements WorldEventPort {
  async onWreckageEmptied(): Promise<void> {
    // No world events yet.
  }

  async triggerStory(params: { code: string, relic_code: RelicCode, power_id: string, at: number }): Promise<{ fired: boolean }> {
    Factory.getLogger('adapter:world-event').info('story world event not triggered (world events not shipped)', params)
    return { fired: false }
  }

  async finish(params: { world_event_id: string, at: number }): Promise<void> {
    Factory.getLogger('adapter:world-event').info('world event finish ignored (world events not shipped)', params)
  }
}
