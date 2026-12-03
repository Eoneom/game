import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { ensureMilitiaFull } from '#app/command/occupation/ensure-militia'
import { MILITIA_BACKFILL_KEY } from '#app/port/repository/data-backfill'
import type { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { OutpostType } from '#core/outpost/constant/type'

describe('militia boot step (slice 070 §13)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function world() {
    const done = new Map<string, number>()
    const saved: unknown[] = []
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      data_backfill: {
        getForUpdate: vi.fn(async ({ key }: { key: string }) => done.has(key)
          ? {
            key,
            cursor: null,
            done_at: done.get(key),
          }
          : null),
        markDone: vi.fn(async ({ key, at }: { key: string, at: number }) => {
          done.set(key, at)
        }),
      },
      occupation: {
        listSettlementsForMilitia: vi.fn(async () => [
          {
            kind: 'city',
            id: 'city-1',
          },
          {
            kind: 'outpost',
            id: 'outpost-1',
          },
        ]),
        saveMilitia: vi.fn(async (args: unknown) => {
          saved.push(args)
        }),
      },
      building: {
        list: vi.fn(async () => [
          {
            code: BuildingCode.RECYCLING_PLANT,
            level: 1,
          },
        ]),
      },
      outpost: { getById: vi.fn(async () => ({ type: OutpostType.PERMANENT })) },
    } as unknown as Repository)
    return {
      done,
      saved,
    }
  }

  it('writes every city and permanent outpost full once, then never again', async () => {
    const { done, saved } = world()

    const first = await ensureMilitiaFull({ at: 1_000 })
    assert.deepEqual(first, {
      written: 2,
      ran: true,
    })
    assert.equal(done.get(MILITIA_BACKFILL_KEY), 1_000)
    assert.deepEqual(saved[1], {
      kind: 'outpost',
      id: 'outpost-1',
      state: {
        count: 10,
        updated_at: 1_000,
      },
    })
    assert.equal((saved[0] as { state: { count: number } }).state.count, 10)

    const second = await ensureMilitiaFull({ at: 2_000 })
    assert.deepEqual(second, {
      written: 0,
      ran: false,
    })
    assert.equal(saved.length, 2)
  })
})
