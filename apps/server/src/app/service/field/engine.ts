import type { FieldPort } from '#app/port/field'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * Field control of slice 068 behind the port. The commands are loaded on first use, because of the cycle
 * `app/factory` → this file → `app/command/troop/encounter` → `app/factory`. The boot does not need it (slice 073
 * push 2 checked it), but `test-support/vitest-setup.ts` loads the factory: a static import would load the battle and
 * report commands before a spec's `vi.mock`, and mocks never replace a module that is already loaded (7 spec files,
 * 54 tests fail; checked again in push 3).
 */
export class EngineFieldPort implements FieldPort {
  async onMovementPlanned(args: { movement: MovementEntity, at: number }): Promise<void> {
    const { scheduleEncountersFor } = await import('#app/command/troop/encounter')
    await scheduleEncountersFor(args)
  }

  async settleFieldStack(args: { player_id: string, coordinates: Coordinates, at: number }): Promise<void> {
    const { settleFieldStack } = await import('#app/command/troop/post/merge')
    await settleFieldStack(args)
  }
}
