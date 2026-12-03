import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestampRequired,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type {
  PassageReportEntry,
  TerritoryPostReportEntry,
  TerritoryRepository,
} from '#app/port/repository/territory'
import { ReportType } from '#core/communication/value/report-type'
import type {
  RebaseReason,
  ReportTerritoryPassageMetadata,
  ReportTerritoryPostMetadata,
  TerritoryCell,
  TerritoryCellWithSeat,
  TerritoryClaimant,
  TerritoryLocationKind,
} from '#core/territory/type'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  Kysely,
  sql,
} from 'kysely'

type Bounds = { min_x: number, max_x: number, min_y: number, max_y: number }

/** Key of `pg_advisory_xact_lock` taken by every territory write (slice 065 §1). */
const TERRITORY_LOCK_KEY = 650065
const TERRITORY_BACKFILL_KEY = 'territory'
const INSERT_BATCH = 1000

type CellRowWithSeat = {
  x: number
  y: number
  player_id: string
  location_kind: string
  location_id: string
  claimed_at: Date | string
  seat_x: number | null
  seat_y: number | null
}

const toCellWithSeat = (row: CellRowWithSeat): TerritoryCellWithSeat => ({
  x: row.x,
  y: row.y,
  player_id: row.player_id,
  location_kind: row.location_kind as TerritoryLocationKind,
  location_id: row.location_id,
  claimed_at: fromTimestampRequired(row.claimed_at),
  seat: {
    x: row.seat_x ?? row.x,
    y: row.seat_y ?? row.y,
  },
})

type PassageRow = {
  report_id: string
  player_id: string
  was_read: boolean
  recorded_at: Date | string
  mover_player_id: string | null
  metadata_json: unknown
}

const toPassageEntry = (row: PassageRow): PassageReportEntry => ({
  report_id: row.report_id,
  player_id: row.player_id,
  was_read: row.was_read,
  recorded_at: fromTimestampRequired(row.recorded_at),
  mover_player_id: row.mover_player_id,
  metadata: row.metadata_json as ReportTerritoryPassageMetadata,
})

type PostRow = {
  report_id: string
  player_id: string
  was_read: boolean
  recorded_at: Date | string
  post_owner_player_id: string | null
  metadata_json: unknown
}

const toPostEntry = (row: PostRow): TerritoryPostReportEntry => ({
  report_id: row.report_id,
  player_id: row.player_id,
  was_read: row.was_read,
  recorded_at: fromTimestampRequired(row.recorded_at),
  post_owner_player_id: row.post_owner_player_id,
  metadata: row.metadata_json as ReportTerritoryPostMetadata,
})

