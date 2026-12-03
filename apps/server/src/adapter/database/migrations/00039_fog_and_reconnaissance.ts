import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 064: fog and reconnaissance. Knowledge becomes one bitmap per player (`player_map`), settlements seen are
 * kept as sightings (`map_sighting`), first contacts once per pair (`player_contact`), field posts hold the troops
 * staying on a field cell (`field_post`, created in the shape slice 068 extends: 064 only writes
 * `kind = 'reconnaissance'`, `stance = 'hold'`, no cargo), and reports get their map blocks.
 *
 * The live alpha keeps its world: every explored cell stays Cartographié, plus the disc of radius 4 around each city
 * and of radius 2 around each outpost (3 with Détection 4), plus the cells of the battle and spy reports that already
 * tied players together. Sightings of every settlement on those cells, silent contacts for human players and the
 * `cells_mapped` counter follow. The old exploration tables are dropped once copied.
 *
 * Self-contained on purpose (no app import): the helpers below are frozen with the data they wrote.
 */

const WORLD_SIZE = 400
const BITMAP_BYTES = (WORLD_SIZE * WORLD_SIZE) / 8
const CITY_MAPPED_RADIUS = 4
const OUTPOST_MAPPED_RADIUS = 2
const DETECTION_WIDE_LEVEL = 4
const CITY_SIZE_LEVEL_THRESHOLDS = [
  20,
  50,
  80,
]
const INSERT_BATCH = 500
const MAP_INSERT_BATCH = 40

type Point = { x: number, y: number }

const inWorld = ({
  x, y
}: Point): boolean => x >= 1 && x <= WORLD_SIZE && y >= 1 && y <= WORLD_SIZE
const indexOf = ({
  x, y
}: Point): number => (y - 1) * WORLD_SIZE + (x - 1)

const setBit = (bits: Uint8Array, point: Point): void => {
  if (!inWorld(point)) {
    return
  }
  const index = indexOf(point)
  bits[index >> 3] |= 1 << (index & 7)
}

const hasBit = (bits: Uint8Array, point: Point): boolean => {
  if (!inWorld(point)) {
    return false
  }
  const index = indexOf(point)
  return (bits[index >> 3] & (1 << (index & 7))) !== 0
}

const setDisc = (bits: Uint8Array, center: Point, radius: number): void => {
  for (let dy = -radius; dy <= radius; dy++) {
    const span = radius - Math.abs(dy)
    for (let dx = -span; dx <= span; dx++) {
      setBit(bits, {
        x: center.x + dx,
        y: center.y + dy,
      })
    }
  }
}

const countBits = (bits: Uint8Array): number => {
  let total = 0
  for (const byte of bits) {
    let value = byte
    while (value > 0) {
      total += value & 1
      value >>= 1
    }
  }
  return total
}

const citySize = (total_levels: number): number => {
  const index = CITY_SIZE_LEVEL_THRESHOLDS.findIndex(threshold => total_levels < threshold)
  return index === -1 ? CITY_SIZE_LEVEL_THRESHOLDS.length + 1 : index + 1
}

