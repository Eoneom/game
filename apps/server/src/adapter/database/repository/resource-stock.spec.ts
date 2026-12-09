// Loads the repositories in their usual order (the generic repository imports the factory).
import '#app/factory'
import { setRootDatabase } from '#adapter/database/context'
import { PostgresResourceStockRepository } from '#adapter/database/repository/resource-stock'
import type { DB } from '#adapter/database/types'
import type { GatheredCredit } from '#app/port/repository/resource-stock'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

const credit = (index: number): GatheredCredit => ({
  stock_id: `00000000-0000-4000-8000-00000000000${index}`,
  gathered: {
    plastic: 110,
    mushroom: 129,
    plasma: 1,
    water: 0
  },
  capacity: {
    plastic: 35_200,
    mushroom: 13_200
  },
  last_plastic_gather: 6_000,
  last_mushroom_gather: 6_000,
  last_plasma_gather: 6_000,
  last_water_gather: 60_000
})

/** Compiles the SQL of the gathering pulse write against a dummy Postgres driver (slice 006, gathering precision fix). */
describe('resource stock persistence: the gathering credit', () => {
  let queries: { sql: string, parameters: readonly unknown[] }[]
  let db: Kysely<DB>

  beforeEach(() => {
    queries = []
    db = new Kysely<DB>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new DummyDriver(),
        createIntrospector: kysely => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      log: event => {
        queries.push({
          sql: event.query.sql,
          parameters: event.query.parameters
        })
      },
    })
    setRootDatabase(db)
  })

  it('adds the gathered amounts to the row as it is when written, capped, and sets the clocks', async () => {
    await new PostgresResourceStockRepository(db).creditGathered([
      credit(1),
      credit(2)
    ])

    expect(queries).toHaveLength(1)
    expect(queries[0].sql.replace(/\s+/g, ' ').trim()).toBe([
      'update resource_stock as stock set',
      'plastic = greatest(stock.plastic, least(stock.plastic + gathered.plastic, gathered.plastic_capacity)),',
      'mushroom = greatest(stock.mushroom, least(stock.mushroom + gathered.mushroom, gathered.mushroom_capacity)),',
      'plasma = stock.plasma + gathered.plasma,',
      'water = stock.water + gathered.water,',
      'last_plastic_gather = gathered.last_plastic_gather,',
      'last_mushroom_gather = gathered.last_mushroom_gather,',
      'last_plasma_gather = gathered.last_plasma_gather,',
      'last_water_gather = gathered.last_water_gather',
      'from (values',
      '($1::uuid, $2::double precision, $3::double precision, $4::double precision, $5::double precision, $6::double precision, $7::double precision, $8::timestamptz, $9::timestamptz, $10::timestamptz, $11::timestamptz),',
      '($12::uuid, $13::double precision, $14::double precision, $15::double precision, $16::double precision, $17::double precision, $18::double precision, $19::timestamptz, $20::timestamptz, $21::timestamptz, $22::timestamptz))',
      'as gathered (id, plastic, mushroom, plasma, water, plastic_capacity, mushroom_capacity, last_plastic_gather, last_mushroom_gather, last_plasma_gather, last_water_gather)',
      'where stock.id = gathered.id',
    ].join(' '))
    expect(queries[0].parameters.slice(0, 11)).toEqual([
      '00000000-0000-4000-8000-000000000001',
      110,
      129,
      1,
      0,
      35_200,
      13_200,
      new Date(6_000),
      new Date(6_000),
      new Date(6_000),
      new Date(60_000),
    ])
  })

  it('writes nothing for no credit, and one statement per 5,000 stocks', async () => {
    const repository = new PostgresResourceStockRepository(db)
    await repository.creditGathered([])
    expect(queries).toHaveLength(0)

    await repository.creditGathered(Array.from({ length: 5_001 }, (_, index) => credit(index % 10)))
    expect(queries).toHaveLength(2)
    expect(queries.map(query => query.parameters.length)).toEqual([
      5_000 * 11,
      11
    ])
  })

  it('debits the upkeep as a delta never below 0, skipping empty debits (slice 077 §2.3)', async () => {
    const repository = new PostgresResourceStockRepository(db)
    await repository.debitMushroom([])
    await repository.debitMushroom([ {
      stock_id: 'stock-0',
      amount: 0,
    } ])
    expect(queries).toHaveLength(0)

    await repository.debitMushroom([
      {
        stock_id: '00000000-0000-4000-8000-000000000001',
        amount: 13.7,
      },
      {
        stock_id: '00000000-0000-4000-8000-000000000002',
        amount: 4,
      },
    ])
    expect(queries).toHaveLength(1)
    expect(queries[0].sql.replace(/\s+/g, ' ').trim()).toBe([
      'update resource_stock as stock set mushroom = greatest(0, stock.mushroom - debit.amount)',
      'from (values ($1::uuid, $2::integer), ($3::uuid, $4::integer)) as debit (id, amount)',
      'where stock.id = debit.id',
    ].join(' '))
    expect(queries[0].parameters).toEqual([
      '00000000-0000-4000-8000-000000000001',
      13,
      '00000000-0000-4000-8000-000000000002',
      4,
    ])
  })

  it('debits in one statement per 5,000 stocks', async () => {
    await new PostgresResourceStockRepository(db).debitMushroom(Array.from({ length: 5_001 }, (_, index) => ({
      stock_id: `stock-${index}`,
      amount: 1,
    })))
    expect(queries.map(query => query.parameters.length)).toEqual([
      10_000,
      2,
    ])
  })
})
