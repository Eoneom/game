import type { FieldPort } from '#app/port/field'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * Field control of slice 068 behind the port. The commands are loaded on first use: the factory imports this file,
 * and a static import would load the battle and report commands with it (and before a spec's module mocks).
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
