import { Factory } from '#adapter/factory'
import type { Repository } from '#app/port/repository/generic'
import { EngineOccupationPort } from '#app/service/occupation/engine'
import { OCCUPIED_RECRUIT_COST_MULTIPLIER } from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import { TroopCode } from '#core/troop/constant/code'

const occupation = (overrides: Partial<Occupation>): Occupation => ({
  id: 'o1',
  location_kind: 'city',
  location_id: 'c1',
  occupier_player_id: 'occupier',
  owner_player_id: 'owner',
  ...overrides,
}) as Occupation

const bindOccupations = (methods: Record<string, unknown>) => {
  vi.spyOn(Factory, 'getRepository').mockReturnValue({ occupation: methods } as unknown as Repository)
}

/** Slice 070: the reads of the occupation engine behind the port (moved to app/ by slice 073). */
describe('EngineOccupationPort', () => {
  const port = new EngineOccupationPort()
  const place = {
    kind: 'city' as const,
    id: 'c1'
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads the open occupation of a place, a cell or occupiers', async () => {
    const open = occupation({})
    const listOpenByOccupiers = vi.fn(async () => [ open ])
    const listOpenAt = vi.fn(async () => [ open ])
    bindOccupations({
      findOpenAt: async () => open,
      findOpenOnCell: async () => null,
      listOpenByOccupiers,
      listOpenAt,
    })

    expect(await port.openAt(place)).toBe(open)
    expect(await port.openOnCell('cell-1')).toBeNull()
    expect(await port.openByOccupiers([ 'occupier' ])).toEqual([ open ])
    expect(await port.openByOccupiers([])).toEqual([])
    expect(listOpenByOccupiers).toHaveBeenCalledTimes(1)
    expect(await port.openAtPlaces([ place ])).toEqual([ open ])
    expect(await port.openAtPlaces([])).toEqual([])
    expect(listOpenAt).toHaveBeenCalledTimes(1)
  })

  it('lists the occupied cities of an owner, outposts left out', async () => {
    const listOpenByOwners = vi.fn(async () => [
      occupation({ location_id: 'c1' }),
      occupation({
        location_kind: 'outpost',
        location_id: 'op1'
      }),
      occupation({
        location_id: 'c2',
        owner_player_id: 'other'
      }),
    ])
    bindOccupations({
      listOpenByOwner: async () => [
        occupation({ location_id: 'c1' }),
        occupation({
          location_kind: 'outpost',
          location_id: 'op1'
        }),
      ],
      listOpenByOwners,
    })

    expect(await port.occupiedCityIds('owner')).toEqual([ 'c1' ])
    expect(await port.occupiedCityIdsOf([ 'owner', 'other' ])).toEqual(new Set([ 'c1', 'c2' ]))
    expect(await port.occupiedCityIdsOf([])).toEqual(new Set())
    expect(listOpenByOwners).toHaveBeenCalledTimes(1)
  })

  it('is immune while the répit runs', async () => {
    let immune_until: number | null = null
    bindOccupations({ getSettlementState: async () => ({ immune_until }) })

    expect(await port.isImmune(place, 1_000)).toBe(false)
    immune_until = 1_001
    expect(await port.isImmune(place, 1_000)).toBe(true)
    immune_until = 1_000
    expect(await port.isImmune(place, 1_000)).toBe(false)
  })

  it('names the role of a player leaving an occupied cell', async () => {
    let open: Occupation | null = null
    bindOccupations({ findOpenOnCell: async () => open })

    expect(await port.departureRole({
      player_id: 'occupier',
      cell_id: 'cell-1'
    })).toBeNull()
    open = occupation({})
    expect(await port.departureRole({
      player_id: 'occupier',
      cell_id: 'cell-1'
    })).toBe('occupier')
    expect(await port.departureRole({
      player_id: 'owner',
      cell_id: 'cell-1'
    })).toBe('owner')
    expect(await port.departureRole({
      player_id: 'ally',
      cell_id: 'cell-1'
    })).toBe('garrison_ally')
  })

  it('doubles the cost of combat troops recruited in an occupied city only', async () => {
    let open: Occupation | null = occupation({})
    const findOpenAt = vi.fn(async () => open)
    bindOccupations({ findOpenAt })

    expect(await port.recruitCostMultiplier({
      city_id: 'c1',
      troop_code: TroopCode.SETTLER
    })).toBe(1)
    expect(findOpenAt).not.toHaveBeenCalled()
    expect(await port.recruitCostMultiplier({
      city_id: 'c1',
      troop_code: TroopCode.BUILDERS_ENGINEER
    })).toBe(1)
    expect(await port.recruitCostMultiplier({
      city_id: 'c1',
      troop_code: TroopCode.LEGIONNAIRE
    })).toBe(OCCUPIED_RECRUIT_COST_MULTIPLIER)
    open = null
    expect(await port.recruitCostMultiplier({
      city_id: 'c1',
      troop_code: TroopCode.LEGIONNAIRE
    })).toBe(1)
  })

  it('reads the map marks of the places asked, none for no place', async () => {
    const marks = [ { cell_id: 'cell-1' } ]
    const listMapMarks = vi.fn(async () => marks)
    bindOccupations({ listMapMarks })

    expect(await port.mapMarks({
      places: [ place ],
      at: 1_000
    })).toBe(marks)
    expect(await port.mapMarks({
      places: [],
      at: 1_000
    })).toEqual([])
    expect(listMapMarks).toHaveBeenCalledTimes(1)
  })
})
