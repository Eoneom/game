import assert from 'node:assert/strict'
import {
  cityFullMilitia,
  currentMilitia,
  fullMilitia,
  militiaView,
} from '#core/city/militia'
import {
  MILITIA_MIN,
  MILITIA_OUTPOST,
  MILITIA_RECOVERY_MS,
} from '#core/occupation/constant'

describe('militia (slice 070 §1)', () => {
  it('is max(10, floor(points / 50)) for a city', () => {
    assert.equal(cityFullMilitia(0), MILITIA_MIN)
    assert.equal(cityFullMilitia(499), MILITIA_MIN)
    assert.equal(cityFullMilitia(550), 11)
    // The 2026-12-03 case: a 2 538-point city.
    assert.equal(cityFullMilitia(2538), 50)
  })

  it('grows with the development of the city', () => {
    assert.ok(cityFullMilitia(5000) > cityFullMilitia(2538))
  })

  it('is flat for a permanent outpost and none for a camp', () => {
    assert.equal(fullMilitia({
      kind: 'outpost',
      permanent: true,
    }), MILITIA_OUTPOST)
    assert.equal(fullMilitia({
      kind: 'outpost',
      permanent: false,
    }), 0)
    assert.equal(fullMilitia({
      kind: 'city',
      building_points: 1000,
    }), 20)
  })

  it('starts full when never hit', () => {
    assert.equal(currentMilitia({
      state: {
        count: 0,
        updated_at: null,
      },
      full: 50,
      at: 0,
    }), 50)
  })

  it('regrows linearly to full in 6 h after losses, capped at the full value', () => {
    const state = {
      count: 0,
      updated_at: 1_000,
    }
    assert.equal(currentMilitia({
      state,
      full: 50,
      at: 1_000,
    }), 0)
    assert.equal(currentMilitia({
      state,
      full: 50,
      at: 1_000 + MILITIA_RECOVERY_MS / 2,
    }), 25)
    assert.equal(currentMilitia({
      state,
      full: 50,
      at: 1_000 + MILITIA_RECOVERY_MS * 3,
    }), 50)
  })

  it('reads with the time it is full again', () => {
    const view = militiaView({
      state: {
        count: 25,
        updated_at: 0,
      },
      full: 50,
      at: 0,
    })
    assert.equal(view.current, 25)
    assert.equal(view.full, 50)
    assert.equal(view.full_at, MILITIA_RECOVERY_MS / 2)
    assert.equal(militiaView({
      state: {
        count: 50,
        updated_at: null,
      },
      full: 50,
      at: 0,
    }).full_at, null)
  })
})
