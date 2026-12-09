import { Factory } from '#app/factory'
import { WorldEventService } from '#app/service/world-event'

/**
 * Binds `WorldEventService` (slice 053) to the commands it serves. The commands are loaded on first use, because of
 * the cycle `app/factory` → this file → `app/command/world-event/{story,lifecycle}` → `app/factory`. The boot
 * does not need it (slice 073 push 2 checked it), but `test-support/vitest-setup.ts` loads the factory: a static
 * import would load the world event engine before a spec's `vi.mock` (site spawn, horde sizing, incoming-attack
 * notices), and mocks never replace a module that is already loaded (2 spec files, 5 tests fail; checked again in
 * push 3).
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
  reloadClearings: world_event_ids => Factory.getRepository().world_event.listClearings(world_event_ids),
})
