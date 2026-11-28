import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import { ObjectiveRecorder } from '#app/port/objective-recorder'

/** Installs a spying `ObjectiveRecorder` (slice 052 trigger specs) and returns it. */
export function spyObjectiveRecorder() {
  const recorder = {
    count: vi.fn<ObjectiveRecorder['count']>(async () => undefined),
    notify: vi.fn<ObjectiveRecorder['notify']>(async () => undefined),
  }
  Factory.setObjectiveRecorder(recorder)
  return recorder
}
