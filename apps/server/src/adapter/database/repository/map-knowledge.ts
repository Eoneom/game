import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestampRequired,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type {
  MapKnowledgeRepository,
  MapSighting,
  PlayerContact,
  ReportContact,
  ReportMap,
  StoredMap,
} from '#app/port/repository/map-knowledge'
import type { FactionCode } from '#core/faction/constant/code'
import type { OutpostType } from '#core/outpost/constant/type'
import { MapKnowledge } from '#core/world/fog/knowledge'
import type { CitySize } from '#core/world/marker'
import type { Coordinates } from '#core/world/value/coordinates'
import {
  Kysely,
  Selectable,
  sql,
} from 'kysely'

const INSERT_BATCH = 500

const toStoredMap = (row: Pick<Selectable<DB['player_map']>, 'player_id' | 'mapped' | 'mapped_count' | 'revision' | 'fog_notice'>): StoredMap => ({
  player_id: row.player_id,
  knowledge: MapKnowledge.fromBytes(new Uint8Array(row.mapped)),
  mapped_count: row.mapped_count,
  revision: row.revision,
  fog_notice: row.fog_notice,
})

const emptyMap = (player_id: string): StoredMap => ({
  player_id,
  knowledge: MapKnowledge.empty(),
  mapped_count: 0,
  revision: 0,
  fog_notice: false,
})

const toSighting = (row: Selectable<DB['map_sighting']>): MapSighting => ({
  player_id: row.player_id,
  coordinates: {
    x: row.x,
    y: row.y,
  },
  kind: row.kind as MapSighting['kind'],
  settlement_id: row.settlement_id,
  owner_player_id: row.owner_player_id,
  city_name: row.city_name,
  city_size: row.city_size as CitySize | null,
  outpost_type: row.outpost_type as OutpostType | null,
  seen_at: fromTimestampRequired(row.seen_at),
})

const sightingRow = (sighting: MapSighting) => ({
  player_id: sighting.player_id,
  x: sighting.coordinates.x,
  y: sighting.coordinates.y,
  kind: sighting.kind,
  settlement_id: sighting.settlement_id,
  owner_player_id: sighting.owner_player_id,
  city_name: sighting.city_name,
  city_size: sighting.city_size,
  outpost_type: sighting.outpost_type,
  seen_at: toTimestampRequired(sighting.seen_at),
})

const chunks = <T>(rows: T[], size: number): T[][] => {
  const result: T[][] = []
  for (let start = 0; start < rows.length; start += size) {
    result.push(rows.slice(start, start + size))
  }
  return result
}