const chunks = <T>(rows: T[], size: number): T[][] => {
  const result: T[][] = []
  for (let start = 0; start < rows.length; start += size) {
    result.push(rows.slice(start, start + size))
  }
  return result
}

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('player_map')
    .addColumn('player_id', 'uuid', (col) => col.primaryKey().references('player.id').onDelete('cascade'))
    .addColumn('mapped', 'bytea', (col) => col.notNull())
    .addColumn('mapped_count', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('revision', 'integer', (col) => col.notNull().defaultTo(0))
    // The one-time « Le brouillard est tombé » radio line for the players of the alpha (slice 064 §13).
    .addColumn('fog_notice', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createTable('map_sighting')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addColumn('kind', 'text', (col) => col.notNull().check(sql`kind IN ('city', 'outpost')`))
    .addColumn('settlement_id', 'uuid', (col) => col.notNull())
    .addColumn('owner_player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('city_name', 'text')
    .addColumn('city_size', 'smallint')
    .addColumn('outpost_type', 'text')
    .addColumn('seen_at', 'timestamptz', (col) => col.notNull())
    .addPrimaryKeyConstraint('map_sighting_pkey', [
      'player_id',
      'x',
      'y',
      'kind',
    ])
    .execute()

  await db.schema
    .createTable('player_contact')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('other_player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('first_seen_at', 'timestamptz', (col) => col.notNull())
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addPrimaryKeyConstraint('player_contact_pkey', [
      'player_id',
      'other_player_id',
    ])
    .execute()

  await db.schema
    .createTable('field_post')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('cell_id', 'uuid', (col) => col.notNull().references('cell.id').onDelete('cascade'))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addColumn('kind', 'text', (col) => col.notNull().defaultTo('reconnaissance')
      .check(sql`kind IN ('reconnaissance', 'halt')`))
    .addColumn('stance', 'text', (col) => col.notNull().defaultTo('hold')
      .check(sql`stance IN ('hold', 'ambush', 'intercept')`))
    .addColumn('combat_strategy', 'text')
    .addColumn('intercept_movement_id', 'uuid')
    .addColumn('intercept_meet_at', 'timestamptz')
    .addColumn('plastic', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('mushroom', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('plasma', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('water', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('resume_json', 'jsonb')
    .addColumn('arrived_at', 'timestamptz', (col) => col.notNull())
    .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
    .addUniqueConstraint('field_post_player_cell_unique', [
      'player_id',
      'cell_id',
    ])
    .execute()
  await db.schema
    .createIndex('field_post_stance_xy_idx')
    .on('field_post')
    .columns([
      'stance',
      'x',
      'y',
    ])
    .execute()
  await db.schema
    .createIndex('field_post_xy_idx')
    .on('field_post')
    .columns([
      'x',
      'y',
    ])
    .execute()

  await db.schema
    .createTable('report_exploration')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('cells_revealed', 'integer', (col) => col.notNull())
    .addColumn('path_cells', 'integer', (col) => col.notNull())
    .addColumn('radius', 'integer', (col) => col.notNull())
    .addColumn('outcome', 'text', (col) => col.notNull())
    .addColumn('sites_found', 'jsonb', (col) => col.notNull())
    .addColumn('contacts', 'jsonb', (col) => col.notNull())
    .execute()

  await db.schema
    .createTable('report_contact')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('other_player_id', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addColumn('kind', 'text', (col) => col.notNull())
    .addColumn('faction_code', 'text', (col) => col.notNull())
    .execute()

  await db.schema
    .alterTable('movement')
    .addColumn('arrive_at', 'timestamptz')
    .execute()

  await backfill(db)

  await db.schema.dropTable('exploration_cell').execute()
  await db.schema.dropTable('exploration').execute()
}

async function backfill(db: Kysely<unknown>): Promise<void> {
  const at = new Date()

  // Movements in flight learn their arrival from their finish job (the sightings filter on it).
  const { rows: [ boss ] } = await sql<{ present: boolean }>`SELECT to_regclass('pgboss.job') IS NOT NULL AS present`.execute(db)
  if (boss?.present) {
    await sql`
      UPDATE movement SET arrive_at = job.start_after
      FROM pgboss.job AS job
      WHERE job.name = 'troop.movement.finish'
        AND job.state IN ('created', 'retry', 'active')
        AND job.singleton_key = movement.id::text
    `.execute(db)
  }

  const { rows: players } = await sql<{ id: string, system_controlled: boolean }>`
    SELECT id, system_controlled FROM player
  `.execute(db)
  if (players.length === 0) {
    return
  }
  const bitmaps = new Map<string, Uint8Array>(players.map(player => [
    player.id,
    new Uint8Array(BITMAP_BYTES),
  ]))
  const mark = (player_id: string, point: Point): void => {
    const bits = bitmaps.get(player_id)
    if (bits) {
      setBit(bits, point)
    }
  }

  // 1. Explored cells.
  const { rows: explored } = await sql<{ player_id: string, x: number, y: number }>`
    SELECT exploration.player_id, cell.x, cell.y
    FROM exploration_cell
    JOIN exploration ON exploration.id = exploration_cell.exploration_id
    JOIN cell ON cell.id = exploration_cell.cell_id
  `.execute(db)
  for (const row of explored) {
    mark(row.player_id, row)
  }

  // 2. Discs around settlements (outposts widened by Détection 4).
  const { rows: cities } = await sql<{ id: string, player_id: string, name: string, x: number, y: number, levels: string | number | null }>`
    SELECT city.id, city.player_id, city.name, cell.x, cell.y,
      (SELECT COALESCE(SUM(building.level), 0) FROM building WHERE building.city_id = city.id) AS levels
    FROM city JOIN cell ON cell.id = city.cell_id
  `.execute(db)
  const { rows: outposts } = await sql<{ id: string, player_id: string, type: string, x: number, y: number }>`
    SELECT outpost.id, outpost.player_id, outpost.type, cell.x, cell.y
    FROM outpost JOIN cell ON cell.id = outpost.cell_id
  `.execute(db)
  const { rows: detection } = await sql<{ player_id: string, level: number }>`
    SELECT player_id, MAX(level) AS level FROM technology WHERE code = 'detection' GROUP BY player_id
  `.execute(db)
  const detection_by_player = new Map(detection.map(row => [
    row.player_id,
    Number(row.level),
  ]))
  for (const city of cities) {
    const bits = bitmaps.get(city.player_id)
    if (bits) {
      setDisc(bits, city, CITY_MAPPED_RADIUS)
    }
  }
  for (const outpost of outposts) {
    const bits = bitmaps.get(outpost.player_id)
    if (bits) {
      const wide = (detection_by_player.get(outpost.player_id) ?? 0) >= DETECTION_WIDE_LEVEL
      setDisc(bits, outpost, wide ? OUTPOST_MAPPED_RADIUS + 1 : OUTPOST_MAPPED_RADIUS)
    }
  }

  // 3. Cells of the reports that already tied players together: targets of battles and spy missions, and the
  // attackers' origins seen by defenders.
  const { rows: report_cells } = await sql<{ player_id: string, x: number, y: number }>`
    SELECT report.player_id, report.destination_x AS x, report.destination_y AS y
    FROM report JOIN report_battle ON report_battle.report_id = report.id
    WHERE report_battle.perspective = 'attacker'
    UNION
    SELECT report.player_id, report.destination_x AS x, report.destination_y AS y
    FROM report WHERE report.type = 'spy'
    UNION
    SELECT report.player_id, report.origin_x AS x, report.origin_y AS y
    FROM report JOIN report_battle ON report_battle.report_id = report.id
    WHERE report_battle.perspective = 'defender'
  `.execute(db)
  for (const row of report_cells) {
    mark(row.player_id, row)
  }

  // 4. Sightings of every foreign settlement on each player's mapped cells; silent contacts for human players.
  const sightings: Record<string, unknown>[] = []
  const contacts: Record<string, unknown>[] = []
  for (const player of players) {
    const bits = bitmaps.get(player.id) as Uint8Array
    const contacted = new Set<string>()
    const contact = (owner: string, point: Point) => {
      if (player.system_controlled || contacted.has(owner)) {
        return
      }
      contacted.add(owner)
      contacts.push({
        player_id: player.id,
        other_player_id: owner,
        first_seen_at: at,
        x: point.x,
        y: point.y,
      })
    }
    for (const city of cities) {
      if (city.player_id === player.id || !hasBit(bits, city)) {
        continue
      }
      sightings.push({
        player_id: player.id,
        x: city.x,
        y: city.y,
        kind: 'city',
        settlement_id: city.id,
        owner_player_id: city.player_id,
        city_name: city.name,
        city_size: citySize(Number(city.levels ?? 0)),
        outpost_type: null,
        seen_at: at,
      })
      contact(city.player_id, city)
    }
    for (const outpost of outposts) {
      if (outpost.player_id === player.id || !hasBit(bits, outpost)) {
        continue
      }
      sightings.push({
        player_id: player.id,
        x: outpost.x,
        y: outpost.y,
        kind: 'outpost',
        settlement_id: outpost.id,
        owner_player_id: outpost.player_id,
        city_name: null,
        city_size: null,
        outpost_type: outpost.type,
        seen_at: at,
      })
      contact(outpost.player_id, outpost)
    }
  }

  // 5. The bitmaps, then the counter of human players.
  const maps = players.map(player => {
    const bits = bitmaps.get(player.id) as Uint8Array
    return {
      player_id: player.id,
      mapped: Buffer.from(bits),
      mapped_count: countBits(bits),
      revision: 1,
      fog_notice: !player.system_controlled,
      updated_at: at,
    }
  })
  for (const batch of chunks(maps, MAP_INSERT_BATCH)) {
    await db.insertInto('player_map' as never).values(batch as never).execute()
  }
  for (const batch of chunks(sightings, INSERT_BATCH)) {
    await db.insertInto('map_sighting' as never).values(batch as never).execute()
  }
  for (const batch of chunks(contacts, INSERT_BATCH)) {
    await db.insertInto('player_contact' as never).values(batch as never).execute()
  }
  const human = new Set(players.filter(player => !player.system_controlled).map(player => player.id))
  const counters = maps
    .filter(row => human.has(row.player_id))
    .map(row => ({
      player_id: row.player_id,
      code: 'cells_mapped',
      value: row.mapped_count,
      updated_at: at,
    }))
  for (const batch of chunks(counters, INSERT_BATCH)) {
    await db.insertInto('player_counter' as never)
      .values(batch as never)
      .onConflict(oc => oc.columns([
        'player_id',
        'code',
      ] as never).doUpdateSet({ value: sql`excluded.value` } as never))
      .execute()
  }
}

/**
 * Rebuilds `exploration` / `exploration_cell` from the bitmaps, then drops what `up` created. Sightings, contacts,
 * field posts and report map blocks are lost (their troops stay as bare field stacks): run it with no post in place.
 */
export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('exploration')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .execute()
  await db.schema
    .createTable('exploration_cell')
    .addColumn('exploration_id', 'uuid', (col) => col.notNull().references('exploration.id').onDelete('cascade'))
    .addColumn('cell_id', 'uuid', (col) => col.notNull().references('cell.id').onDelete('cascade'))
    .addPrimaryKeyConstraint('exploration_cell_pkey', [
      'exploration_id',
      'cell_id',
    ])
    .execute()

  const { rows: maps } = await sql<{ player_id: string, mapped: Buffer }>`SELECT player_id, mapped FROM player_map`.execute(db)
  if (maps.length > 0) {
    const { rows: cells } = await sql<{ id: string, x: number, y: number }>`SELECT id, x, y FROM cell`.execute(db)
    const cell_ids = new Array<string | undefined>(WORLD_SIZE * WORLD_SIZE)
    for (const cell of cells) {
      if (inWorld(cell)) {
        cell_ids[indexOf(cell)] = cell.id
      }
    }
    const { rows: explorations } = await sql<{ id: string, player_id: string }>`
      INSERT INTO exploration (player_id)
      SELECT player_id FROM player_map
      RETURNING id, player_id
    `.execute(db)
    const exploration_by_player = new Map(explorations.map(row => [
      row.player_id,
      row.id,
    ]))
    for (const map of maps) {
      const exploration_id = exploration_by_player.get(map.player_id) as string
      const bits = new Uint8Array(map.mapped)
      const rows: { exploration_id: string, cell_id: string }[] = []
      for (let byte = 0; byte < bits.length; byte++) {
        if (bits[byte] === 0) {
          continue
        }
        for (let bit = 0; bit < 8; bit++) {
          const cell_id = (bits[byte] & (1 << bit)) !== 0 ? cell_ids[(byte << 3) | bit] : undefined
          if (cell_id) {
            rows.push({
              exploration_id,
              cell_id,
            })
          }
        }
      }
      for (const batch of chunks(rows, 5000)) {
        await db.insertInto('exploration_cell' as never).values(batch as never).execute()
      }
    }
  }

  await sql`DELETE FROM player_counter WHERE code IN ('cells_mapped', 'first_contacts', 'reconnaissance_hops')`.execute(db)
  await db.schema.alterTable('movement').dropColumn('arrive_at').execute()
  await db.schema.dropTable('report_contact').execute()
  await db.schema.dropTable('report_exploration').execute()
  await db.schema.dropTable('field_post').execute()
  await db.schema.dropTable('player_contact').execute()
  await db.schema.dropTable('map_sighting').execute()
  await db.schema.dropTable('player_map').execute()
}
