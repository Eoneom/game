import assert from 'assert'
import {
  testAiCity,
  testAiOutpost,
  testAiState,
  testKnownCell,
} from '#app/test-support/ai-state'
import { BuildingCode } from '#core/building/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import {
  getSystemAiProfile,
  SystemAiProfileId,
} from '#core/player/system/ai-profile'
import {
  chooseCitySite,
  generateGoalPlans,
} from '#core/player/system/goal/generator'
import { NEUTRAL_DEFICITS } from '#core/player/system/goal/deficit'
import { EMPTY_SYSTEM_PLAYER_MEMORY } from '#core/player/system/memory'
import {
  AiGoalCode,
  type AiGoalPlan,
  type AiState,
} from '#core/player/system/goal/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { Terrain } from '#core/world/value/terrain'
import { gameHoursMs } from '#core/player/system/goal/roster'
import { cityBuildingCapacity } from '#core/player/system/goal/city'
import { pacingBuildingLevels } from '#core/player/system/goal/pacing'

const goal = (state: AiState, code: AiGoalCode): AiGoalPlan => {
  const found = generateGoalPlans(state).plans.find(entry => entry.code === code)
  assert.ok(found, `goal ${code}`)
  return found
}

describe('goal generator (slice 058)', () => {
  it('raises the capital\'s cloning factory one level at a time toward the founder (chain from level 2)', () => {
    const state = testAiState()
    const founding = goal(state, AiGoalCode.FOUND_CITY)

    assert.ok(founding.chain.some(item => item.label === `[b:${BuildingCode.CLONING_FACTORY}] 9`))
    const upgrade = founding.steps.find(step => step.step.kind === 'upgrade')
    assert.deepStrictEqual(upgrade?.step, {
      kind: 'upgrade',
      city_id: 'city-capital',
      building: BuildingCode.CLONING_FACTORY,
      level: 3,
    })
  })

  it('unlocks the gatherers through architecture and the cloning factory', () => {
    const city = testAiCity({
      levels: {
        [BuildingCode.CLONING_FACTORY]: 0,
        [BuildingCode.RESEARCH_LAB]: 1,
      },
    })
    const state = testAiState({
      cities: [ city ],
      technologies: {},
      projected_technologies: {},
    })
    const unlock = goal(state, AiGoalCode.UNLOCK_GATHERERS)

    assert.strictEqual(unlock.status, 'active')
    assert.deepStrictEqual(unlock.chain.map(item => item.label), [
      `[t:${TechnologyCode.ARCHITECTURE}] 1`,
      `[b:${BuildingCode.RESEARCH_LAB}] 2`,
      `[t:${TechnologyCode.ARCHITECTURE}] 2`,
      `[b:${BuildingCode.CLONING_FACTORY}] 1`,
      `[b:${BuildingCode.CLONING_FACTORY}] 2`,
    ])
    // Research lab 2 and architecture 1 can start together; the cloning factory waits for architecture 2.
    assert.deepStrictEqual(unlock.steps.map(step => step.step.kind).sort(), [
      'research',
      'upgrade',
    ])
  })

  it('claims an outpost with the gatherer of its best needed resource and never a scout', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 5 },
      garrison: {
        [TroopCode.SEEKER]: 3,
        [TroopCode.HARVESTER]: 1,
        [TroopCode.RECLAIMER]: 1,
        [TroopCode.HAULER]: 3,
      },
    })
    const mushroom_cell = testKnownCell({
      x: 55,
      y: 50,
      mushroom: 1.8,
      plastic: 0.6,
    })
    const state = testAiState({
      cities: [ city ],
      known_cells: [ mushroom_cell ],
    })
    const expand = goal(state, AiGoalCode.EXPAND_OUTPOSTS)
    const claim = expand.steps.find(step => step.step.kind === 'base')

    assert.ok(claim && claim.step.kind === 'base')
    assert.strictEqual(claim.step.purpose, 'claim')
    assert.deepStrictEqual(claim.step.troops, [
      {
        code: TroopCode.HARVESTER,
        count: 1,
      },
      {
        code: TroopCode.HAULER,
        count: 1,
      },
    ])
    assert.ok(!claim.step.troops.some(troop => troop.code === TroopCode.SEEKER))
  })

  it('recruits a gatherer instead of claiming with scouts when none is home', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 3 },
      garrison: { [TroopCode.SEEKER]: 5 },
    })
    const state = testAiState({
      cities: [ city ],
      known_cells: [
        testKnownCell({
          x: 55,
          y: 50,
          plastic: 1.6,
        }) 
      ],
    })
    const expand = goal(state, AiGoalCode.EXPAND_OUTPOSTS)

    assert.ok(!expand.steps.some(step => step.step.kind === 'base'))
    const recruit = expand.steps.find(step => step.step.kind === 'recruit')
    assert.ok(recruit && recruit.step.kind === 'recruit')
    assert.strictEqual(recruit.step.troop, TroopCode.RECLAIMER)
  })

  it('makes a claimed camp with a gatherer permanent, not a city site camp with a founder', () => {
    const claimed = testAiOutpost({
      type: OutpostType.TEMPORARY,
      troops: { [TroopCode.HARVESTER]: 1 },
    })
    const site = testAiOutpost({
      type: OutpostType.TEMPORARY,
      troops: {
        [TroopCode.ASSEMBLER]: 1,
        [TroopCode.PRIME_UNIT]: 5,
      },
    })
    const state = testAiState({
      outposts: [
        claimed,
        site,
      ] 
    })

    const expand = goal(state, AiGoalCode.EXPAND_OUTPOSTS)
    assert.deepStrictEqual(expand.steps.filter(step => step.step.kind === 'make_permanent').map(step => step.step), [
      {
        kind: 'make_permanent',
        outpost_id: claimed.id,
      },
    ])
    const founding = goal(state, AiGoalCode.FOUND_CITY)
    assert.deepStrictEqual(founding.steps[0]?.step, {
      kind: 'settle',
      outpost_id: site.id,
    })
  })

  it('keeps a camp on land claimed by another player a camp (slice 065)', () => {
    const claimed = testAiOutpost({
      type: OutpostType.TEMPORARY,
      troops: { [TroopCode.HARVESTER]: 1 },
      claimed_by_other: true,
    })
    const expand = goal(testAiState({ outposts: [ claimed ] }), AiGoalCode.EXPAND_OUTPOSTS)
    assert.ok(!expand.steps.some(step => step.step.kind === 'make_permanent'))
  })

  it('drops the reserved city site once another player claims it (slice 065)', () => {
    const reserved = testKnownCell({
      x: 60,
      y: 60,
      steps: 12,
      plastic: 3,
      claimed_by_other: true,
    })
    const other = testKnownCell({
      x: 70,
      y: 60,
      steps: 12,
    })
    const state = testAiState({
      known_cells: [
        reserved,
        other,
      ],
      memory: {
        ...EMPTY_SYSTEM_PLAYER_MEMORY,
        reserved_city_site: {
          x: 60,
          y: 60,
          score: 4,
          reserved_at: 0,
        },
      },
    })
    assert.strictEqual(chooseCitySite(state, NEUTRAL_DEFICITS)?.x, 70)
  })

  it('staffs a permanent outpost with its gatherer and a hauler from the nearest city', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 5 },
      garrison: {
        [TroopCode.RECLAIMER]: 1,
        [TroopCode.HAULER]: 1,
      },
    })
    const outpost = testAiOutpost({
      cell: {
        ...testAiOutpost().cell,
        plastic: 1.5,
        mushroom: 0.5,
      } 
    })
    const state = testAiState({
      cities: [ city ],
      outposts: [ outpost ],
    })
    const staff = goal(state, AiGoalCode.STAFF_OUTPOSTS)

    assert.deepStrictEqual(staff.steps.map(step => step.step.kind === 'base' ? step.step.troops[0].code : null), [
      TroopCode.RECLAIMER,
      TroopCode.HAULER,
    ])
  })

  it('moves outpost scores with the deficit weights: a mushroom shortage prefers the mushroom cell', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 5 },
      stock: {
        plastic: 200_000,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
      production: {
        plastic: 12,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
      garrison: {
        [TroopCode.HARVESTER]: 2,
        [TroopCode.RECLAIMER]: 2,
      },
    })
    const state = testAiState({
      cities: [ city ],
      pacing: {
        ...testAiState().pacing,
        outposts: 1,
      },
      known_cells: [
        testKnownCell({
          x: 56,
          y: 50,
          terrain: Terrain.DESERT,
          plastic: 1.5,
          mushroom: 0.5,
        }),
        testKnownCell({
          x: 44,
          y: 50,
          terrain: Terrain.FOREST,
          plastic: 0.8,
          mushroom: 1.3,
        }),
      ],
    })
    const {
      deficits, plans 
    } = generateGoalPlans(state)
    assert.ok(deficits.weights.mushroom > deficits.weights.plastic)
    const claim = plans.find(plan => plan.code === AiGoalCode.EXPAND_OUTPOSTS)?.steps.find(step => step.step.kind === 'base')
    assert.ok(claim && claim.step.kind === 'base')
    assert.deepStrictEqual(claim.step.destination, {
      x: 44,
      y: 50,
    })
  })

  it('sends the founder with an escort of at least 5 combat units to the reserved site', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 9 },
      garrison: {
        [TroopCode.ASSEMBLER]: 1,
        [TroopCode.PRIME_UNIT]: 10,
      },
    })
    const site = testKnownCell({
      x: 62,
      y: 50,
      steps: 12,
    })
    const state = testAiState({
      cities: [ city ],
      known_cells: [ site ],
    })
    const founding = goal(state, AiGoalCode.FOUND_CITY)
    const move = founding.steps[0]

    assert.ok(move && move.step.kind === 'base')
    assert.strictEqual(move.step.purpose, 'found')
    assert.deepStrictEqual(move.step.destination, {
      x: 62,
      y: 50,
    })
    assert.deepStrictEqual(move.step.troops, [
      {
        code: TroopCode.ASSEMBLER,
        count: 1,
      },
      {
        code: TroopCode.PRIME_UNIT,
        count: 5,
      },
    ])
  })

  it('saves for the founder: its cost becomes a reserve while it lacks resources', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 9 },
      stock: {
        plastic: 5_000,
        mushroom: 5_000,
        plasma: 0,
        water: 0,
      },
    })
    const state = testAiState({
      cities: [ city ],
      known_cells: [
        testKnownCell({
          x: 62,
          y: 50,
          steps: 12,
        }) 
      ],
    })
    const founding = goal(state, AiGoalCode.FOUND_CITY)

    assert.strictEqual(founding.status, 'saving')
    assert.strictEqual(founding.reserve?.city_id, 'city-capital')
    assert.ok((founding.reserve?.resources.mushroom ?? 0) > 5_000)
  })

  it('follows the build order in a new city and sends haulers when its stock blocks it', () => {
    const capital = testAiCity({ garrison: { [TroopCode.HAULER]: 4 } })
    const young = testAiCity({
      id: 'city-young',
      name: 'Core II',
      is_capital: false,
      founded_at: 1_000_000_000 - gameHoursMs(1),
      cell: {
        ...testAiCity().cell,
        id: 'cell-young',
        x: 62,
      },
      levels: {
        [BuildingCode.RECYCLING_PLANT]: 1,
        [BuildingCode.MUSHROOM_FARM]: 1,
        [BuildingCode.SOLAR_PANEL]: 1,
        [BuildingCode.PLASTIC_WAREHOUSE]: 0,
        [BuildingCode.MUSHROOM_WAREHOUSE]: 0,
        [BuildingCode.RESEARCH_LAB]: 0,
        [BuildingCode.CLONING_FACTORY]: 0,
      },
      stock: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      },
    })
    const state = testAiState({
      cities: [
        capital,
        young,
      ] 
    })
    const grow = goal(state, AiGoalCode.GROW_CITY)

    assert.deepStrictEqual(grow.steps[0]?.step, {
      kind: 'upgrade',
      city_id: 'city-young',
      building: BuildingCode.RECYCLING_PLANT,
      level: 2,
    })
    assert.strictEqual(grow.steps[1]?.step.kind, 'transport')
  })

  it('plans the water purifier, then the central inductor, as the pacing grows', () => {
    const state = testAiState({
      technologies: { [TechnologyCode.ARCHITECTURE]: 5 },
      projected_technologies: { [TechnologyCode.ARCHITECTURE]: 5 },
    })
    const plasma = goal(state, AiGoalCode.PLASMA_AND_WATER)

    assert.deepStrictEqual(plasma.steps[0]?.step, {
      kind: 'upgrade',
      city_id: 'city-capital',
      building: BuildingCode.WATER_PURIFIER,
      level: 1,
    })
  })

  it('evacuates a garrison that would lose when the attack is imminent', () => {
    const capital = testAiCity({ garrison: { [TroopCode.PRIME_UNIT]: 2 } })
    const other = testAiCity({
      id: 'city-2',
      name: 'Core II',
      is_capital: false,
      cell: {
        ...testAiCity().cell,
        id: 'cell-2',
        x: 70,
      },
    })
    const state = testAiState({
      cities: [
        capital,
        other,
      ],
      incoming: [
        {
          id: 'attack',
          target_kind: 'city',
          target_id: 'city-capital',
          coordinates: {
            x: 50,
            y: 50,
          },
          arrive_at: 1_000_000_000 + 60_000,
          origin: null,
          attacker_player_id: 'enemy',
          attacker_name: 'Ennemi',
          troops: [
            {
              code: TroopCode.LEGIONNAIRE,
              count: 60,
            },
          ],
          unit_count: null,
          is_horde: false,
        },
      ],
    })
    const defend = goal(state, AiGoalCode.DEFEND)

    assert.strictEqual(defend.status, 'active')
    const evacuation = defend.steps.find(step => step.step.kind === 'base')
    assert.ok(evacuation && evacuation.step.kind === 'base')
    assert.strictEqual(evacuation.step.purpose, 'evacuate')
    assert.deepStrictEqual(evacuation.step.destination, {
      x: 70,
      y: 50,
    })
  })

  it('spies a fair target before raiding it, and skips unfair ones', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 5 },
      garrison: {
        [TroopCode.PRIME_UNIT]: 20,
        [TroopCode.SEEKER]: 2,
      },
    })
    const target = {
      kind: 'outpost' as const,
      id: 'target',
      player_id: 'human',
      player_name: 'Humain',
      faction_code: FactionCode.THE_CONFEDERATION,
      is_human: true,
      coordinates: {
        x: 60,
        y: 50,
      },
      distance: 10,
      owner_score: 80,
      owner_created_at: 0,
      intel: null,
    }
    const state = testAiState({
      cities: [ city ],
      technologies: {
        [TechnologyCode.ARCHITECTURE]: 2,
        [TechnologyCode.ESPIONAGE]: 1,
      },
      settlements: [
        target,
        {
          ...target,
          id: 'weak',
          player_id: 'newbie',
          coordinates: {
            x: 52,
            y: 52,
          },
          owner_score: 10,
        },
      ],
    })
    const raid = goal(state, AiGoalCode.RAID)
    const spy = raid.steps.find(step => step.step.kind === 'spy')

    assert.ok(spy && spy.step.kind === 'spy')
    assert.deepStrictEqual(spy.step.destination, {
      x: 60,
      y: 50,
    })

    const spied = testAiState({
      ...state,
      settlements: [
        {
          ...target,
          intel: {
            recorded_at: state.now,
            troops: [],
            defenses: null,
            resources: {
              plastic: 30_000,
              mushroom: 10_000,
              plasma: 0,
              water: 0,
            },
            shelter_hidden: null,
          },
        },
      ],
      city_limit: 5,
    })
    const attack = goal(spied, AiGoalCode.RAID).steps.find(step => step.step.kind === 'attack')
    assert.ok(attack && attack.step.kind === 'attack')
    assert.deepStrictEqual(attack.step.troops, [
      {
        code: TroopCode.PRIME_UNIT,
        count: 14,
      },
    ])
  })

  it('lets Harrow join a « Nuit des cendres » against human outposts without waiting for a spy', () => {
    const city = testAiCity({
      levels: { [BuildingCode.CLONING_FACTORY]: 5 },
      garrison: { [TroopCode.PENITENT_HORDE]: 20 },
    })
    const state = testAiState({
      player: {
        id: 'harrow',
        name: 'Harrow',
        faction_code: FactionCode.THE_ASH_LITURGY,
        created_at: 0,
      },
      profile: getSystemAiProfile(SystemAiProfileId.ASH_LITURGY_AGGRESSIVE),
      cities: [ city ],
      ash_night_active: true,
      settlements: [
        {
          kind: 'outpost',
          id: 'target',
          player_id: 'human',
          player_name: 'Humain',
          faction_code: FactionCode.THE_CONFEDERATION,
          is_human: true,
          coordinates: {
            x: 60,
            y: 50,
          },
          distance: 10,
          owner_score: 80,
          owner_created_at: 0,
          intel: null,
        },
      ],
    })
    const raid = goal(state, AiGoalCode.RAID)

    assert.ok(raid.steps.some(step => step.step.kind === 'attack'))
    assert.ok(raid.priority > state.profile.priorities[AiGoalCode.RAID])
  })

  it('gives up an outpost left without gatherer for 48 game hours', () => {
    const outpost = testAiOutpost()
    const state = testAiState({
      cities: [ testAiCity({ levels: { [BuildingCode.CLONING_FACTORY]: 3 } }) ],
      outposts: [ outpost ],
      memory: {
        ...testAiState().memory,
        outpost_without_gatherer_since: { [outpost.id]: 1_000_000_000 - gameHoursMs(49) },
      },
    })
    const prune = goal(state, AiGoalCode.PRUNE_OUTPOSTS)

    assert.deepStrictEqual(prune.steps[0]?.step, {
      kind: 'abandon',
      outpost_id: outpost.id,
      reason: 'sans collecteur depuis 48 h',
      at: {
        x: outpost.cell.x,
        y: outpost.cell.y,
      },
    })
  })

  it('raises producers by deficit, and only fixes once the building levels reach the pacing target', () => {
    const below = goal(testAiState(), AiGoalCode.CORE_ECONOMY)
    assert.ok(below.steps.some(step => step.step.kind === 'upgrade'
      && (step.step.building === BuildingCode.RECYCLING_PLANT || step.step.building === BuildingCode.MUSHROOM_FARM)))

    const ahead = goal(testAiState({
      pacing: {
        ...testAiState().pacing,
        building_levels: 10,
      } 
    }), AiGoalCode.CORE_ECONOMY)
    assert.strictEqual(ahead.status, 'done')
    assert.strictEqual(ahead.reason, 'objectif de rythme atteint')
  })

  it('counts a claim in flight toward the outpost target', () => {
    const state = testAiState({
      pacing: {
        ...testAiState().pacing,
        outposts: 1,
      },
      movements: [
        {
          id: 'claim',
          action: MovementAction.BASE,
          origin: {
            x: 50,
            y: 50,
          },
          destination: {
            x: 58,
            y: 50,
          },
          troops: { [TroopCode.HARVESTER]: 1 },
          resources: {
            plastic: 0,
            mushroom: 0,
            plasma: 0,
            water: 0,
          },
          is_return: false,
        },
      ],
    })
    const expand = goal(state, AiGoalCode.EXPAND_OUTPOSTS)

    assert.strictEqual(expand.status, 'done')
    assert.strictEqual(expand.reason, '1/1 avant-postes')
  })
})