/** Map knowledge of slice 064 (`player_map`, `map_sighting`, `player_contact`, report map blocks). */
export class PostgresMapKnowledgeRepository implements MapKnowledgeRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async get(player_id: string): Promise<StoredMap> {
    const row = await this.db
      .selectFrom('player_map')
      .select([
        'player_id',
        'mapped',
        'mapped_count',
        'revision',
        'fog_notice',
      ])
      .where('player_id', '=', player_id)
      .executeTakeFirst()
    return row ? toStoredMap(row) : emptyMap(player_id)
  }

  async getMany(player_ids: string[]): Promise<StoredMap[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('player_map')
      .select([
        'player_id',
        'mapped',
        'mapped_count',
        'revision',
        'fog_notice',
      ])
      .where('player_id', 'in', player_ids)
      .execute()
    const by_id = new Map(rows.map(row => [
      row.player_id,
      toStoredMap(row),
    ]))
    return player_ids.map(player_id => by_id.get(player_id) ?? emptyMap(player_id))
  }

  async listRevisions(player_ids: string[]): Promise<Map<string, number>> {
    const revisions = new Map(player_ids.map(player_id => [
      player_id,
      0,
    ]))
    if (player_ids.length === 0) {
      return revisions
    }
    const rows = await this.db
      .selectFrom('player_map')
      .select([
        'player_id',
        'revision',
      ])
      .where('player_id', 'in', player_ids)
      .execute()
    for (const row of rows) {
      revisions.set(row.player_id, row.revision)
    }
    return revisions
  }

  async reveal({
    player_id,
    indices,
    at,
  }: { player_id: string, indices: number[], at: number }): Promise<{ newly: number[], revision: number, mapped_count: number }> {
    await this.db
      .insertInto('player_map')
      .values({
        player_id,
        mapped: Buffer.from(MapKnowledge.empty().toBytes()),
        mapped_count: 0,
        revision: 0,
        updated_at: toTimestampRequired(at),
      })
      .onConflict(oc => oc.column('player_id').doNothing())
      .execute()
    const row = await this.db
      .selectFrom('player_map')
      .select([
        'player_id',
        'mapped',
        'mapped_count',
        'revision',
        'fog_notice',
      ])
      .where('player_id', '=', player_id)
      .forUpdate()
      .executeTakeFirstOrThrow()
    const stored = toStoredMap(row)
    const {
      knowledge,
      newly,
    } = stored.knowledge.reveal(indices)
    if (newly.length === 0) {
      return {
        newly,
        revision: stored.revision,
        mapped_count: stored.mapped_count,
      }
    }
    const mapped_count = stored.mapped_count + newly.length
    const revision = stored.revision + 1
    await this.db
      .updateTable('player_map')
      .set({
        mapped: Buffer.from(knowledge.toBytes()),
        mapped_count,
        revision,
        updated_at: toTimestampRequired(at),
      })
      .where('player_id', '=', player_id)
      .execute()
    return {
      newly,
      revision,
      mapped_count,
    }
  }

  async listSightings({
    player_ids,
    bounds,
  }: { player_ids: string[], bounds?: { min_x: number, max_x: number, min_y: number, max_y: number } }): Promise<MapSighting[]> {
    if (player_ids.length === 0) {
      return []
    }
    let query = this.db
      .selectFrom('map_sighting')
      .selectAll()
      .where('player_id', 'in', player_ids)
    if (bounds) {
      query = query
        .where('x', '>=', bounds.min_x)
        .where('x', '<=', bounds.max_x)
        .where('y', '>=', bounds.min_y)
        .where('y', '<=', bounds.max_y)
    }
    return (await query.execute()).map(toSighting)
  }

  async replaceSightingsAt({
    player_id,
    cells,
    rows,
  }: { player_id: string, cells: Coordinates[], rows: MapSighting[] }): Promise<void> {
    if (cells.length > 0) {
      for (const batch of chunks(cells, INSERT_BATCH)) {
        await this.db
          .deleteFrom('map_sighting')
          .where('player_id', '=', player_id)
          .where(eb => eb.or(batch.map(cell => eb.and([
            eb('x', '=', cell.x),
            eb('y', '=', cell.y),
          ]))))
          .execute()
      }
    }
    await this.upsertSightings(rows)
  }

  async upsertSightings(rows: MapSighting[]): Promise<void> {
    for (const batch of chunks(rows, INSERT_BATCH)) {
      await this.db
        .insertInto('map_sighting')
        .values(batch.map(sightingRow))
        .onConflict(oc => oc
          .columns([
            'player_id',
            'x',
            'y',
            'kind',
          ])
          .doUpdateSet({
            settlement_id: eb => eb.ref('excluded.settlement_id'),
            owner_player_id: eb => eb.ref('excluded.owner_player_id'),
            city_name: eb => eb.ref('excluded.city_name'),
            city_size: eb => eb.ref('excluded.city_size'),
            outpost_type: eb => eb.ref('excluded.outpost_type'),
            seen_at: eb => eb.ref('excluded.seen_at'),
          })
          .where(sql<boolean>`map_sighting.seen_at <= excluded.seen_at`))
        .execute()
    }
  }

  async insertContacts(rows: PlayerContact[]): Promise<PlayerContact[]> {
    const inserted: PlayerContact[] = []
    for (const batch of chunks(rows, INSERT_BATCH)) {
      const returned = await this.db
        .insertInto('player_contact')
        .values(batch.map(row => ({
          player_id: row.player_id,
          other_player_id: row.other_player_id,
          first_seen_at: toTimestampRequired(row.first_seen_at),
          x: row.coordinates.x,
          y: row.coordinates.y,
        })))
        .onConflict(oc => oc.columns([
          'player_id',
          'other_player_id',
        ]).doNothing())
        .returning([
          'player_id',
          'other_player_id',
          'first_seen_at',
          'x',
          'y',
        ])
        .execute()
      inserted.push(...returned.map(row => ({
        player_id: row.player_id,
        other_player_id: row.other_player_id,
        first_seen_at: fromTimestampRequired(row.first_seen_at),
        coordinates: {
          x: row.x,
          y: row.y,
        },
      })))
    }
    return inserted
  }

  async listContactOtherIds({
    player_id,
    other_player_ids,
  }: { player_id: string, other_player_ids: string[] }): Promise<Set<string>> {
    if (other_player_ids.length === 0) {
      return new Set()
    }
    const rows = await this.db
      .selectFrom('player_contact')
      .select('other_player_id')
      .where('player_id', '=', player_id)
      .where('other_player_id', 'in', other_player_ids)
      .execute()
    return new Set(rows.map(row => row.other_player_id))
  }

  async saveReportMap({
    report_id,
    map,
  }: { report_id: string, map: ReportMap }): Promise<void> {
    await this.db
      .insertInto('report_exploration')
      .values({
        report_id,
        cells_revealed: map.cells_revealed,
        path_cells: map.path_cells,
        radius: map.radius,
        outcome: map.outcome,
        sites_found: JSON.stringify(map.sites_found),
        contacts: JSON.stringify(map.contacts),
      })
      .onConflict(oc => oc.column('report_id').doUpdateSet({
        cells_revealed: map.cells_revealed,
        path_cells: map.path_cells,
        radius: map.radius,
        outcome: map.outcome,
        sites_found: JSON.stringify(map.sites_found),
        contacts: JSON.stringify(map.contacts),
      }))
      .execute()
  }

  async getReportMap(report_id: string): Promise<ReportMap | null> {
    const row = await this.db
      .selectFrom('report_exploration')
      .selectAll()
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    return {
      cells_revealed: row.cells_revealed,
      path_cells: row.path_cells,
      radius: row.radius,
      outcome: row.outcome as ReportMap['outcome'],
      sites_found: row.sites_found as unknown as ReportMap['sites_found'],
      contacts: row.contacts as unknown as ReportMap['contacts'],
    }
  }

  async saveContactReport({
    report_id,
    contact,
  }: { report_id: string, contact: ReportContact }): Promise<void> {
    await this.db
      .insertInto('report_contact')
      .values({
        report_id,
        other_player_id: contact.other_player_id,
        x: contact.coordinates.x,
        y: contact.coordinates.y,
        kind: contact.kind,
        faction_code: contact.faction_code,
      })
      .execute()
  }

  async getContactReport(report_id: string): Promise<ReportContact | null> {
    const row = await this.db
      .selectFrom('report_contact')
      .selectAll()
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    return {
      other_player_id: row.other_player_id,
      coordinates: {
        x: row.x,
        y: row.y,
      },
      kind: row.kind as ReportContact['kind'],
      faction_code: row.faction_code as FactionCode,
    }
  }
}
