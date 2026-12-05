import type { FieldPort } from '#app/port/field'

/** No field control (specs that do not test slice 068): no encounter is scheduled, battle survivors stay as they are. */
export class NeutralFieldPort implements FieldPort {
  async onMovementPlanned(): Promise<void> {
    return undefined
  }

  async settleFieldStack(): Promise<void> {
    return undefined
  }
}
