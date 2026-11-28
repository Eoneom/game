import { Factory } from '#adapter/factory'
import { resolveSiteEvent } from '#app/command/expedition/resolve'
import { finishTroopExploreMovement } from '#app/command/troop/movement/finish/explore'
import { ExpeditionWorld } from '#app/test-support/expedition-world'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { EXPLORATION_CONTENT } from '#content/exploration/index'
import { TroopCode } from '#core/troop/constant/code'
import type { RelicDigResult } from '#core/expedition/type'

const AT = 2_000_000

/** Dig and surfacing sites with the real chains (slices 050 / 051): relic claims, consolation, completion. */
describe('relic digs (slice 050)', () => {
  let world: ExpeditionWorld
  let dig: ReturnType<typeof vi.fn>

  const answer = (result: RelicDigResult) => dig.mockResolvedValue({
    result,
    copy_id: result === 'claimed' ? 'copy-1' : null,
  })

  beforeEach(() => {
    world = new ExpeditionWorld()
    world.install()
    Factory.setExplorationContent(EXPLORATION_CONTENT)
    dig = vi.fn()
    vi.spyOn(Factory, 'getRelicExcavationPort').mockReturnValue({ dig } as never)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as never)
    // The player owns the first five fragments of « Le Cœur de Souche » and stands at its dig site.
    for (let step = 1; step <= 5; step += 1) {
      world.fragments.push({
        player_id: world.player_id,
        fragment_id: `frag.strain_heart.${step}`,
        arc: 'strain_heart',
        title: 'T',
        rendered_text: 'X',
        site_event_id: null,
        acquired_at: 0,
        read_at: null,
      })
    }
    world.chains.push({
      player_id: world.player_id,
      chain_id: 'strain_heart',
      step: 5,
      status: 'in_progress',
      started_at: 0,
      completed_at: null,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const digOnce = async (site_id: string, coordinates: { x: number, y: number }) => {
    const movement = world.addExplore({
      destination: coordinates,
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 4,
        },
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 4,
        },
      ],
      site_id,
    })
    await finishTroopExploreMovement({
      player_id: world.player_id,
      movement_id: movement.id,
      arrived_at: AT,
    })
    const pending = [ ...world.site_events.values() ].find(record => record.status === 'pending')
    expect(pending?.event_id).toBe('evt.strain_heart.06')
    await resolveSiteEvent({
      site_event_id: pending!.id,
      player_id: world.player_id,
      choice_id: 'careful',
      by: 'player',
      at: AT,
    })
    return world.reports.at(-1)?.metadata
  }

  it('claims the relic, grants the last fragment and completes the excavation chain', async () => {
    const recorder = spyObjectiveRecorder()
    answer('claimed')
    const site = world.addSite({
      coordinates: {
        x: 15,
        y: 15,
      },
      kind: 'dig',
      type: 'dig',
      tier: null,
      visits_left: null,
      owner_player_id: world.player_id,
      chain_id: 'strain_heart',
      chain_step: 6,
    })
    const metadata = await digOnce(site.id, site.coordinates)
    expect(dig).toHaveBeenCalledWith(expect.objectContaining({
      relic_code: 'strain_heart',
      origin: {
        x: 10,
        y: 10,
      },
    }))
    expect(metadata?.relic).toEqual({
      code: 'strain_heart',
      name: 'Le Cœur de Souche',
      result: 'claimed',
    })
    expect(world.fragments.map(fragment => fragment.fragment_id)).toContain('frag.strain_heart.6')
    expect(world.chains[0]).toMatchObject({
      step: 6,
      status: 'completed',
    })
    expect(recorder.count).toHaveBeenCalledWith({
      player_id: world.player_id,
      counter: 'story_chains_completed',
    })
  })

  it('gives the consolation once when no copy is left, keeps the site and still completes the story', async () => {
    answer('none_left')
    const site = world.addSite({
      coordinates: {
        x: 15,
        y: 15,
      },
      kind: 'dig',
      type: 'dig',
      tier: null,
      visits_left: null,
      owner_player_id: world.player_id,
      chain_id: 'strain_heart',
      chain_step: 6,
    })
    const first = await digOnce(site.id, site.coordinates)
    expect(first?.outcome.text).toBe('Quelqu\'un est passé avant vous. Il ne reste que l\'empreinte.')
    expect(first?.resources_found).toMatchObject({
      plasma: 500,
      water: 100,
    })
    expect(world.sites.get(site.id)?.consolation_at).toBe(AT)
    expect(world.fragments.map(fragment => fragment.fragment_id)).toContain('frag.strain_heart.6')
    expect(world.chains[0].status).toBe('in_progress')

    const second = await digOnce(site.id, site.coordinates)
    expect(second?.resources_found.plasma).toBe(0)
    expect(world.sites.has(site.id)).toBe(true)
  })

  it('plays the dig event without the fragment at a surfacing site, for anyone', async () => {
    answer('blocked')
    world.fragments.length = 0
    world.chains.length = 0
    const site = world.addSite({
      coordinates: {
        x: 15,
        y: 15,
      },
      kind: 'surfacing',
      type: 'dig',
      tier: null,
      visits_left: null,
      relic_code: 'strain_heart',
      world_event_id: 'world-event-1',
    })
    const movement = world.addExplore({
      destination: site.coordinates,
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 4,
        },
      ],
      site_id: site.id,
    })
    await finishTroopExploreMovement({
      player_id: world.player_id,
      movement_id: movement.id,
      arrived_at: AT,
    })
    const pending = [ ...world.site_events.values() ].find(record => record.status === 'pending')
    expect(pending?.event_id).toBe('evt.strain_heart.06.surfacing')
    await resolveSiteEvent({
      site_event_id: pending!.id,
      player_id: world.player_id,
      choice_id: 'careful',
      by: 'player',
      at: AT,
    })
    const metadata = world.reports.at(-1)?.metadata
    expect(metadata?.relic?.result).toBe('blocked')
    expect(metadata?.outcome.text).toBe('Vous ne pouvez pas porter cette relique.')
    expect(metadata?.fragments).toEqual([])
    expect(metadata?.resources_found.plasma).toBe(0)
  })
})