export class PostgresTerritoryRepository implements TerritoryRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async lock(): Promise<void> {
    await sql`SELECT pg_advisory_xact_lock(${TERRITORY_LOCK_KEY})`.execute(this.db)
  }

  async listClaimants(bounds: Bounds): Promise<TerritoryClaimant[]> {
    return this.claimants(bounds)
  }

  async listAllClaimants(): Promise<TerritoryClaimant[]> {
    return this.claimants(null)
  }

  private async claimants(bounds: Bounds | null): Promise<TerritoryClaimant[]> {
    const within = bounds
      ? sql`AND cell.x BETWEEN ${bounds.min_x} AND ${bounds.max_x} AND cell.y BETWEEN ${bounds.min_y} AND ${bounds.max_y}`
      : sql``
    const result = await sql<{ kind: TerritoryLocationKind, id: string, player_id: string, x: number, y: number, claimed_since: Date }>`
      SELECT 'city' AS kind, city.id, city.player_id, cell.x, cell.y, city.claimed_since
      FROM city JOIN cell ON cell.id = city.cell_id
      WHERE TRUE ${within}
      UNION ALL
      SELECT 'outpost' AS kind, outpost.id, outpost.player_id, cell.x, cell.y, outpost.claimed_since
      FROM outpost JOIN cell ON cell.id = outpost.cell_id
      WHERE outpost.type = 'permanent' AND outpost.claimed_since IS NOT NULL ${within}
    `.execute(this.db)
    return result.rows.map(row => ({
      kind: row.kind,
      id: row.id,
      player_id: row.player_id,
      seat: {
        x: row.x,
        y: row.y,
      },
      claimed_since: fromTimestampRequired(row.claimed_since),
    }))
  }

  private selectWithSeat() {
    return this.db
      .selectFrom('territory_cell')
      .leftJoin('city', (join) => join
        .onRef('city.id', '=', 'territory_cell.location_id')
        .on('territory_cell.location_kind', '=', 'city'))
      .leftJoin('outpost', (join) => join
        .onRef('outpost.id', '=', 'territory_cell.location_id')
        .on('territory_cell.location_kind', '=', 'outpost'))
      .leftJoin('cell as seat', (join) => join.on(sql<boolean>`seat.id = COALESCE(city.cell_id, outpost.cell_id)`))
      .select([
        'territory_cell.x',
        'territory_cell.y',
        'territory_cell.player_id',
        'territory_cell.location_kind',
        'territory_cell.location_id',
        'territory_cell.claimed_at',
        'seat.x as seat_x',
        'seat.y as seat_y',
      ])
  }

  async listCellsInBounds(bounds: Bounds): Promise<TerritoryCellWithSeat[]> {
    const rows = await this.selectWithSeat()
      .where('territory_cell.x', '>=', bounds.min_x)
      .where('territory_cell.x', '<=', bounds.max_x)
      .where('territory_cell.y', '>=', bounds.min_y)
      .where('territory_cell.y', '<=', bounds.max_y)
      .execute()
    return rows.map(row => toCellWithSeat(row as CellRowWithSeat))
  }

  async listCellsAt(cells: Coordinates[]): Promise<TerritoryCellWithSeat[]> {
    if (cells.length === 0) {
      return []
    }
    const xs = cells.map(cell => cell.x)
    const ys = cells.map(cell => cell.y)
    const rows = await this.selectWithSeat()
      .where(sql<boolean>`(territory_cell.x, territory_cell.y) IN (SELECT * FROM unnest(${xs}::integer[], ${ys}::integer[]))`)
      .execute()
    return rows.map(row => toCellWithSeat(row as CellRowWithSeat))
  }

  async replaceCells({
    cells,
    rows,
  }: { cells: Coordinates[], rows: TerritoryCell[] }): Promise<void> {
    if (cells.length > 0) {
      const xs = cells.map(cell => cell.x)
      const ys = cells.map(cell => cell.y)
      await sql`
        DELETE FROM territory_cell
        WHERE (x, y) IN (SELECT * FROM unnest(${xs}::integer[], ${ys}::integer[]))
      `.execute(this.db)
    }
    await this.insert(rows)
  }

  async replaceAll(rows: TerritoryCell[]): Promise<void> {
    await sql`DELETE FROM territory_cell`.execute(this.db)
    await this.insert(rows)
  }

  private async insert(rows: TerritoryCell[]): Promise<void> {
    for (let start = 0; start < rows.length; start += INSERT_BATCH) {
      const batch = rows.slice(start, start + INSERT_BATCH)
      const values = sql.join(batch.map(row => sql`(${row.x}::integer, ${row.y}::integer, ${row.player_id}::uuid, ${row.location_kind}::text, ${row.location_id}::uuid, ${toTimestampRequired(row.claimed_at)}::timestamptz)`))
      await sql`
        INSERT INTO territory_cell (cell_id, x, y, player_id, location_kind, location_id, claimed_at)
        SELECT cell.id, v.x, v.y, v.player_id, v.location_kind, v.location_id, v.claimed_at
        FROM (VALUES ${values}) AS v (x, y, player_id, location_kind, location_id, claimed_at)
        JOIN cell ON cell.x = v.x AND cell.y = v.y
      `.execute(this.db)
    }
  }

  async reassignLocation({
    location_kind,
    location_id,
    player_id,
  }: { location_kind: TerritoryLocationKind, location_id: string, player_id: string }): Promise<number> {
    const result = await this.db
      .updateTable('territory_cell')
      .set({ player_id })
      .where('location_kind', '=', location_kind)
      .where('location_id', '=', location_id)
      .executeTakeFirst()
    return Number(result.numUpdatedRows)
  }

  async countByPlayer(player_id: string): Promise<number> {
    const row = await this.db
      .selectFrom('territory_cell')
      .select(({ fn }) => fn.countAll<number>().as('count'))
      .where('player_id', '=', player_id)
      .executeTakeFirstOrThrow()
    return Number(row.count)
  }

  async countByPlayers(player_ids: string[]): Promise<Map<string, number>> {
    if (player_ids.length === 0) {
      return new Map()
    }
    const rows = await this.db
      .selectFrom('territory_cell')
      .select(({ fn }) => [
        'player_id',
        fn.countAll<number>().as('count'),
      ])
      .where('player_id', 'in', player_ids)
      .groupBy('player_id')
      .execute()
    return new Map(rows.map(row => [
      row.player_id,
      Number(row.count),
    ]))
  }

  async isBuilt(): Promise<boolean> {
    const row = await this.db
      .selectFrom('data_backfill')
      .select('done_at')
      .where('key', '=', TERRITORY_BACKFILL_KEY)
      .executeTakeFirst()
    return Boolean(row?.done_at)
  }

  async markBuilt(at: number): Promise<void> {
    await this.db
      .insertInto('data_backfill')
      .values({
        key: TERRITORY_BACKFILL_KEY,
        cutoff_at: toTimestampRequired(at),
        cursor: null,
        done_at: toTimestampRequired(at),
      })
      .onConflict(oc => oc.column('key').doUpdateSet({ done_at: toTimestampRequired(at) }))
      .execute()
  }

  async savePassageReport({
    report_id,
    mover_player_id,
    metadata,
  }: { report_id: string, mover_player_id: string, metadata: ReportTerritoryPassageMetadata }): Promise<void> {
    await this.db
      .insertInto('report_territory_passage')
      .values({
        report_id,
        mover_player_id,
        metadata_json: JSON.stringify(metadata),
      })
      .execute()
  }

  private selectPassage() {
    return this.db
      .selectFrom('report_territory_passage')
      .innerJoin('report', 'report.id', 'report_territory_passage.report_id')
      .select([
        'report_territory_passage.report_id',
        'report.player_id',
        'report.was_read',
        'report.recorded_at',
        'report_territory_passage.mover_player_id',
        'report_territory_passage.metadata_json',
      ])
  }

  async findGroupablePassageReport({
    player_id,
    mover_player_id,
    since,
  }: { player_id: string, mover_player_id: string, since: number }): Promise<PassageReportEntry | null> {
    const row = await this.selectPassage()
      .where('report.player_id', '=', player_id)
      .where('report.type', '=', ReportType.TERRITORY_PASSAGE)
      .where('report.was_read', '=', false)
      .where('report.recorded_at', '>=', toTimestampRequired(since))
      .where('report_territory_passage.mover_player_id', '=', mover_player_id)
      .orderBy('report.recorded_at', 'desc')
      .forUpdate()
      .executeTakeFirst()
    return row ? toPassageEntry(row) : null
  }

  async updatePassageReport({
    report_id,
    metadata,
  }: { report_id: string, metadata: ReportTerritoryPassageMetadata }): Promise<void> {
    await this.db
      .updateTable('report_territory_passage')
      .set({ metadata_json: JSON.stringify(metadata) })
      .where('report_id', '=', report_id)
      .execute()
  }

  async getPassageReport(report_id: string): Promise<PassageReportEntry | null> {
    const row = await this.selectPassage()
      .where('report_territory_passage.report_id', '=', report_id)
      .executeTakeFirst()
    return row ? toPassageEntry(row) : null
  }

  async hasPassageAlert({
    player_id,
    movement_id,
  }: { player_id: string, movement_id: string }): Promise<boolean> {
    const row = await this.db
      .selectFrom('report_territory_passage')
      .innerJoin('report', 'report.id', 'report_territory_passage.report_id')
      .select('report.id')
      .where('report.player_id', '=', player_id)
      .where(sql<boolean>`report_territory_passage.metadata_json -> 'passages' @> ${JSON.stringify([ { movement_id } ])}::jsonb`)
      .executeTakeFirst()
    return Boolean(row)
  }

  async savePostReport({
    report_id,
    post_owner_player_id,
    metadata,
  }: { report_id: string, post_owner_player_id: string, metadata: ReportTerritoryPostMetadata }): Promise<void> {
    await this.db
      .insertInto('report_territory_post')
      .values({
        report_id,
        post_owner_player_id,
        metadata_json: JSON.stringify(metadata),
      })
      .execute()
  }

  private selectPost() {
    return this.db
      .selectFrom('report_territory_post')
      .innerJoin('report', 'report.id', 'report_territory_post.report_id')
      .select([
        'report_territory_post.report_id',
        'report.player_id',
        'report.was_read',
        'report.recorded_at',
        'report_territory_post.post_owner_player_id',
        'report_territory_post.metadata_json',
      ])
  }

  async findGroupablePostReport({
    player_id,
    post_owner_player_id,
    since,
  }: { player_id: string, post_owner_player_id: string, since: number }): Promise<TerritoryPostReportEntry | null> {
    const row = await this.selectPost()
      .where('report.player_id', '=', player_id)
      .where('report.type', '=', ReportType.TERRITORY_POST)
      .where('report.was_read', '=', false)
      .where('report.recorded_at', '>=', toTimestampRequired(since))
      .where('report_territory_post.post_owner_player_id', '=', post_owner_player_id)
      .orderBy('report.recorded_at', 'desc')
      .forUpdate()
      .executeTakeFirst()
    return row ? toPostEntry(row) : null
  }

  async updatePostReport({
    report_id,
    metadata,
  }: { report_id: string, metadata: ReportTerritoryPostMetadata }): Promise<void> {
    await this.db
      .updateTable('report_territory_post')
      .set({ metadata_json: JSON.stringify(metadata) })
      .where('report_id', '=', report_id)
      .execute()
  }

  async getPostReport(report_id: string): Promise<TerritoryPostReportEntry | null> {
    const row = await this.selectPost()
      .where('report_territory_post.report_id', '=', report_id)
      .executeTakeFirst()
    return row ? toPostEntry(row) : null
  }

  async saveRebaseReason({
    report_id,
    reason,
    claimant_player_id,
  }: { report_id: string, reason: RebaseReason, claimant_player_id: string | null }): Promise<void> {
    await this.db
      .insertInto('report_rebase')
      .values({
        report_id,
        reason,
        claimant_player_id,
      })
      .execute()
  }

  async getRebaseReason(report_id: string): Promise<{ reason: RebaseReason, claimant_player_id: string | null } | null> {
    const row = await this.db
      .selectFrom('report_rebase')
      .select([
        'reason',
        'claimant_player_id',
      ])
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row
      ? {
        reason: row.reason as RebaseReason,
        claimant_player_id: row.claimant_player_id,
      }
      : null
  }
}
