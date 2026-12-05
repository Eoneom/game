import assert from 'node:assert/strict'
import {
  getOccupationView,
  listMyOccupations,
  placeOccupationView,
} from '#app/query/occupation/view'
import { ProductionService } from '#app/service/production'
import { OccupationWorld } from '#app/test-support/occupation-world'
import { OCCUPATION_IMMUNITY_MS } from '#core/occupation/constant'
import { OccupationError } from '#core/occupation/error'
import { OutpostType } from '#core/outpost/constant/type'
import { TroopCode } from '#core/troop/constant/code'

const T0 = 10_000_000
const CITY = {
  kind: 'city' as const,
  id: 'city-owner',
}
const OUTPOST = {
  kind: 'outpost' as const,
  id: 'outpost-owner',
}
const PLACE = {
  x: 10,
  y: 10,
}

describe('occupation views (slice 070 §3.4, §10)', () => {
  let world: OccupationWorld

  beforeEach(() => {
    world = new OccupationWorld()
    world.addPlayer('owner')
    world.addPlayer('occupier')
    world.addPlayer('occupier-ally')
    world.addPlayer('stranger')
    world.addCity(CITY.id, 'owner', PLACE)
    world.addOutpost(OUTPOST.id, 'owner', {
      x: 10,
      y: 20,
    }, OutpostType.PERMANENT)
    world.addCity('city-occupier', 'occupier', {
      x: 20,
      y: 10,
    })
    world.ally('alliance-occupier', [
      'occupier',
      'occupier-ally',
    ])
    world.install()
    vi.spyOn(ProductionService, 'getCityEarningsBySecond').mockResolvedValue({
      plastic: 1,
      mushroom: 2,
      plasma: 0,
      water: 0,
      energy: 0,
    } as never)
    vi.spyOn(ProductionService, 'getOutpostEarningsBySecond').mockResolvedValue({
      plastic: 1,
      mushroom: 0,
      plasma: 0,
      water: 0,
    } as never)
    world.addTroops('occupier', PLACE, TroopCode.SHOCK_TROOPER, 12)
    world.addTroops('owner', PLACE, TroopCode.LEGIONNAIRE, 4)
    world.addTroops('owner', PLACE, TroopCode.LIGHT_TRANSPORTER, 9)
    world.occupy({
      id: 'occ-1',
      place: CITY,
      occupier_player_id: 'occupier',
      at: T0,
      resistance: 50,
      revolt_cooldown_until: T0 + 10,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the owner the hidden units and the insurgent power, never the occupier', async () => {
    const owner_view = await getOccupationView({
      player_id: 'owner',
      occupation_id: 'occ-1',
      at: T0,
    })
    const occupier_view = await getOccupationView({
      player_id: 'occupier',
      occupation_id: 'occ-1',
      at: T0,
    })

    assert.equal(owner_view.role, 'owner')
    assert.deepEqual(owner_view.hidden, [ {
      code: TroopCode.LEGIONNAIRE,
      count: 4,
    } ])
    // 10 militia × 1.5 at resistance 50.
    assert.equal(owner_view.insurgent_militia, 15)
    assert.equal(owner_view.insurgent_power, 15 * 24 + 4 * 26)
    assert.equal(occupier_view.role, 'occupier')
    assert.equal(occupier_view.hidden, null)
    assert.equal(occupier_view.insurgent_power, null)
    assert.equal(occupier_view.insurgent_militia, null)

    assert.equal(owner_view.garrison_power, 240)
    assert.equal(owner_view.required_power, 240)
    assert.equal(owner_view.coverage, 1)
    // 2 % an hour of 12 combat units.
    assert.ok(Math.abs(owner_view.sabotage_per_hour - 0.24) < 1e-9)
    assert.equal(owner_view.revolt_cooldown_until, T0 + 10)
    assert.equal(owner_view.tribute_cap.mushroom, 2 * 0.25 * 24 * 3_600)
    assert.equal(owner_view.militia.current, 10)
    assert.equal(owner_view.location.name, `Ville ${CITY.id}`)
  })

  it('lets allies of either side see it, and hides it from anyone else and once ended', async () => {
    const ally_view = await getOccupationView({
      player_id: 'occupier-ally',
      occupation_id: 'occ-1',
      at: T0 + 20,
    })
    assert.equal(ally_view.role, 'ally')
    assert.equal(ally_view.revolt_cooldown_until, null)

    await assert.rejects(getOccupationView({
      player_id: 'stranger',
      occupation_id: 'occ-1',
      at: T0,
    }), (err: Error) => err.message === OccupationError.NOT_FOUND)
    world.occupations.get('occ-1')!.ended_at = T0
    await assert.rejects(getOccupationView({
      player_id: 'owner',
      occupation_id: 'occ-1',
      at: T0,
    }), (err: Error) => err.message === OccupationError.NOT_FOUND)
    await assert.rejects(getOccupationView({
      player_id: 'owner',
      occupation_id: 'missing',
      at: T0,
    }), (err: Error) => err.message === OccupationError.NOT_FOUND)
  })

  it('lists the occupations a player holds and suffers', async () => {
    world.addCity('city-occupier-2', 'occupier', {
      x: 30,
      y: 10,
    })
    world.addTroops('owner', {
      x: 30,
      y: 10,
    }, TroopCode.LEGIONNAIRE, 12)
    world.occupy({
      id: 'occ-2',
      place: {
        kind: 'city',
        id: 'city-occupier-2',
      },
      occupier_player_id: 'owner',
      at: T0,
    })

    const views = await listMyOccupations({
      player_id: 'owner',
      at: T0,
    })

    assert.deepEqual(views.map(view => [
      view.id,
      view.role,
    ]), [
      [
        'occ-2',
        'occupier',
      ],
      [
        'occ-1',
        'owner',
      ],
    ])
    assert.deepEqual(await listMyOccupations({
      player_id: 'stranger',
      at: T0,
    }), [])
  })

  it('gives a place its militia, its occupation and its répit', async () => {
    const city_view = await placeOccupationView({
      place: CITY,
      viewer_id: 'owner',
      at: T0,
    })
    assert.equal(city_view.occupation?.id, 'occ-1')
    assert.equal(city_view.occupation_immune_until, null)

    world.setMilitia(OUTPOST, {
      count: 4,
      updated_at: T0,
    })
    world.settlement_states.set(`outpost:${OUTPOST.id}`, {
      ...world.stateOf(OUTPOST),
      immune_until: T0 + OCCUPATION_IMMUNITY_MS,
    })
    const outpost_view = await placeOccupationView({
      place: OUTPOST,
      viewer_id: 'stranger',
      at: T0,
    })
    assert.equal(outpost_view.occupation, null)
    assert.equal(outpost_view.militia.current, 4)
    assert.equal(outpost_view.militia.full, 10)
    assert.ok((outpost_view.militia.full_at ?? 0) > T0)
    assert.equal(outpost_view.occupation_immune_until, T0 + OCCUPATION_IMMUNITY_MS)

    const later = await placeOccupationView({
      place: OUTPOST,
      viewer_id: 'stranger',
      at: T0 + OCCUPATION_IMMUNITY_MS,
    })
    assert.equal(later.occupation_immune_until, null)
  })
})
