import { Factory } from '#adapter/factory'
import { assertBuildingDiscovered } from '#app/command/building/discovery'
import { hasRelicClue } from '#app/query/journal/relic-clue'
import { ExpeditionWorld } from '#app/test-support/expedition-world'
import { EXPLORATION_CONTENT } from '#content/exploration/index'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingError } from '#core/building/error'
import type { RelicCopyRecord } from '#core/relic/type'
import { withRelicDiscovery } from '#web/handler/building/discovery'

describe('Reliquaire discovery (slices 050, 059)', () => {
  let world: ExpeditionWorld

  const own = (fragment_id: string) => {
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
      read_at: null,
    })
  }

  const reliquary = (level: number) => ({
    code: BuildingCode.RELIQUARY,
    level,
  })

  beforeEach(() => {
    world = new ExpeditionWorld()
    world.install()
    Factory.setExplorationContent(EXPLORATION_CONTENT)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('has a relic clue with a chain fragment or a relic copy, even without a visible Journal', async () => {
    expect(await hasRelicClue({ player_id: world.player_id })).toBe(false)
    own('frag.before.2')
    expect(await hasRelicClue({ player_id: world.player_id })).toBe(false)
    own('frag.mother_compass.1')
    expect(await hasRelicClue({ player_id: world.player_id })).toBe(true)

    world.fragments.length = 0
    world.relic_copies.push({ relic_code: 'rampart_key' } as RelicCopyRecord)
    expect(await hasRelicClue({ player_id: world.player_id })).toBe(true)
  })

  it('refuses to start a Reliquaire before a relic clue, but not one already built nor other buildings', async () => {
    await expect(assertBuildingDiscovered({
      player_id: world.player_id,
      building: reliquary(0),
    })).rejects.toThrow(BuildingError.RELIQUARY_UNDISCOVERED)
    await expect(assertBuildingDiscovered({
      player_id: world.player_id,
      building: reliquary(1),
    })).resolves.toBeUndefined()
    await expect(assertBuildingDiscovered({
      player_id: world.player_id,
      building: {
        code: BuildingCode.RESEARCH_LAB,
        level: 0,
      },
    })).resolves.toBeUndefined()

    own('frag.mother_compass.1')
    await expect(assertBuildingDiscovered({
      player_id: world.player_id,
      building: reliquary(0),
    })).resolves.toBeUndefined()
  })

  it('marks only an unbuilt, idle Reliquaire undiscovered in the building list', async () => {
    const lab = {
      code: BuildingCode.RESEARCH_LAB,
      level: 0,
    }
    expect(await withRelicDiscovery({
      player_id: world.player_id,
      entries: [ lab, reliquary(0) ],
      upgrade_queue: [],
    })).toEqual([ lab, {
      ...reliquary(0),
      undiscovered: true,
    } ])
    expect(await withRelicDiscovery({
      player_id: world.player_id,
      entries: [ reliquary(2) ],
      upgrade_queue: [],
    })).toEqual([ reliquary(2) ])
    expect(await withRelicDiscovery({
      player_id: world.player_id,
      entries: [ reliquary(0) ],
      upgrade_queue: [ { building_code: BuildingCode.RELIQUARY } ],
    })).toEqual([ reliquary(0) ])
    expect(await withRelicDiscovery({
      player_id: world.player_id,
      entries: [ {
        ...reliquary(0),
        upgrade_at: 2_000,
      } ],
      upgrade_queue: [],
    })).toEqual([ {
      ...reliquary(0),
      upgrade_at: 2_000,
    } ])

    world.relic_copies.push({ relic_code: 'rampart_key' } as RelicCopyRecord)
    expect(await withRelicDiscovery({
      player_id: world.player_id,
      entries: [ reliquary(0) ],
      upgrade_queue: [],
    })).toEqual([ reliquary(0) ])
  })
})
