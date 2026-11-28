import { WorldEventPort } from '#app/port/world-event'

/** Until world events ship (slice 053), nothing reacts to their wreckage being emptied. */
export class NoopWorldEventPort implements WorldEventPort {
  async onWreckageEmptied(): Promise<void> {
    // No world events yet.
  }
}
