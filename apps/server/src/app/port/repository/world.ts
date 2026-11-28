import type { WorldInfo } from '#core/world/value/world-info'

/** The single `world` row (slice 055 §10). */
export interface WorldRepository {
  get(): Promise<WorldInfo | null>
  create(world: WorldInfo): Promise<void>
}
