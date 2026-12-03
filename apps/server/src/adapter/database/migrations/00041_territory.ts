import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 065: territory. Cities and permanent outposts claim the cells within a Manhattan radius of their seat (3 and
 * 1): `city.claimed_since` / `outpost.claimed_since` say since when (null for a temporary camp, which claims
 * nothing), `territory_cell` holds one row per claimed cell, `report_territory_passage` the passage alerts and
 * `report_rebase` why a `base` came back.
 *
 * The live alpha keeps every settlement: cities and permanent outposts get the migration time as `claimed_since`
 * and the table is filled with the ordinary claim rule (seat first, then the oldest claim, then the shortest
 * distance, a city before an outpost, the smallest id). Every claim has the same time here, so any overlap is settled
 * by the tie-breaks alone. `ensureTerritoryBuilt` rebuilds the same rows once at boot with the app's rule.
 *
 * Self-contained on purpose (no app import): the rule below is frozen with the data it wrote.
 */

const WORLD_SIZE = 400
const CITY_RADIUS = 3
const OUTPOST_RADIUS = 1
const INSERT_BATCH = 1000

type Claimant = {
  kind: 'city' | 'outpost'
  id: string
  player_id: string
  x: number
  y: number
  claimed_since: Date
}

type Row = {
  x: number
  y: number
  player_id: string
  location_kind: 'city' | 'outpost'
  location_id: string
  claimed_at: Date
}

const radiusOf = (claimant: Claimant): number => claimant.kind === 'city' ? CITY_RADIUS : OUTPOST_RADIUS
const distance = (claimant: Claimant, x: number, y: number): number => Math.abs(claimant.x - x) + Math.abs(claimant.y - y)

/** `left` keeps the cell before `right`: oldest claim, nearest seat, city before outpost, smallest id. */
const before = (left: Claimant, right: Claimant, x: number, y: number): boolean => {
  const by_time = left.claimed_since.getTime() - right.claimed_since.getTime()
  if (by_time !== 0) {
    return by_time < 0
  }
  const by_distance = distance(left, x, y) - distance(right, x, y)
  if (by_distance !== 0) {
    return by_distance < 0
  }
  if (left.kind !== right.kind) {
    return left.kind === 'city'
  }
  return left.id < right.id
}

