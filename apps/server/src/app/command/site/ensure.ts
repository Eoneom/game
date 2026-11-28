import { Factory } from '#adapter/factory'
import { spawnSite } from '#app/command/site/spawn'
import { publicSiteTarget } from '#app/command/site/target'

/** Boot (slice 049): fills the world up to the target at once (an empty continent gets ≈ 900 sites, slice 055). */
export async function ensureSites({ at }: { at: number }): Promise<number> {
  const repository = Factory.getRepository()
  const active = await repository.site.listActivePublic({ at })
  const { target } = await publicSiteTarget()
  const missing = target - active.length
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
