import { Factory } from '#adapter/factory'
import { fullMilitiaOf } from '#app/command/occupation/shared'
import { MILITIA_BACKFILL_KEY } from '#app/port/repository/data-backfill'
import { runCommand } from '#command/run'

/**
 * Boot data step (slice 070 §13), before the HTTP server listens: every city and permanent outpost gets its full
 * militia written (`militia_count` = the full value now, from the city's building points), so later development growth
 * regrows from there. Runs once (`data_backfill` key `militia`); migrations never import app code (054).
 */
export async function ensureMilitiaFull({ at }: { at: number }): Promise<{ written: number, ran: boolean }> {
  return runCommand('occupation:ensure-militia', async () => {
    const repository = Factory.getRepository()
    const state = await repository.data_backfill.getForUpdate({ key: MILITIA_BACKFILL_KEY })
    if (state?.done_at) {
      return {
        written: 0,
        ran: false,
      }
    }
    const settlements = await repository.occupation.listSettlementsForMilitia()
    let written = 0
    for (const settlement of settlements) {
      const full = await fullMilitiaOf(settlement)
      await repository.occupation.saveMilitia({
        ...settlement,
        state: {
          count: full,
          updated_at: at,
        },
      })
      written++
    }
    await repository.data_backfill.markDone({
      key: MILITIA_BACKFILL_KEY,
      at,
    })
    Factory.getLogger('app:command:occupation').info('militia ensured', { written })
    return {
      written,
      ran: true,
    }
  })
}
