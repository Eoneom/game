/**
 * Story state read by the `story:*` metrics (slice 052). Implemented by slice 049 (Journal fragments, visited sites)
 * and slice 050 (relics) when they land; the stub answers `false` / `0` before.
 */
export interface StoryStatePort {
  hasFragment(args: { player_id: string, fragment_id: string }): Promise<boolean>
  /** A public site type (`bunker`…) or a chain site `<chain_id>.<step>`. */
  hasVisitedSite(args: { player_id: string, site_code: string }): Promise<boolean>
  /** Fragments of that Journal arc the player owns. */
  fragmentCount(args: { player_id: string, arc: string }): Promise<number>
  /** The player holds a copy of that relic (`held` or `in_transit`). */
  holdsRelic(args: { player_id: string, relic_code: string }): Promise<boolean>
}
