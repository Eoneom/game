import assert from 'assert'
import {
  testAiOutpost,
  testKnownCell,
} from '#app/test-support/ai-state'
import { NEUTRAL_DEFICITS } from '#core/player/system/goal/deficit'
import {
  bestGatherResource,
  outpostPathFactor,
  pickOutpostToAbandon,
  rankOutpostCandidates,
  spreadCandidates,
} from '#core/player/system/goal/outpost'
import { gameHoursMs } from '#core/player/system/goal/roster'
import { Terrain } from '#core/world/value/terrain'

const deficits = (plastic: number, mushroom: number) => ({
  ...NEUTRAL_DEFICITS,
  weights: {
    ...NEUTRAL_DEFICITS.weights,
    plastic,
    mushroom,
  },
})

const rank = (cells: ReturnType<typeof testKnownCell>[], weights = deficits(1, 1)) => rankOutpostCandidates({
  cells,
  deficits: weights,
  blocked: [],
  reserved_site: null,
  targeted: new Set(),
})

describe('outpost placement (slice 058 §2)', () => {
  it('keeps the path factor at 1 up to 6 steps, falling to 0.3 at 25 steps', () => {
    assert.strictEqual(outpostPathFactor(6), 1)
    assert.ok(Math.abs(outpostPathFactor(25) - 0.3) < 1e-9)
    assert.ok(outpostPathFactor(15) < 1 && outpostPathFactor(15) > 0.3)
    assert.strictEqual(outpostPathFactor(26), 0)
  })

  it('follows the deficit weights: desert loses when mushroom is short', () => {
    const desert = testKnownCell({
      x: 1,
      terrain: Terrain.DESERT,
      plastic: 0.8,
      mushroom: 0.5,
    })
    const forest = testKnownCell({
      x: 10,
      terrain: Terrain.FOREST,
      plastic: 0.8,
      mushroom: 2,
    })

    assert.strictEqual(rank([
      desert,
      forest,
    ], deficits(0.2, 3))[0].cell.terrain, Terrain.FOREST)
    assert.strictEqual(bestGatherResource(forest, deficits(0.2, 3)), 'mushroom')
    assert.strictEqual(bestGatherResource(desert, deficits(3, 0.2)), 'plastic')
  })

  it('applies the road (× 1.2), defensive terrain (× 1.1), threat (× 0.4) and distance factors', () => {
    const plain = testKnownCell({ x: 1 })
    const road = testKnownCell({
      x: 10,
      road_near: true,
    })
    const hills = testKnownCell({
      x: 20,
      terrain: Terrain.HILLS,
    })
    const threatened = testKnownCell({
      x: 30,
      enemy_steps: 4,
    })
    const far = testKnownCell({
      x: 40,
      steps: 20,
    })
    const scores = new Map(rank([
      plain,
      road,
      hills,
      threatened,
      far,
    ]).map(candidate => [
      candidate.cell.x,
      candidate.score,
    ]))

    const base = scores.get(1) ?? 0
    assert.ok(Math.abs((scores.get(10) ?? 0) - base * 1.2) < 1e-9)
    assert.ok(Math.abs((scores.get(20) ?? 0) - base * 1.1) < 1e-9)
    assert.ok(Math.abs((scores.get(30) ?? 0) - base * 0.4) < 1e-9)
    assert.ok((scores.get(40) ?? 0) < base * 0.6)
  })

  it('leaves out unexplored, occupied, adjacent, public site, lake, reserved site and claimed cells', () => {
    const candidates = rankOutpostCandidates({
      cells: [
        testKnownCell({
          x: 1,
          explored: false,
        }),
        testKnownCell({
          x: 3,
          occupied: true,
        }),
        testKnownCell({
          x: 5,
          adjacent_to_settlement: true,
        }),
        testKnownCell({
          x: 7,
          public_site: true,
        }),
        testKnownCell({
          x: 9,
          terrain: Terrain.LAKE,
        }),
        testKnownCell({
          x: 30,
          y: 30,
        }),
        // Slice 065: another player's territory.
        testKnownCell({
          x: 13,
          claimed_by_other: true,
        }),
        testKnownCell({ x: 11 }),
      ],
      deficits: NEUTRAL_DEFICITS,
      blocked: [],
      reserved_site: {
        x: 31,
        y: 30,
      },
      targeted: new Set(),
    })

    assert.deepStrictEqual(candidates.map(candidate => candidate.cell.x), [ 11 ])
  })

  it('spreads the claims so no two chosen cells touch', () => {
    const chosen = spreadCandidates(rank([
      testKnownCell({
        x: 10,
        plastic: 2,
      }),
      testKnownCell({
        x: 11,
        plastic: 1.9,
      }),
      testKnownCell({
        x: 13,
        plastic: 1.5,
      }),
    ]), 3)

    assert.deepStrictEqual(chosen.map(candidate => candidate.cell.x), [
      10,
      13,
    ])
  })
})

describe('outpost abandon decisions (slice 058 §2)', () => {
  const now = 10 * gameHoursMs(24)

  it('gives up an outpost without gatherer for 48 game hours', () => {
    const outpost = testAiOutpost()
    const decision = pickOutpostToAbandon({
      outposts: [ outpost ],
      deficits: NEUTRAL_DEFICITS,
      best_candidate_score: null,
      at_outpost_target: false,
      without_gatherer_since: { [outpost.id]: now - gameHoursMs(48) },
      gatherer_count: () => 0,
      now,
    })

    assert.strictEqual(decision?.outpost_id, outpost.id)
  })

  it('gives up a poor outpost below 40 % of the best candidate when at the target and not the only source', () => {
    const poor = testAiOutpost({
      cell: {
        ...testAiOutpost().cell,
        plastic: 0.5,
        mushroom: 0.4,
        water: 0,
        solar: 0,
      } 
    })
    const other = testAiOutpost({
      cell: {
        ...testAiOutpost().cell,
        plastic: 1.8,
        mushroom: 0.5,
      } 
    })
    const decide = (at_outpost_target: boolean, outposts = [
      poor,
      other,
    ]) => pickOutpostToAbandon({
      outposts,
      deficits: NEUTRAL_DEFICITS,
      best_candidate_score: 5,
      at_outpost_target,
      without_gatherer_since: {},
      gatherer_count: () => 1,
      now,
    })

    assert.strictEqual(decide(true)?.outpost_id, poor.id)
    assert.strictEqual(decide(false), null)
    // The only plastic source stays.
    assert.strictEqual(decide(true, [ poor ]), null)
  })
})
