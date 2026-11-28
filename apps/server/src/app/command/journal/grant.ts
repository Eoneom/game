import { Factory } from '#adapter/factory'
import { startStoryQuest } from '#app/command/objective/start-story-quest'
import { loadSiteWorld } from '#app/command/site/world'
import { STORY_QUESTS } from '#content/quests/story'
import type {
  GrantedFragment,
  PlannedReveal,
} from '#core/expedition/effects'
import { createSeededRandom } from '#core/expedition/random'
import type { StoryContext } from '#core/expedition/type'
import { AppEvent } from '#core/events'
import type { ChainId } from '#core/journal/constant/arc'
import { findStoryQuestStep } from '#core/objective/story'
import {
  directionTo,
  placeAnchoredSite,
} from '#core/site/placement'
import { SiteService } from '#core/site/service'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'

interface AppliedStory {
  /** Fragments really added to the Journal (duplicates already filtered by the plan). */
  fragments: { id: string, title: string, arc: string }[]
  revealed_sites: Site[]
}

const manhattan = (a: Coordinates, b: Coordinates) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Fills `{x}` `{y}` `{direction}` `{distance}` with the revealed site, stored once (slice 049). */
const renderFragmentText = (text: string, site: Site | undefined, origin: Coordinates): string => {
  if (!site) {
    return text
  }
  return text
    .replaceAll('{x}', String(site.coordinates.x))
    .replaceAll('{y}', String(site.coordinates.y))
    .replaceAll('{direction}', SiteService.directionLabel(directionTo(origin, site.coordinates)))
    .replaceAll('{distance}', String(manhattan(origin, site.coordinates)))
}

const startQuestIfDefined = async ({
  player_id,
  chain_code,
  at,
}: { player_id: string, chain_code: string, at: number }): Promise<void> => {
  const quest = findStoryQuestStep(STORY_QUESTS, chain_code, 1)
  if (quest) {
    await startStoryQuest({
      player_id,
      quest_code: quest.code,
      at,
    })
  }
}

/**
 * Writes the story part of a resolution (slice 049), in the caller's transaction: places and creates the revealed
 * private sites (replacing the chain's open one), adds the fragments with their rendered text, moves chain progress,
 * counts `fragments_found` / `story_chains_completed` and starts the first story quest of a chain or a lore arc.
 */
export async function applyStoryChanges({
  player_id,
  story,
  fragments,
  reveal_sites,
  completed_chains,
  origin,
  seed,
  site_event_id,
  at,
}: {
  player_id: string
  /** The story before this resolution. */
  story: StoryContext
  fragments: GrantedFragment[]
  reveal_sites: PlannedReveal[]
  completed_chains: ChainId[]
  /** Where the fragments were found: anchors and directions start here. */
  origin: Coordinates
  seed: number
  site_event_id: string | null
  at: number
}): Promise<AppliedStory> {
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const recorder = Factory.getObjectiveRecorder()
  const event_bus = Factory.getEventBus()
  const revealed_sites: Site[] = []

  if (reveal_sites.length > 0) {
    for (const reveal of reveal_sites) {
      const open = await repository.site.findPrivate({
        player_id,
        chain_id: reveal.chain,
      })
      if (open) {
        await repository.site.delete(open.id)
      }
    }
    const { world } = await loadSiteWorld({ at })
    for (const reveal of reveal_sites) {
      const cell = placeAnchoredSite({
        world,
        origin,
        anchor: reveal.anchor,
        random: createSeededRandom(seed, `anchor:${reveal.chain}:${reveal.step}`),
      })
      if (!cell) {
        Factory.getLogger('app:command:journal:grant').error('no cell for a private site', {
          chain: reveal.chain,
          step: reveal.step,
        })
        continue
      }
      world.addSite(cell.coordinates, false)
      const site: Site = {
        id: id(),
        kind: reveal.site_type,
        type: reveal.site_type,
        cell_id: cell.id,
        coordinates: cell.coordinates,
        tier: null,
        visits_left: null,
        owner_player_id: player_id,
        chain_id: reveal.chain,
        chain_step: reveal.step,
        relic_code: null,
        world_event_id: null,
        spawned_at: at,
        expires_at: null,
        depleted_at: null,
      }
      await repository.site.create(site)
      revealed_sites.push(site)
      Factory.afterCommit(() => event_bus.emit(AppEvent.SiteUpdated, {
        player_id,
        site_id: site.id,
      }))
    }
  }

  const added: AppliedStory['fragments'] = []
  const arcs_started = new Set<string>()
  for (const granted of fragments) {
    const definition = content.fragments.get(granted.fragment_id)
    if (!definition) {
      continue
    }
    const revealed = granted.chain
      ? revealed_sites.find(site => site.chain_id === granted.chain?.chain && site.chain_step === (granted.chain?.step ?? 0) + 1)
      : undefined
    const inserted = await repository.journal.addFragment({
      player_id,
      fragment_id: definition.id,
      arc: definition.arc,
      title: definition.title,
      rendered_text: renderFragmentText(definition.text, revealed, origin),
      site_event_id,
      acquired_at: at,
      read_at: null,
    })
    if (!inserted) {
      continue
    }
    added.push({
      id: definition.id,
      title: definition.title,
      arc: definition.arc,
    })
    Factory.afterCommit(() => event_bus.emit(AppEvent.JournalFragmentAdded, {
      player_id,
      fragment_id: definition.id,
      arc: definition.arc,
      title: definition.title,
    }))

    if (granted.chain) {
      const chain_id = granted.chain.chain
      const completed = completed_chains.includes(chain_id)
      await repository.journal.saveChainProgress({
        player_id,
        chain_id,
        step: granted.chain.step,
        status: completed ? 'completed' : 'in_progress',
        started_at: at,
        completed_at: completed ? at : null,
      })
      if (granted.chain.step === 1) {
        await startQuestIfDefined({
          player_id,
          chain_code: `chain_${chain_id}`,
          at,
        })
      }
      if (completed) {
        await recorder.count({
          player_id,
          counter: 'story_chains_completed',
        })
      }
    } else if ((story.fragment_counts[definition.arc] ?? 0) === 0 && !arcs_started.has(definition.arc)) {
      arcs_started.add(definition.arc)
      await startQuestIfDefined({
        player_id,
        chain_code: `lore_${definition.arc}`,
        at,
      })
    }
  }

  if (added.length > 0) {
    await recorder.count({
      player_id,
      counter: 'fragments_found',
      delta: added.length,
    })
  }

  return {
    fragments: added,
    revealed_sites,
  }
}
