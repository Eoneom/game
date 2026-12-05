import { Factory } from '#adapter/factory'
import { StoryStatePort } from '#app/port/story-state'

/** The `story:*` metrics of slice 052, answered from the Journal (slice 049) and the relic copies (slice 050). */
export class JournalStoryStatePort implements StoryStatePort {
  async hasFragment({
    player_id,
    fragment_id,
  }: { player_id: string, fragment_id: string }): Promise<boolean> {
    return Boolean(await Factory.getRepository().journal.getFragment({
      player_id,
      fragment_id,
    }))
  }

  /** A public type (`bunker`: any visit of that type) or a chain site `<chain_id>.<step>` (its event resolved). */
  async hasVisitedSite({
    player_id,
    site_code,
  }: { player_id: string, site_code: string }): Promise<boolean> {
    const repository = Factory.getRepository()
    const match = /^([a-z_]+)\.(\d+)$/.exec(site_code)
    if (match) {
      return repository.site_event.hasResolvedChainStep({
        player_id,
        chain_id: match[1],
        step: Number(match[2]),
      })
    }
    return repository.site.hasVisitedType({
      player_id,
      type: site_code,
    })
  }

  async fragmentCount({
    player_id,
    arc,
  }: { player_id: string, arc: string }): Promise<number> {
    const fragments = await Factory.getRepository().journal.listFragments({ player_id })
    return fragments.filter(fragment => fragment.arc === arc).length
  }

  /** A copy of that relic `held` or `in_transit` (slice 050 §12). */
  async holdsRelic({
    player_id,
    relic_code,
  }: { player_id: string, relic_code: string }): Promise<boolean> {
    const copies = await Factory.getRepository().relic.listByPlayer({ player_id })
    return copies.some(copy => copy.relic_code === relic_code && (copy.state === 'held' || copy.state === 'in_transit'))
  }
}
