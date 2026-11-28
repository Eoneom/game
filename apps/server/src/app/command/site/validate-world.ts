import { Factory } from '#adapter/factory'
import { loadSiteWorld } from '#app/command/site/world'
import { siteRuleProblems } from '#core/site/placement'

/** Site types and chain anchors that have no candidate cell on the generated world (slice 055 §9). */
export async function siteWorldProblems({ at }: { at: number }): Promise<string[]> {
  const content = Factory.getExplorationContent()
  const { world } = await loadSiteWorld({ at })
  return siteRuleProblems({
    world,
    site_types: content.source.site_types,
    chains: content.source.chains,
  })
}
