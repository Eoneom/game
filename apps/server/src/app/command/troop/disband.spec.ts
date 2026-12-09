import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import type { ResourceRoutePort } from '#app/port/resource-route'
import { disbandTroops } from '#app/command/troop/disband'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'

/** Slice 077 §3.4: « Démobiliser ». */
describe('disbandTroops', () => {
  const place = (player_id = 'p1') => ({
    id: 'c1',
    cell_id: 'cell-1',
    isOwnedBy: (id: string) => id === player_id,
  })
  let troops: TroopEntity[]
  let updated: TroopEntity[]
  let battle_cells: string[]
  let occupation: unknown
  let exchange: { troop_code: TroopCode, count: number }[]

  beforeEach(() => {
    troops = [
      TroopEntity.create({
        id: 't-legion',
        player_id: 'p1',
        cell_id: 'cell-1',
        code: TroopCode.LEGIONNAIRE,
        count: 10,
        movement_id: null,
      }),
      TroopEntity.create({
        id: 't-carrier',
        player_id: 'p1',
        cell_id: 'cell-1',
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 6,
        movement_id: null,
      }),
    ]
    updated = []
    battle_cells = []
    occupation = null
    exchange = []
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      city: { get: vi.fn(async () => place()) },
      outpost: { getById: vi.fn(async () => place()) },
      occupation: { findOpenOnCell: vi.fn(async () => occupation) },
      player_upkeep: { listBattleCellIds: vi.fn(async () => battle_cells) },
      troop: {
        listInCell: vi.fn(async () => troops),
        updateOne: vi.fn(async (troop: TroopEntity) => {
          updated.push(troop)
        }),
      },
      exchange: { listReservedInCell: vi.fn(async () => exchange) },
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('removes free units with no refund and keeps the row', async () => {
    const result = await disbandTroops({
      player_id: 'p1',
      location: {
        kind: 'city',
        id: 'c1',
      },
      code: TroopCode.LEGIONNAIRE,
      count: 4,
    })

    assert.deepEqual(result, { disbanded: 4 })
    assert.equal(updated[0].id, 't-legion')
    assert.equal(updated[0].count, 6)
  })

  it('disbands an outpost garrison too', async () => {
    await disbandTroops({
      player_id: 'p1',
      location: {
        kind: 'outpost',
        id: 'o1',
      },
      code: TroopCode.LEGIONNAIRE,
      count: 10,
    })
    assert.equal(updated[0].count, 0)
  })

  it('keeps carriers reserved by an Order or assigned to a route', async () => {
    exchange = [ {
      troop_code: TroopCode.LIGHT_TRANSPORTER,
      count: 3,
    } ]
    vi.spyOn(Factory, 'getResourceRoutePort').mockReturnValue({
      reservedCarriers: vi.fn(async () => [ {
        troop_code: TroopCode.LIGHT_TRANSPORTER,
        count: 2,
      } ]),
    } as unknown as ResourceRoutePort)

    await assert.rejects(disbandTroops({
      player_id: 'p1',
      location: {
        kind: 'city',
        id: 'c1',
      },
      code: TroopCode.LIGHT_TRANSPORTER,
      count: 2,
    }), { message: TroopError.NOT_ENOUGH_TROOPS })
    await disbandTroops({
      player_id: 'p1',
      location: {
        kind: 'city',
        id: 'c1',
      },
      code: TroopCode.LIGHT_TRANSPORTER,
      count: 1,
    })
    assert.equal(updated[0].count, 5)
  })

  it('refuses during a battle on the cell and on an occupied place', async () => {
    battle_cells = [ 'cell-1' ]
    await assert.rejects(disbandTroops({
      player_id: 'p1',
      location: {
        kind: 'city',
        id: 'c1',
      },
      code: TroopCode.LEGIONNAIRE,
      count: 1,
    }), (error: Error & { detail?: string }) => error.message === TroopError.DISBAND_NOT_ALLOWED && error.detail === 'battle')

    battle_cells = []
    occupation = { id: 'occ-1' }
    await assert.rejects(disbandTroops({
      player_id: 'p1',
      location: {
        kind: 'city',
        id: 'c1',
      },
      code: TroopCode.LEGIONNAIRE,
      count: 1,
    }), (error: Error & { detail?: string }) => error.message === TroopError.DISBAND_NOT_ALLOWED && error.detail === 'occupied')
    assert.deepEqual(updated, [])
  })

  it('refuses someone else\'s garrison, an unknown code, a bad count or more than the stack', async () => {
    await assert.rejects(disbandTroops({
      player_id: 'p2',
      location: {
        kind: 'city',
        id: 'c1',
      },
      code: TroopCode.LEGIONNAIRE,
      count: 1,
    }), { message: TroopError.NOT_OWNER })
    for (const [
      code,
      count,
    ] of [
        [
          'nope',
          1,
        ],
        [
          TroopCode.LEGIONNAIRE,
          0,
        ],
        [
          TroopCode.LEGIONNAIRE,
          1.5,
        ],
        [
          TroopCode.LEGIONNAIRE,
          11,
        ],
        [
          TroopCode.EXPLORER,
          1,
        ],
      ] as const) {
      await assert.rejects(disbandTroops({
        player_id: 'p1',
        location: {
          kind: 'city',
          id: 'c1',
        },
        code,
        count,
      }), { message: TroopError.NOT_ENOUGH_TROOPS })
    }
    assert.deepEqual(updated, [])
  })
})
