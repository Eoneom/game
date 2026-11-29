import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import type {
  JournalDataResponse,
  JournalFragmentDataResponse,
} from '@eoneom/api-client/src/endpoints/journal/shared'
import {
  LORE_ARCS,
  isChainId,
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
 * `GET /journal` (slices 049, 059): the discovered arcs only — lore arcs, then chain arcs, each once the player owns
 * one of its fragments, then « Chroniques du monde » once an entry is unlocked. Owned fragments only, no totals: the
 * response never reveals how many arcs or fragments exist, nor the title of a missing one.
 */
export async function getJournalOverview({ player_id }: { player_id: string }): Promise<JournalDataResponse> {
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const [
    owned,
    progress,
    world_entries,
    copies,
    opened_at,
  ] = await Promise.all([
    repository.journal.listFragments({ player_id }),
    repository.journal.listChainProgress({ player_id }),
    repository.journal.listWorldEntries(),
    repository.relic.listByPlayer({ player_id }),
    repository.player.getJournalOpenedAt(player_id),
  ])
  const unlocked_world = world_entries
    .map(entry => ({
      entry,
      definition: content.world_entries.get(entry.entry_code),
    }))
    .filter(item => item.definition)
  const opened = opened_at !== null
  if (!JournalService.isVisible({
    owned_fragments: owned.length,
    unlocked_world_entries: unlocked_world.length,
  })) {
    return {
      visible: false,
      opened,
      relics_tab: false,
      arcs: [],
      unread_count: 0,
    }
  }

  const owned_ids = new Set(owned.map(fragment => fragment.fragment_id))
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
  const isComplete = (arc: string) => JournalService.isArcComplete({
    owned_ids,
    arc_ids: content.source.fragments.filter(fragment => fragment.arc === arc).map(fragment => fragment.id),
  })

  const arcs: Arc[] = []
  for (const arc of LORE_ARCS) {
    const fragments = ownedIn(arc)
    if (fragments.length === 0) {
      continue
    }
    arcs.push({
      id: arc,
      title: LORE_ARC_TITLES[arc],
      kind: 'lore',
      complete: isComplete(arc),
      found: fragments.length,
      chain: null,
      fragments,
    })
  }

  for (const chain of content.chains.values()) {
    const fragments = ownedIn(chain.id)
    if (fragments.length === 0) {
      continue
    }
    const row = progress.find(candidate => candidate.chain_id === chain.id)
    const open = await repository.site.findPrivate({
      player_id,
      chain_id: chain.id,
    })
    arcs.push({
      id: chain.id,
      title: chain.title,
      kind: 'chain',
      complete: isComplete(chain.id),
      found: fragments.length,
      chain: {
        relic: chain.relic,
        acquisition: chain.acquisition,
        status: row?.status ?? 'in_progress',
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

  if (unlocked_world.length > 0) {
    arcs.push({
      id: 'world',
      title: LORE_ARC_TITLES.world,
      kind: 'world',
      complete: unlocked_world.length >= content.world_entries.size,
      found: unlocked_world.length,
      chain: null,
      fragments: unlocked_world
        .map(({
          entry,
          definition,
        }) => ({
          id: entry.entry_code,
          order: definition?.order ?? 0,
          title: definition?.title ?? entry.entry_code,
          acquired_at: entry.unlocked_at,
          unread: false,
        }))
        .sort((a, b) => a.order - b.order),
    })
  }

  return {
    visible: true,
    opened,
    relics_tab: JournalService.hasRelicClue({
      owns_relic_hint: owned.some(fragment => Boolean(content.fragments.get(fragment.fragment_id)?.relic_hint)),
      owns_chain_fragment: owned.some(fragment => isChainId(fragment.arc)),
      relic_copies: copies.length,
    }),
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
