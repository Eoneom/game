import { Factory } from '#adapter/factory'
import { revealCells } from '#app/command/map/reveal'
import { copyAllianceKnowledge } from '#app/command/map/alliance'
import { MapWorld } from '#app/test-support/map-world'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { ReportType } from '#core/communication/value/report-type'
import { discCells } from '#core/world/fog/vision'

/** Every source of knowledge goes through `revealCells` (slice 064 §4). */
describe('revealCells and the engine fog port (slice 064)', () => {
  let world: MapWorld
  const AT = 1_000_000

  beforeEach(() => {
    world = new MapWorld().install()
    world.addPlayer('me')
    world.addPlayer('enemy', { faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY })
    world.addPlayer('ally')
    world.addPlayer('alpha', {
      faction_code: FactionCode.THE_ASH_LITURGY,
      system_controlled: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sets the bits, returns only the new cells and counts them in cells_mapped', async () => {
    const first = await revealCells({
      player_id: 'me',
      cells: discCells({
        x: 10,
        y: 10,
      }, 1),
      at: AT,
      source: 'explore',
    })
    const second = await revealCells({
      player_id: 'me',
      cells: discCells({
        x: 10,
        y: 10,
      }, 2),
      at: AT,
      source: 'explore',
    })

    expect(first.newly).toBe(5)
    expect(second.newly).toBe(8)
    expect(world.mappedCount('me')).toBe(13)
    expect(world.counters.filter(entry => entry.counter === 'cells_mapped').map(entry => entry.delta)).toEqual([
      5,
      8,
    ])
  })

  it('ignores cells outside the world and counts a cell given twice once', async () => {
    const result = await revealCells({
      player_id: 'me',
      cells: [
        {
          x: 0,
          y: 5,
        },
        {
          x: 3,
          y: 3,
        },
        {
          x: 3,
          y: 3,
        },
      ],
      at: AT,
      source: 'explore',
    })

    expect(result.newly).toBe(1)
  })

  it('lists the public sites found on new cells only', async () => {
    world.addPublicSite('site-1', {
      x: 12,
      y: 10,
    })
    const first = await revealCells({
      player_id: 'me',
      cells: discCells({
        x: 11,
        y: 10,
      }, 1),
      at: AT,
      source: 'explore',
    })
    const again = await revealCells({
      player_id: 'me',
      cells: discCells({
        x: 11,
        y: 10,
      }, 1),
      at: AT,
      source: 'explore',
    })

    expect(first.sites_found).toEqual([
      expect.objectContaining({
        site_id: 'site-1',
        x: 12,
        y: 10,
      }),
    ])
    expect(again.sites_found).toEqual([])
  })

  it('writes sightings of foreign settlements, records a first contact once with its report, and drops a sighting seen empty', async () => {
    world.addCity('enemy-city', 'enemy', {
      x: 20,
      y: 20,
    })
    const first = await revealCells({
      player_id: 'me',
      cells: discCells({
        x: 20,
        y: 20,
      }, 1),
      at: AT,
      source: 'explore',
    })
    await revealCells({
      player_id: 'me',
      cells: [
        {
          x: 20,
          y: 20,
        },
      ],
      at: AT + 1,
      source: 'spy',
    })

    expect(first.contacts).toEqual([
      expect.objectContaining({
        player_id: 'enemy',
        kind: 'city',
        x: 20,
        y: 20,
      }),
    ])
    expect(world.contacts).toHaveLength(1)
    expect(world.reports.filter(report => report.type === ReportType.CONTACT)).toHaveLength(1)
    expect(world.eventsNamed(AppEvent.WorldFirstContact)).toHaveLength(1)
    expect(world.sightings).toEqual([
      expect.objectContaining({
        player_id: 'me',
        settlement_id: 'enemy-city',
        seen_at: AT + 1,
      }),
    ])

    world.cities = []
    await revealCells({
      player_id: 'me',
      cells: [
        {
          x: 20,
          y: 20,
        },
      ],
      at: AT + 2,
      source: 'spy',
    })
    expect(world.sightings).toEqual([])
  })

  it('records signup contacts silently', async () => {
    world.addCity('enemy-city', 'enemy', {
      x: 5,
      y: 6,
    })
    await revealCells({
      player_id: 'me',
      cells: discCells({
        x: 5,
        y: 5,
      }, 2),
      at: AT,
      source: 'signup',
    })

    expect(world.contacts).toHaveLength(1)
    expect(world.reports).toHaveLength(0)
    expect(world.counters.filter(entry => entry.counter === 'first_contacts')).toEqual([])
  })

  it('gives a system player the bits and sightings only', async () => {
    world.addCity('enemy-city', 'enemy', {
      x: 20,
      y: 20,
    })
    await revealCells({
      player_id: 'alpha',
      cells: discCells({
        x: 20,
        y: 20,
      }, 1),
      at: AT,
      source: 'explore',
    })

    expect(world.mappedCount('alpha')).toBe(5)
    expect(world.contacts).toEqual([])
    expect(world.counters).toEqual([])
    expect(world.eventsNamed(AppEvent.WorldMapRevealed)).toEqual([])
  })

  it('sends world:map-revealed with the new cells to the revealer and their allies', async () => {
    world.ally('a1', [
      'me',
      'ally',
    ])
    await revealCells({
      player_id: 'me',
      cells: [
        {
          x: 7,
          y: 8,
        },
      ],
      at: AT,
      source: 'explore',
    })

    const [ event ] = world.eventsNamed(AppEvent.WorldMapRevealed) as { player_ids: string[], cells: number[][] }[]
    expect(event.player_ids.sort()).toEqual([
      'ally',
      'me',
    ])
    expect(event.cells.map(cell => cell.slice(0, 2))).toEqual([
      [
        7,
        8,
      ],
    ])
  })

  describe('engine hooks', () => {
    it('signup maps the disc of 4 and the nearest tier-1 site within 15 cells, not one beyond', async () => {
      world.addPublicSite('near', {
        x: 20,
        y: 30,
      })
      world.addPublicSite('far', {
        x: 20,
        y: 40,
      })
      world.addPublicSite('tier-2', {
        x: 20,
        y: 26,
      }, 2)
      await Factory.getFogPort().onSignup({
        player_id: 'me',
        city: {
          x: 20,
          y: 20,
        },
        system_controlled: false,
        at: AT,
      })

      expect(world.mappedCount('me')).toBe(41 + 1)
      expect(world.knows('me', {
        x: 20,
        y: 30,
      })).toBe(true)
      expect(world.knows('me', {
        x: 20,
        y: 26,
      })).toBe(false)
      expect(world.knows('me', {
        x: 20,
        y: 40,
      })).toBe(false)
    })

    it('a new outpost maps a disc of 2, or 3 with Détection 4', async () => {
      await Factory.getFogPort().onSettlementChanged({
        coordinates: {
          x: 10,
          y: 10,
        },
        at: AT,
        gained: {
          player_id: 'me',
          kind: 'outpost',
        },
      })
      expect(world.mappedCount('me')).toBe(13)

      world.detection.set('ally', 4)
      await Factory.getFogPort().onSettlementChanged({
        coordinates: {
          x: 30,
          y: 30,
        },
        at: AT,
        gained: {
          player_id: 'ally',
          kind: 'outpost',
        },
      })
      expect(world.mappedCount('ally')).toBe(25)
    })

    it('reaching Détection 4 maps the outposts\' widened ring and changes vision', async () => {
      world.addOutpost('o1', 'me', {
        x: 10,
        y: 10,
      })
      await Factory.getFogPort().onDetectionResearched({
        player_id: 'me',
        level: 4,
        at: AT,
      })

      expect(world.mappedCount('me')).toBe(25)
      expect(world.eventsNamed(AppEvent.WorldVisionChanged)).toHaveLength(1)

      await Factory.getFogPort().onDetectionResearched({
        player_id: 'me',
        level: 5,
        at: AT,
      })
      expect(world.mappedCount('me')).toBe(25)
    })

    it('knows: own and allies\' maps; system players know everything', async () => {
      world.ally('a1', [
        'me',
        'ally',
      ])
      await revealCells({
        player_id: 'ally',
        cells: [
          {
            x: 3,
            y: 4,
          },
        ],
        at: AT,
        source: 'explore',
      })
      const fog = Factory.getFogPort()

      expect(await fog.knows({
        player_id: 'me',
        coordinates: {
          x: 3,
          y: 4,
        },
      })).toBe(true)
      expect(await fog.knows({
        player_id: 'enemy',
        coordinates: {
          x: 3,
          y: 4,
        },
      })).toBe(false)
      expect(await fog.knows({
        player_id: 'alpha',
        coordinates: {
          x: 30,
          y: 30,
        },
      })).toBe(true)
    })

    it('viewer: union of the members\' maps, vision from every member\'s sources, En vue inside Cartographié', async () => {
      world.ally('a1', [
        'me',
        'ally',
      ])
      world.addCity('my-city', 'me', {
        x: 10,
        y: 10,
      })
      world.addCity('ally-city', 'ally', {
        x: 30,
        y: 30,
      })
      await Factory.getFogPort().onSignup({
        player_id: 'me',
        city: {
          x: 10,
          y: 10,
        },
        system_controlled: false,
        at: AT,
      })
      const viewer = await Factory.getFogPort().viewer('me')

      expect(viewer.member_ids.sort()).toEqual([
        'ally',
        'me',
      ])
      expect(viewer.vision_sources.map(source => [
        source.kind,
        source.radius,
        source.owner_player_id,
      ])).toEqual([
        [
          'city',
          3,
          'me',
        ],
        [
          'city',
          3,
          'ally',
        ],
      ])
      // The ally's city is in vision but never mapped: not En vue.
      expect(viewer.knowledge?.has({
        x: 30,
        y: 30,
      })).toBe(false)
      expect(viewer.vision?.has({
        x: 13,
        y: 10,
      })).toBe(true)
    })

    it('onIncomingAttack maps the origin from effective Détection 2, never when concealed', async () => {
      world.detection.set('me', 2)
      const fog = Factory.getFogPort()
      await fog.onIncomingAttack({
        defender_player_id: 'me',
        origin: {
          x: 33,
          y: 33,
        },
        concealed: true,
        target_city_id: null,
        at: AT,
      })
      expect(world.knows('me', {
        x: 33,
        y: 33,
      })).toBe(false)

      await fog.onIncomingAttack({
        defender_player_id: 'me',
        origin: {
          x: 33,
          y: 33,
        },
        concealed: false,
        target_city_id: null,
        at: AT,
      })
      expect(world.knows('me', {
        x: 33,
        y: 33,
      })).toBe(true)
    })

    it('hidesStack: an Ombre-only stack below Détection 5, never a mixed one', async () => {
      const fog = Factory.getFogPort()
      const shade = world.addTroops('enemy', {
        x: 2,
        y: 2,
      }, 'shadows.shade' as never, 3)
      const scout = world.addTroops('enemy', {
        x: 2,
        y: 2,
      }, 'explorer' as never, 1)

      expect(await fog.hidesStack({
        viewer_id: 'me',
        troops: [ shade ],
      })).toBe(true)
      expect(await fog.hidesStack({
        viewer_id: 'me',
        troops: [
          shade,
          scout,
        ],
      })).toBe(false)
      world.detection.set('me', 5)
      expect(await fog.hidesStack({
        viewer_id: 'me',
        troops: [ shade ],
      })).toBe(false)
    })
  })

  describe('alliance departure', () => {
    it('copies the union and the latest sightings into the departing member, without counter nor contact', async () => {
      world.ally('a1', [
        'me',
        'ally',
      ])
      world.addCity('enemy-city', 'enemy', {
        x: 20,
        y: 20,
      })
      await revealCells({
        player_id: 'ally',
        cells: discCells({
          x: 20,
          y: 20,
        }, 1),
        at: AT,
        source: 'explore',
      })
      world.counters = []
      await copyAllianceKnowledge({
        departed_ids: [ 'me' ],
        member_ids: [
          'me',
          'ally',
        ],
        at: AT + 10,
      })

      expect(world.mappedCount('me')).toBe(5)
      expect(world.sightings.filter(row => row.player_id === 'me')).toEqual([
        expect.objectContaining({
          settlement_id: 'enemy-city',
          seen_at: AT,
        }),
      ])
      expect(world.counters).toEqual([])
      expect(world.contacts.filter(row => row.player_id === 'me')).toEqual([])
      expect(world.eventsNamed(AppEvent.WorldKnowledgeChanged)).toHaveLength(1)
    })
  })
})
