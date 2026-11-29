import assert from 'assert'
import {
  appendDecisions,
  appendFailedAttackTarget,
  appendFailedBaseCell,
  EMPTY_SYSTEM_PLAYER_MEMORY,
  isCoordinatesBlocked,
  parseSystemPlayerMemory,
} from './memory'

describe('system player memory', () => {
  it('blocks coordinates present in memory', () => {
    assert.strictEqual(isCoordinatesBlocked({
      x: 2,
      y: 3,
    }, [
      {
        x: 2,
        y: 3,
      },
    ]), true)
    assert.strictEqual(isCoordinatesBlocked({
      x: 1,
      y: 1,
    }, []), false)
  })

  it('appends failed base and attack targets with dedupe', () => {
    const with_base = appendFailedBaseCell(EMPTY_SYSTEM_PLAYER_MEMORY, {
      x: 4,
      y: 4,
    })
    assert.strictEqual(appendFailedBaseCell(with_base, {
      x: 4,
      y: 4,
    }).failed_base_cells.length, 1)
    const with_attack = appendFailedAttackTarget(with_base, {
      x: 9,
      y: 9,
    })
    assert.strictEqual(with_attack.failed_attack_targets[0].x, 9)
  })

  it('keeps the last 50 decisions, newest first (slice 058 §9)', () => {
    const decisions = Array.from({ length: 60 }, (_, index) => ({
      at: index,
      goal: 'army',
      label: `step ${index}`,
      result: 'success' as const,
    }))
    const memory = appendDecisions(EMPTY_SYSTEM_PLAYER_MEMORY, decisions)

    assert.strictEqual(memory.decisions.length, 50)
    assert.strictEqual(memory.decisions[0].label, 'step 59')
  })

  it('reads a stored row, unknown fields falling back to the empty memory', () => {
    const memory = parseSystemPlayerMemory({
      failed_base_cells: [
        {
          x: 1,
          y: 2,
        },
        'junk',
      ],
      reserved_city_site: {
        x: 5,
        y: 6,
        score: 4,
        reserved_at: 10,
      },
      outpost_seen_at: {
        a: 3,
        b: 'x',
      },
    })

    assert.deepStrictEqual(memory.failed_base_cells, [
      {
        x: 1,
        y: 2,
      },
    ])
    assert.deepStrictEqual(memory.reserved_city_site, {
      x: 5,
      y: 6,
      score: 4,
      reserved_at: 10,
    })
    assert.deepStrictEqual(memory.outpost_seen_at, { a: 3 })
    assert.deepStrictEqual(memory.goals, [])
    assert.deepStrictEqual(parseSystemPlayerMemory(null), EMPTY_SYSTEM_PLAYER_MEMORY)
  })
})
