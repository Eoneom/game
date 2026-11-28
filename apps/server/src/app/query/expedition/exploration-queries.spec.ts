import { Factory } from '#adapter/factory'
import { finishTroopExploreMovement } from '#app/command/troop/movement/finish/explore'
import { getExpeditionEvent } from '#app/query/expedition/view'
import {
  getJournalOverview,
  readJournalFragment,
} from '#app/query/journal/overview'
import { listVisibleWorldSites } from '#app/query/world/sites'
import { ExpeditionWorld } from '#app/test-support/expedition-world'
import { fixtureExplorationContent } from '#app/test-support/exploration-content'
import { EXPLORATION_CONTENT } from '#content/exploration/index'
import { ExpeditionError } from '#core/expedition/error'
import { JournalError } from '#core/journal/error'
import { TroopCode } from '#core/troop/constant/code'

describe('exploration queries (slice 049)', () => {
  let world: ExpeditionWorld

  beforeEach(() => {
    world = new ExpeditionWorld()
    world.install()
    Factory.setExplorationContent(fixtureExplorationContent())
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists public sites and the viewer’s own private sites only, with visits and expeditions', async () => {
    const visited = world.addSite({
      coordinates: {
        x: 15,
        y: 15,
      },
      tier: 2,
      expires_at: 99_000,
    })
    world.addSite({
      coordinates: {
        x: 20,
        y: 20,
      },
      kind: 'trace',
      type: 'trace',
      owner_player_id: 'someone-else',
      chain_id: 'mother_compass',
      chain_step: 2,
    })
    const own = world.addSite({
      coordinates: {
        x: 25,
        y: 25,
      },
      kind: 'trace',
      type: 'trace',
      owner_player_id: world.player_id,
      chain_id: 'mother_compass',
      chain_step: 2,
      tier: null,
      visits_left: null,
    })
    world.repository.site.listVisitedSiteIds = vi.fn().mockResolvedValue([ visited.id ])
    world.addExplore({
      destination: own.coordinates,
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 1,
        } 
      ],
      site_id: own.id,
    })

    const sites = await listVisibleWorldSites({
      player_id: world.player_id,
      at: 1000,
    })

    expect(sites.map(site => site.id).sort()).toEqual([
      visited.id,
      own.id,
    ].sort())
    expect(sites.find(site => site.id === visited.id)).toMatchObject({
      name: 'Bunker effondré',
      tier: 2,
      visits_left: 4,
      visited_by_me: true,
      expires_at: 99_000,
      chain: null,
      has_my_expedition: false,
    })
    expect(sites.find(site => site.id === own.id)).toMatchObject({
      name: 'Dernier relais',
      tier: null,
      visits_left: null,
      chain: {
        id: 'mother_compass',
        title: 'La Boussole-Mère',
        step: 2,
      },
      has_my_expedition: true,
    })
  })

  it('shows the owner the scene and choices of a pending event, never its outcomes', async () => {
    const site = world.addSite({
      coordinates: {
        x: 15,
        y: 15,
      },
    })
    const movement = world.addExplore({
      destination: site.coordinates,
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 1,
        } 
      ],
      site_id: site.id,
    })
    await finishTroopExploreMovement({
      player_id: world.player_id,
      movement_id: movement.id,
      arrived_at: 1000,
    })
    const [ record ] = world.site_events.values()
    const view = await getExpeditionEvent({
      player_id: world.player_id,
      site_event_id: record.id,
    })
    expect(view).toMatchObject({
      status: 'pending',
      event: {
        title: 'La porte',
        image: '/sites/bunker.png',
      },
      default_choice_id: 'careful',
      result: null,
    })
    expect(view.choices).toEqual([
      {
        id: 'bold',
        stance: 'bold',
        label: 'Forcer',
        hint: null,
        available: false,
        requirement_text: 'Il faut une unité de combat',
      },
      expect.objectContaining({
        id: 'careful',
        available: true,
      }),
      expect.objectContaining({
        id: 'leave',
        available: true,
      }),
    ])
    expect(JSON.stringify(view)).not.toMatch(/weight|outcomes|seed/)
    await expect(getExpeditionEvent({
      player_id: 'other',
      site_event_id: record.id,
    })).rejects.toThrow(ExpeditionError.EVENT_NOT_OWNER)
  })

  it('locks last_years, counts owned fragments without naming missing ones, and marks a fragment read', async () => {
    Factory.setExplorationContent(EXPLORATION_CONTENT)
    world.fragments.push({
      player_id: world.player_id,
      fragment_id: 'frag.before.3',
      arc: 'before',
      title: 'Bulletin météo du 3 août',
      rendered_text: 'Texte rendu.',
      site_event_id: null,
      acquired_at: 500,
      read_at: null,
    })
    const journal = await getJournalOverview({ player_id: world.player_id })
    expect(journal.unread_count).toBe(1)
    expect(journal.arcs.map(arc => [
      arc.id,
      arc.locked,
      arc.owned,
      arc.total,
    ])).toEqual([
      [
        'before',
        false,
        1,
        8,
      ],
      [
        'last_years',
        true,
        0,
        8,
      ],
      // Slice 051: the six chains, locked (« ??? ») until started.
      ...[
        [
          'mother_compass',
          6,
        ],
        [
          'strain_heart',
          6,
        ],
        [
          'rampart_key',
          7,
        ],
        [
          'first_ash_censer',
          6,
        ],
        [
          'ostrel_prism',
          6,
        ],
        [
          'varga_eye',
          7,
        ],
      ].map(([
        id,
        total,
      ]) => [
        id,
        true,
        0,
        total,
      ]),
    ])
    expect(JSON.stringify(journal)).not.toContain('Compagnon pense à tout')
    expect(JSON.stringify(journal)).not.toContain('Bordereau')

    const fragment = await readJournalFragment({
      player_id: world.player_id,
      fragment_id: 'frag.before.3',
      at: 900,
    })
    expect(fragment).toMatchObject({
      text: 'Texte rendu.',
      source: 'Radio locale, An −27',
      order: 3,
    })
    expect(world.fragments[0].read_at).toBe(900)
    await expect(readJournalFragment({
      player_id: world.player_id,
      fragment_id: 'frag.before.1',
      at: 900,
    })).rejects.toThrow(JournalError.FRAGMENT_NOT_OWNED)
  })
})
