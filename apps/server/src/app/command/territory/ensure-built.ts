import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { rebuildTerritory } from '#app/command/territory/rebuild'

/**
 * Boot step (§7), before the HTTP server listens: the table is built once from the cities and permanent outposts
 * (`data_backfill` key `territory`), the existing players' `territory_peak` raised. A second boot is a no-op.
 */
export async function ensureTerritoryBuilt({ at }: { at: number }): Promise<{ built: boolean }> {
  return runCommand('territory:ensure-built', async () => {
    const repository = Factory.getRepository()
    if (await repository.territory.isBuilt()) {
      return { built: false }
    }
    const result = await rebuildTerritory()
    await repository.territory.markBuilt(at)
    Factory.getLogger('app:command:territory').info('territory built', { ...result })
    return { built: true }
  })
}
