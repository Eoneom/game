import assert from 'node:assert/strict'
import { collectTributes } from '#app/command/occupation/tribute'
import { OccupationWorld } from '#app/test-support/occupation-world'
import { AppEvent } from '#core/events'
import { TRIBUTE_CAP_HOURS } from '#core/occupation/constant'

const T0 = 10_000_000
const CITY = {
  kind: 'city' as const,
  id: 'city-owner',
}
const PLACE = {
  x: 10,
  y: 10,
}
const PRODUCED = {
  plastic: 100,
  mushroom: 40,
  plasma: 0,
  water: 20,
}
/** One plastic and one mushroom a second: the « Normale » cap is 0.25 × 86 400 of each. */
const RATES = {
  plastic: 1,
  mushroom: 1,
  plasma: 0,
  water: 0,
}
const CAP = 0.25 * TRIBUTE_CAP_HOURS * 3_600

describe('tribute at a gathering pulse (slice 070 §4.1, slice 072)', () => {
  let world: OccupationWorld

  beforeEach(() => {
    world = new OccupationWorld()
    world.addPlayer('owner')
    world.addPlayer('occupier')
    world.addCity(CITY.id, 'owner', PLACE)
    world.addCity('city-2', 'owner', {
      x: 10,
      y: 20,
    })
    world.install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('takes the policy share of what each place produced, writes every changed tribute once, and returns what each stock gives up', async () => {
    const normal = world.occupy({
      id: 'occ-normal',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
    })
    const heavy = world.occupy({
      id: 'occ-heavy',
      place: {
        kind: 'city',
        id: 'city-2',
      },
      occupier_player_id: 'occupier',
      at: T0,
      policy: 'heavy',
    })

    const taken = await collectTributes({
      entries: [
        {
          occupation: normal,
          produced: PRODUCED,
          earnings_per_second: RATES,
        },
        {
          occupation: heavy,
          produced: PRODUCED,
          earnings_per_second: {
            ...RATES,
            water: 1,
          },
        },
      ],
      at: T0,
    })

    // Water has no production rate under « Normale » here: no cap, nothing taken.
    assert.deepEqual(taken.get('occ-normal'), {
      plastic: 25,
      mushroom: 10,
      plasma: 0,
      water: 0,
    })
    assert.deepEqual(taken.get('occ-heavy'), {
      plastic: 40,
      mushroom: 16,
      plasma: 0,
      water: 8,
    })
    assert.deepEqual(world.occupations.get('occ-heavy')?.tribute, taken.get('occ-heavy'))
    assert.equal(vi.mocked(world.repository.occupation.saveTributes).mock.calls.length, 1)
  })

  it('stops at 24 hours of tribute, leaves places that give nothing out, and tells the occupier once when it is full', async () => {
    const almost = world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      tribute: {
        plastic: CAP - 5,
        mushroom: CAP - 100,
        plasma: 0,
        water: 0,
      },
    })

    const first = await collectTributes({
      entries: [ {
        occupation: almost,
        produced: PRODUCED,
        earnings_per_second: RATES,
      } ],
      at: T0,
    })
    assert.deepEqual(first.get('occ-1'), {
      plastic: 5,
      mushroom: 10,
      plasma: 0,
      water: 0,
    })
    assert.equal(world.eventsNamed(AppEvent.OccupationUpdated).length, 0)

    const second = await collectTributes({
      entries: [ {
        occupation: world.occupations.get('occ-1')!,
        produced: {
          ...PRODUCED,
          mushroom: 400,
        },
        earnings_per_second: RATES,
      } ],
      at: T0,
    })
    assert.deepEqual(second.get('occ-1'), {
      plastic: 0,
      mushroom: 90,
      plasma: 0,
      water: 0,
    })
    const alerts = world.eventsNamed(AppEvent.OccupationUpdated) as { player_id: string, alert: string }[]
    assert.deepEqual(alerts.map(event => [
      event.player_id,
      event.alert,
    ]), [ [
      'occupier',
      'tribute_full',
    ] ])

    const third = await collectTributes({
      entries: [ {
        occupation: world.occupations.get('occ-1')!,
        produced: PRODUCED,
        earnings_per_second: RATES,
      } ],
      at: T0,
    })
    assert.equal(third.size, 0)
    assert.equal(world.eventsNamed(AppEvent.OccupationUpdated).length, 1)
    assert.equal(vi.mocked(world.repository.occupation.saveTributes).mock.calls.length, 2)
  })
})
