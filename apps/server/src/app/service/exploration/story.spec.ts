import { Factory } from '#adapter/factory'
import { JournalStoryGrantPort } from '#app/service/exploration/story-grant'
import { JournalStoryStatePort } from '#app/service/exploration/story-state'
import { ExpeditionWorld } from '#app/test-support/expedition-world'
import { fixtureExplorationContent } from '#app/test-support/exploration-content'

describe('story ports of slice 052, bound by slice 049', () => {
  let world: ExpeditionWorld

  beforeEach(() => {
    world = new ExpeditionWorld()
    world.install()
    Factory.setExplorationContent(fixtureExplorationContent())
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as never)
    world.fragments.push({
      player_id: world.player_id,
      fragment_id: 'frag.before.1',
      arc: 'before',
      title: 'Titre',
      rendered_text: 'Texte.',
      site_event_id: null,
      acquired_at: 0,
      read_at: null,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers the story metrics from the Journal', async () => {
    const port = new JournalStoryStatePort()
    expect(await port.hasFragment({
      player_id: world.player_id,
      fragment_id: 'frag.before.1',
    })).toBe(true)
    expect(await port.fragmentCount({
      player_id: world.player_id,
      arc: 'before',
    })).toBe(1)
    await port.hasVisitedSite({
      player_id: world.player_id,
      site_code: 'mother_compass.3',
    })
    expect(world.repository.site_event.hasResolvedChainStep).toHaveBeenCalledWith({
      player_id: world.player_id,
      chain_id: 'mother_compass',
      step: 3,
    })
    await port.hasVisitedSite({
      player_id: world.player_id,
      site_code: 'bunker',
    })
    expect(world.repository.site.hasVisitedType).toHaveBeenCalledWith({
      player_id: world.player_id,
      type: 'bunker',
    })
    // Slice 050: a copy held or in transit counts, a reserved one (rebuild in progress) does not.
    const listByPlayer = vi.fn(async () => [
      {
        relic_code: 'ostrel_prism',
        state: 'reserved',
      },
      {
        relic_code: 'mother_compass',
        state: 'in_transit',
      },
    ])
    ;(world.repository as unknown as { relic: unknown }).relic = { listByPlayer }
    expect(await port.holdsRelic({
      player_id: world.player_id,
      relic_code: 'mother_compass',
    })).toBe(true)
    expect(await port.holdsRelic({
      player_id: world.player_id,
      relic_code: 'ostrel_prism',
    })).toBe(false)
  })

  it('grants a fragment and the next chain site, ignoring anything else', async () => {
    world.chains.push({
      player_id: world.player_id,
      chain_id: 'mother_compass',
      step: 1,
      status: 'in_progress',
      started_at: 0,
      completed_at: null,
    })
    await new JournalStoryGrantPort().grant({
      player_id: world.player_id,
      grants: [
        {
          kind: 'fragment',
          code: 'frag.before.2',
        },
        {
          kind: 'site_reveal',
          code: 'mother_compass.2',
        },
        {
          kind: 'site_reveal',
          code: 'mother_compass.4',
        },
      ],
    })
    expect(world.fragments.map(fragment => fragment.fragment_id)).toEqual([
      'frag.before.1',
      'frag.before.2',
    ])
    expect([ ...world.sites.values() ]).toEqual([
      expect.objectContaining({
        kind: 'trace',
        chain_id: 'mother_compass',
        chain_step: 2,
      }),
    ])
  })
})