describe('Agrandissement (slice 074)', () => {
  /** A full city (no room left) with warehouses that hold the 5,000,000 of level 1. */
  const fullCity = (levels: Partial<Record<BuildingCode, number>> = {}, projected: Partial<Record<BuildingCode, number>> = {}) => {
    const all = {
      [BuildingCode.RECYCLING_PLANT]: 10,
      [BuildingCode.MUSHROOM_FARM]: 10,
      [BuildingCode.SOLAR_PANEL]: 12,
      [BuildingCode.PLASTIC_WAREHOUSE]: 14,
      [BuildingCode.MUSHROOM_WAREHOUSE]: 14,
      [BuildingCode.RESEARCH_LAB]: 5,
      [BuildingCode.CLONING_FACTORY]: 2,
      [BuildingCode.CITY_EXTENSION]: 0,
      ...levels,
    }
    return testAiCity({
      levels: all,
      projected: {
        ...all,
        ...projected,
      },
      room: 0,
      building_slots: 0,
      building_queue_slots: 3,
      building_levels_used: 150,
      maximum_building_levels: 150,
    })
  }
  const architecture = (level: number) => ({
    technologies: { [TechnologyCode.ARCHITECTURE]: level },
    projected_technologies: { [TechnologyCode.ARCHITECTURE]: level },
  })
  const extensionSteps = (state: AiState) => goal(state, AiGoalCode.CORE_ECONOMY).steps
    .filter(step => step.step.kind === 'upgrade' && step.step.building === BuildingCode.CITY_EXTENSION)

  it('queues the next level in a full city whose pacing asks for more levels', () => {
    const steps = extensionSteps(testAiState({
      cities: [ fullCity() ],
      ...architecture(8),
    }))
    assert.strictEqual(steps.length, 1)
    assert.deepStrictEqual(steps[0].step, {
      kind: 'upgrade',
      city_id: 'city-capital',
      building: BuildingCode.CITY_EXTENSION,
      level: 1,
    })
    assert.match(steps[0].label, /agrandissement/)
  })

  it('waits for Architecture 8', () => {
    assert.strictEqual(extensionSteps(testAiState({
      cities: [ fullCity() ],
      ...architecture(7),
    })).length, 0)
  })

  it('does nothing while the city has room, the pacing is met, one is already queued or level 6 is reached', () => {
    const room = fullCity()
    room.room = 5
    assert.strictEqual(extensionSteps(testAiState({
      cities: [ room ],
      ...architecture(8),
    })).length, 0)
    assert.strictEqual(extensionSteps(testAiState({
      cities: [ fullCity() ],
      ...architecture(8),
      pacing: {
        ...testAiState().pacing,
        building_levels: 10,
      },
    })).length, 0)
    assert.strictEqual(extensionSteps(testAiState({
      cities: [ fullCity({}, { [BuildingCode.CITY_EXTENSION]: 1 }) ],
      ...architecture(8),
    })).length, 0)
    assert.strictEqual(extensionSteps(testAiState({
      cities: [ fullCity({ [BuildingCode.CITY_EXTENSION]: 6 }) ],
      ...architecture(8),
    })).length, 0)
  })

  it('leaves the Agrandissement out of the levels the pacing compares', () => {
    // 67 building levels: the pacing target of 68 is not met, though 67 + 1 Agrandissement level would be.
    const steps = extensionSteps(testAiState({
      cities: [ fullCity({ [BuildingCode.CITY_EXTENSION]: 1 }) ],
      ...architecture(8),
      pacing: {
        ...testAiState().pacing,
        building_levels: 68,
      },
    }))
    assert.strictEqual(steps.length, 1)
    assert.strictEqual(steps[0].step.kind === 'upgrade' && steps[0].step.level, 2)
    assert.strictEqual(pacingBuildingLevels([
      {
        code: BuildingCode.RECYCLING_PLANT,
        level: 10,
      },
      {
        code: BuildingCode.CITY_EXTENSION,
        level: 3,
      },
      {
        code: BuildingCode.CITY_WALL,
        level: 2,
      },
    ]), 12)
  })

  it('takes no room for pending Enceinte and Agrandissement levels', () => {
    const capacity = (running_code: BuildingCode | null, queued_codes: BuildingCode[]) => cityBuildingCapacity({
      maximum_building_levels: 150,
      building_levels_used: 148,
      running_code,
      queued_codes,
      queue_limit: 5,
      queued_ahead: 2,
    })
    assert.deepStrictEqual(capacity(BuildingCode.CITY_EXTENSION, [ BuildingCode.CITY_WALL ]), {
      room: 2,
      building_slots: 2,
      building_queue_slots: 2,
    })
    assert.deepStrictEqual(capacity(BuildingCode.RECYCLING_PLANT, [ BuildingCode.MUSHROOM_FARM ]), {
      room: 0,
      building_slots: 0,
      building_queue_slots: 2,
    })
    assert.deepStrictEqual(capacity(null, []), {
      room: 2,
      building_slots: 2,
      building_queue_slots: 3,
    })
  })
})
