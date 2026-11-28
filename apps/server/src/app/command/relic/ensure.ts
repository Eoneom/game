import { Factory } from '#adapter/factory'
import { RELIC_COPIES_PER_WORLD } from '#core/relic/constant/rules'

/**
 * Boot (slice 050, after `ensureSites`): inserts the missing `(relic_code, copy_index)` rows, 3 per relic of the
 * content, `unclaimed`, dormant when the relic starts dormant. Idempotent.
 */
export async function ensureRelicCopies(): Promise<number> {
  const rows = Factory.getRelicContent().relics.flatMap(relic => Array.from({ length: RELIC_COPIES_PER_WORLD }, (_, index) => ({
    relic_code: relic.code,
    copy_index: index + 1,
    dormant: relic.starts_dormant,
  })))
  const created = await Factory.getRepository().relic.insertMissingCopies(rows)
  if (created > 0) {
    Factory.getLogger('app:command:relic:ensure').info('relic copies created', { count: created })
  }
  return created
}