const claimRows = (claimants: Claimant[]): Row[] => {
  const seats = new Map<string, Claimant>()
  for (const claimant of claimants) {
    seats.set(`${claimant.x}:${claimant.y}`, claimant)
  }
  const winners = new Map<string, Claimant>()
  for (const claimant of claimants) {
    const radius = radiusOf(claimant)
    for (let dy = -radius; dy <= radius; dy++) {
      const span = radius - Math.abs(dy)
      for (let dx = -span; dx <= span; dx++) {
        const x = claimant.x + dx
        const y = claimant.y + dy
        if (x < 1 || y < 1 || x > WORLD_SIZE || y > WORLD_SIZE) {
          continue
        }
        const key = `${x}:${y}`
        const seat = seats.get(key)
        if (seat) {
          winners.set(key, seat)
          continue
        }
        const current = winners.get(key)
        if (!current || before(claimant, current, x, y)) {
          winners.set(key, claimant)
        }
      }
    }
  }
  return [ ...winners.entries() ].map(([
    key,
    claimant,
  ]) => {
    const [
      x,
      y,
    ] = key.split(':').map(Number)
    return {
      x,
      y,
      player_id: claimant.player_id,
      location_kind: claimant.kind,
      location_id: claimant.id,
      claimed_at: claimant.claimed_since,
    }
  })
}

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('city')
    .addColumn('claimed_since', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .alterTable('outpost')
    .addColumn('claimed_since', 'timestamptz')
    .execute()
  await sql`UPDATE outpost SET claimed_since = now() WHERE type = 'permanent'`.execute(db)

  await db.schema
    .createTable('territory_cell')
    .addColumn('cell_id', 'uuid', (col) => col.primaryKey().references('cell.id').onDelete('cascade'))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('location_kind', 'text', (col) => col.notNull().check(sql`location_kind IN ('city', 'outpost')`))
    .addColumn('location_id', 'uuid', (col) => col.notNull())
    .addColumn('claimed_at', 'timestamptz', (col) => col.notNull())
    .execute()
  await db.schema.createIndex('territory_cell_xy_idx').on('territory_cell').columns([
    'x',
    'y',
  ]).unique().execute()
  await db.schema.createIndex('territory_cell_player_idx').on('territory_cell').column('player_id').execute()
  await db.schema.createIndex('territory_cell_location_idx').on('territory_cell').columns([
    'location_kind',
    'location_id',
  ]).execute()

  await db.schema
    .createTable('report_territory_passage')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('mover_player_id', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()
  await db.schema.createIndex('report_territory_passage_mover_idx').on('report_territory_passage').column('mover_player_id').execute()

  await db.schema
    .createTable('report_rebase')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('reason', 'text', (col) => col.notNull())
    .addColumn('claimant_player_id', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .execute()

  // Backfill: every city and permanent outpost claims its disc under the ordinary rule.
  const cities = await sql<{ id: string, player_id: string, x: number, y: number, claimed_since: Date }>`
    SELECT city.id, city.player_id, cell.x, cell.y, city.claimed_since
    FROM city JOIN cell ON cell.id = city.cell_id
  `.execute(db)
  const outposts = await sql<{ id: string, player_id: string, x: number, y: number, claimed_since: Date }>`
    SELECT outpost.id, outpost.player_id, cell.x, cell.y, outpost.claimed_since
    FROM outpost JOIN cell ON cell.id = outpost.cell_id
    WHERE outpost.type = 'permanent' AND outpost.claimed_since IS NOT NULL
  `.execute(db)
  const claimants: Claimant[] = [
    ...cities.rows.map(row => ({
      kind: 'city' as const,
      ...row,
      claimed_since: new Date(row.claimed_since),
    })),
    ...outposts.rows.map(row => ({
      kind: 'outpost' as const,
      ...row,
      claimed_since: new Date(row.claimed_since),
    })),
  ]
  const rows = claimRows(claimants)
  for (let start = 0; start < rows.length; start += INSERT_BATCH) {
    const batch = rows.slice(start, start + INSERT_BATCH)
    const values = sql.join(batch.map(row => sql`(${row.x}::integer, ${row.y}::integer, ${row.player_id}::uuid, ${row.location_kind}, ${row.location_id}::uuid, ${row.claimed_at}::timestamptz)`))
    await sql`
      INSERT INTO territory_cell (cell_id, x, y, player_id, location_kind, location_id, claimed_at)
      SELECT cell.id, v.x, v.y, v.player_id, v.location_kind, v.location_id, v.claimed_at
      FROM (VALUES ${values}) AS v (x, y, player_id, location_kind, location_id, claimed_at)
      JOIN cell ON cell.x = v.x AND cell.y = v.y
    `.execute(db)
  }
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Passage reports and the slice's counter and achievement mean nothing to the code before 065.
  await sql`DELETE FROM report WHERE type = 'territory_passage'`.execute(db)
  await sql`DELETE FROM player_counter WHERE code = 'territory_peak'`.execute(db)
  await sql`DELETE FROM player_achievement WHERE code = 'landholder'`.execute(db)
  await sql`DELETE FROM data_backfill WHERE key = 'territory'`.execute(db)
  await db.schema.dropTable('report_rebase').execute()
  await db.schema.dropTable('report_territory_passage').execute()
  await db.schema.dropTable('territory_cell').execute()
  await db.schema.alterTable('outpost').dropColumn('claimed_since').execute()
  await db.schema.alterTable('city').dropColumn('claimed_since').execute()
}
