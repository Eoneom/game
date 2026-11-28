import { Factory } from '#adapter/factory'
import { loadStoryContext } from '#app/command/expedition/story'
import { runCommand } from '#command/run'
import type {
  JournalDataResponse,
  JournalFragmentDataResponse,
} from '@eoneom/api-client/src/endpoints/journal/shared'
import {
  LORE_ARCS,
  type ArcId,
} from '#core/journal/constant/arc'
import { JournalError } from '#core/journal/error'
import { JournalService } from '#core/journal/service'
import type { JournalFragmentRecord } from '#core/journal/type'
import { SiteService } from '#core/site/service'

/** Arc titles of the Journal (slice 049); chain arcs use their chain's title. */
const LORE_ARC_TITLES: Record<string, string> = {
  before: 'Le monde d\'avant',
  last_years: 'Les dernières années',
  world: 'Chroniques du monde',
}

type Arc = JournalDataResponse['arcs'][number]

/**
 * `GET /journal` (slice 049): lore arcs, then chain arcs, then « Chroniques du monde » once an entry is unlocked.
 * Only owned fragments are listed: missing slots are counted, never named.
 */
export async function getJournalOverview({ player_id }: { player_id: string }): Promise<JournalDataResponse> {
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const player = await repository.player.get(player_id)
  const [
    owned,
    progress,
    world_entries,
    story,
  ] = await Promise.all([
    repository.journal.listFragments({ player_id }),
    repository.journal.listChainProgress({ player_id }),
    repository.journal.listWorldEntries(),
    loadStoryContext({
      player_id,
      faction_code: player.faction_code,
    }),
  ])
  const orderOf = (fragment_id: string) => content.fragments.get(fragment_id)?.order ?? 0
  const ownedIn = (arc: string): Arc['fragments'] => owned
    .filter(fragment => fragment.arc === arc)
    .map(fragment => ({
      id: fragment.fragment_id,
      order: orderOf(fragment.fragment_id),
      title: fragment.title,
      acquired_at: fragment.acquired_at,
      unread: fragment.read_at === null,
    }))
    .sort((a, b) => a.order - b.order)

  const arcs: Arc[] = LORE_ARCS.map(arc => {
    const fragments = ownedIn(arc)
    return {
      id: arc,
      title: LORE_ARC_TITLES[arc],
      kind: 'lore',
      locked: !JournalService.isArcUnlocked(arc, story) && fragments.length === 0,
      owned: fragments.length,
      total: content.source.fragments.filter(fragment => fragment.arc === arc).length,
      chain: null,
      fragments,
    }
  })

  for (const chain of content.chains.values()) {
    const fragments = ownedIn(chain.id)
    const row = progress.find(candidate => candidate.chain_id === chain.id)
    const open = row ? await repository.site.findPrivate({
      player_id,
      chain_id: chain.id,
    }) : null
    arcs.push({
      id: chain.id,
      title: chain.title,
      kind: 'chain',
      locked: !row,
      owned: fragments.length,
      total: chain.steps.length,
      chain: {
        relic: chain.relic,
        acquisition: chain.acquisition,
        step: row?.step ?? 0,
        status: row?.status ?? 'not_started',
        open_site: open
          ? {
            id: open.id,
            name: SiteService.displayName(open, content),
            coordinates: open.coordinates,
          }
          : null,
      },
      fragments,
    })
  }

  const unlocked_world = world_entries
    .map(entry => ({
      entry,
      definition: content.world_entries.get(entry.entry_code),
    }))
    .filter(item => item.definition)
  if (unlocked_world.length > 0) {
    arcs.push({
      id: 'world',
      title: LORE_ARC_TITLES.world,
      kind: 'world',
      locked: false,
      owned: unlocked_world.length,
      total: content.world_entries.size,
      chain: null,
      fragments: unlocked_world.map(({
        entry,
        definition,
      }) => ({
        id: entry.entry_code,
        order: definition?.order ?? 0,
        title: definition?.title ?? entry.entry_code,
        acquired_at: entry.unlocked_at,
        unread: false,
      })),
    })
  }

  return {
    arcs,
    unread_count: owned.filter(fragment => fragment.read_at === null).length,
  }
}

const nextOwned = (owned: JournalFragmentRecord[], current: JournalFragmentRecord, orderOf: (id: string) => number): string | null => {
  const siblings = owned
    .filter(fragment => fragment.arc === current.arc)
    .sort((a, b) => orderOf(a.fragment_id) - orderOf(b.fragment_id))
  const index = siblings.findIndex(fragment => fragment.fragment_id === current.fragment_id)
  return siblings[index + 1]?.fragment_id ?? null
}

/**
 * `GET /journal/fragment/:fragment_id` (slice 049): the stored rendered text of an owned fragment (marked read), or
 * an unlocked world entry; `journal:fragment-not-owned` otherwise.
 */
export async function readJournalFragment({
  player_id,
  fragment_id,
  at,
}: {
  player_id: string
  fragment_id: string
  at: number
}): Promise<JournalFragmentDataResponse> {
  return runCommand('journal:read', async () => {
    const repository = Factory.getRepository()
    const content = Factory.getExplorationContent()
    const record = await repository.journal.getFragment({
      player_id,
      fragment_id,
    })
    if (record) {
      await repository.journal.markRead({
        player_id,
        fragment_id,
        at,
      })
      const definition = content.fragments.get(fragment_id)
      const owned = await repository.journal.listFragments({ player_id })
      const orderOf = (id: string) => content.fragments.get(id)?.order ?? 0
      return {
        id: record.fragment_id,
        arc: record.arc as ArcId,
        order: definition?.order ?? 0,
        title: record.title,
        source: definition?.source ?? '',
        text: record.rendered_text,
        acquired_at: record.acquired_at,
        site_event_id: record.site_event_id,
        relic_hint: definition?.relic_hint ?? null,
        next_fragment_id: nextOwned(owned, record, orderOf),
      }
    }
    const entry = (await repository.journal.listWorldEntries()).find(candidate => candidate.entry_code === fragment_id)
    const definition = content.world_entries.get(fragment_id)
    if (entry && definition) {
      return {
        id: definition.id,
        arc: 'world',
        order: definition.order,
        title: definition.title,
        source: definition.source,
        text: definition.text,
        acquired_at: entry.unlocked_at,
        site_event_id: null,
        relic_hint: null,
        next_fragment_id: null,
      }
    }
    throw new Error(JournalError.FRAGMENT_NOT_OWNED)
  })
}
