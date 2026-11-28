import { Factory } from '#adapter/factory'
import { WorldEventService } from '#app/service/world-event'

/**
 * Binds `WorldEventService` (slice 053) to the commands it serves. The commands are loaded on first use, so the
 * factory does not pull the whole world event engine (and what it imports) when it loads.
 */
export const createWorldEventService = (): WorldEventService => new WorldEventService({
  triggerStory: async params => (await import('#app/command/world-event/story')).triggerStoryEvent(params),
  finish: async ({
    world_event_id,
    at,
  }) => (await import('#app/command/world-event/lifecycle')).finishWorldEventEarly({
    world_event_id,
    at,
  }),
  onWreckageEmptied: async ({
    world_event_id,
    at,
  }) => (await import('#app/command/world-event/lifecycle')).finishWorldEventEarly({
    world_event_id,
    at,
    expected_code: 'crashed_convoy',
  }),
  reload: () => Factory.getRepository().world_event.listByStatuses([ 'active' ]),
})
