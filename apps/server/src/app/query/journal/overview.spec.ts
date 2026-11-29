import { Factory } from '#adapter/factory'
import { markJournalOpened } from '#app/command/journal/opened'
import { getJournalOverview } from '#app/query/journal/overview'
import { ExpeditionWorld } from '#app/test-support/expedition-world'
import {
  EXPLORATION_CONTENT,
  buildExplorationContent,
} from '#content/exploration/index'
import type { RelicCopyRecord } from '#core/relic/type'

/** Removed from the 049 shape: they would reveal the size of the story. */
const LEAKY_KEYS = /"(locked|total|owned|step)"|not_started/

describe('Journal discovery (slice 059)', () => {
  let world: ExpeditionWorld

  const own = (fragment_id: string, read_at: number | null = null) => {
    const definition = EXPLORATION_CONTENT.fragments.get(fragment_id)
    if (!definition) {
      throw new Error(`unknown fragment ${fragment_id}`)
    }
    world.fragments.push({
      player_id: world.player_id,
      fragment_id,
      arc: definition.arc,
      title: definition.title,
      rendered_text: definition.text,
      site_event_id: null,
      acquired_at: 500,
      read_at,
    })
  }

  beforeEach(() => {
    world = new ExpeditionWorld()
    world.install()
    Factory.setExplorationContent(EXPLORATION_CONTENT)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('hides the Journal of a player without fragment nor world entry', async () => {
    expect(await getJournalOverview({ player_id: world.player_id })).toEqual({
      visible: false,
      opened: false,
      relics_tab: false,
      arcs: [],
      unread_count: 0,
    })
  })

  it('returns only the arc of the first fragment, its owned fragments and no total', async () => {
    own('frag.before.3')
    const journal = await getJournalOverview({ player_id: world.player_id })
    expect(journal).toMatchObject({
      visible: true,
      opened: false,
      relics_tab: false,
      unread_count: 1,
    })
    expect(journal.arcs).toEqual([
      {
        id: 'before',
        title: 'Le monde d\'avant',
        kind: 'lore',
        complete: false,
        found: 1,
        chain: null,
        fragments: [
          {
            id: 'frag.before.3',
            order: 3,
            title: 'Bulletin météo du 3 août',
            acquired_at: 500,
            unread: true,
          },
        ],
      },
    ])
    const json = JSON.stringify(journal)
    expect(json).not.toMatch(LEAKY_KEYS)
    // No undiscovered arc (ids or titles), no missing fragment title.
    expect(json).not.toContain('last_years')
    expect(json).not.toContain('Les dernières années')
    expect(json).not.toContain('Chroniques du monde')
    for (const chain of EXPLORATION_CONTENT.chains.values()) {
      expect(json).not.toContain(`"${chain.id}"`)
      expect(json).not.toContain(chain.title)
    }
    expect(json).not.toContain('Compagnon pense à tout')
    expect(json).not.toContain('Bienvenue sur le Campus Ostrel-3')
  })

  it('shows a chain only once started, with its open site, and opens the « Reliques » tab', async () => {
    own('frag.before.1', 100)
    own('frag.mother_compass.1')
    world.chains.push({
      player_id: world.player_id,
      chain_id: 'mother_compass',
      step: 1,
      status: 'in_progress',
      started_at: 500,
      completed_at: null,
    })
    world.addSite({
      coordinates: {
        x: 12,
        y: 14,
      },
      kind: 'trace',
      type: 'trace',
      owner_player_id: world.player_id,
      chain_id: 'mother_compass',
      chain_step: 2,
      tier: null,
      visits_left: null,
    })
    const journal = await getJournalOverview({ player_id: world.player_id })
    expect(journal.relics_tab).toBe(true)
    expect(journal.arcs.map(arc => arc.id)).toEqual([
      'before',
      'mother_compass',
    ])
    expect(journal.arcs[1]).toMatchObject({
      kind: 'chain',
      complete: false,
      found: 1,
      chain: {
        relic: 'mother_compass',
        acquisition: 'rebuild',
        status: 'in_progress',
        open_site: {
          coordinates: {
            x: 12,
            y: 14,
          }
        },
      },
    })
    const json = JSON.stringify(journal)
    expect(json).not.toMatch(LEAKY_KEYS)
    expect(json).not.toContain('Carnet de route, T. Orée')
    expect(json).not.toContain('strain_heart')
  })

  it('shows « Chroniques du monde » alone when only a world entry is unlocked', async () => {
    world.world_entries.push({
      entry_code: 'frag.world.2',
      world_event_id: null,
      unlocked_at: 700,
    })
    const journal = await getJournalOverview({ player_id: world.player_id })
    expect(journal).toMatchObject({
      visible: true,
      relics_tab: false,
      unread_count: 0,
    })
    expect(journal.arcs).toEqual([
      {
        id: 'world',
        title: 'Chroniques du monde',
        kind: 'world',
        complete: false,
        found: 1,
        chain: null,
        fragments: [
          {
            id: 'frag.world.2',
            order: 2,
            title: 'Transcription de la boucle',
            acquired_at: 700,
            unread: false,
          },
        ],
      },
    ])
    expect(JSON.stringify(journal)).not.toContain('Les portes blanches')
  })

  it('calls an arc complete only when every fragment of it is owned', async () => {
    const before = EXPLORATION_CONTENT.source.fragments.filter(fragment => fragment.arc === 'before')
    before.slice(0, -1).forEach(fragment => own(fragment.id, 100))
    expect((await getJournalOverview({ player_id: world.player_id })).arcs[0]).toMatchObject({
      complete: false,
      found: before.length - 1,
    })
    own(before[before.length - 1].id, 100)
    expect((await getJournalOverview({ player_id: world.player_id })).arcs[0]).toMatchObject({
      complete: true,
      found: before.length,
    })
  })

  it('opens the « Reliques » tab with a fragment hinting at a relic, or a relic copy', async () => {
    own('frag.before.2')
    expect((await getJournalOverview({ player_id: world.player_id })).relics_tab).toBe(false)

    Factory.setExplorationContent(buildExplorationContent({
      ...EXPLORATION_CONTENT.source,
      fragments: EXPLORATION_CONTENT.source.fragments.map(fragment => (fragment.id === 'frag.before.2'
        ? {
          ...fragment,
          relic_hint: 'ostrel_prism' as const,
        }
        : fragment)),
    }))
    expect((await getJournalOverview({ player_id: world.player_id })).relics_tab).toBe(true)

    Factory.setExplorationContent(EXPLORATION_CONTENT)
    world.relic_copies.push({ relic_code: 'rampart_key' } as RelicCopyRecord)
    expect((await getJournalOverview({ player_id: world.player_id })).relics_tab).toBe(true)
  })

  it('marks the opening page as shown once, keeping the first time', async () => {
    own('frag.before.1')
    await expect(markJournalOpened({
      player_id: world.player_id,
      at: 1_000,
    })).resolves.toEqual({ opened_at: 1_000 })
    await expect(markJournalOpened({
      player_id: world.player_id,
      at: 2_000,
    })).resolves.toEqual({ opened_at: 1_000 })
    expect((await getJournalOverview({ player_id: world.player_id })).opened).toBe(true)
  })
})
