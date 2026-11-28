import { Factory } from '#adapter/factory'
import { spawnSite } from '#app/command/site/spawn'
import { SITE_TARGET_COUNT } from '#core/site/constant/rules'

/** Boot (slice 049): fills the world up to the target at once (an empty world gets ≈ 80 sites). */
export async function ensureSites({ at }: { at: number }): Promise<number> {
  const repository = Factory.getRepository()
  const active = await repository.site.listActivePublic({ at })
  const missing = SITE_TARGET_COUNT - active.length
  if (missing <= 0) {
    return 0
  }
  const created = await spawnSite({
    count: missing,
    at,
  })
  Factory.getLogger('app:command:site:ensure').info('sites spawned at boot', { count: created.length })
  return created.length
}
