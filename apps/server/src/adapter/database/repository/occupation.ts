import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type {
  OccupationMapMark,
  OccupationRepository,
  SettlementOccupationState,
  SettlementRef,
} from '#app/port/repository/occupation'
import type { MilitiaState } from '#core/city/militia'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type {
  OccupationEndReason,
  OccupationLocationKind,
  OccupationPolicy,
  TributeStock,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import type {
  ReportOccupationMetadata,
  ReportOccupationSabotageMetadata,
} from '#core/occupation/report'
import { OutpostType } from '#core/outpost/constant/type'
import type { TroopCode } from '#core/troop/constant/code'
import {
  type Kysely,
  type Selectable,
  sql,
} from 'kysely'

const toOccupation = (row: Selectable<DB['occupation']>): Occupation => ({
  id: row.id,
  location_kind: row.location_kind as OccupationLocationKind,
  location_id: row.location_id,
  cell_id: row.cell_id,
  coordinates: {
    x: row.x,
    y: row.y,
  },
  owner_player_id: row.owner_player_id,
  occupier_player_id: row.occupier_player_id,
  started_at: fromTimestampRequired(row.started_at),
  resistance: Number(row.resistance),
  resistance_at: fromTimestampRequired(row.resistance_at),
  policy: row.policy as OccupationPolicy,
  combat_strategy: row.combat_strategy as CombatStrategy,
  tribute: {
    plastic: Number(row.tribute_plastic),
    mushroom: Number(row.tribute_mushroom),
    plasma: Number(row.tribute_plasma),
    water: Number(row.tribute_water),
  },
  sabotage_carry: Number(row.sabotage_carry),
  sabotage_pending: (row.sabotage_pending_json ?? {}) as Partial<Record<TroopCode, number>>,
  sabotage_reported_at: fromTimestampRequired(row.sabotage_reported_at),
  sabotage_reported_resistance: Number(row.sabotage_reported_resistance),
  revolt_cooldown_until: fromTimestamp(row.revolt_cooldown_until),
  tribute_hauled: Number(row.tribute_hauled),
  start_battle_id: row.start_battle_id,
  ended_at: fromTimestamp(row.ended_at),
  end_reason: row.end_reason as OccupationEndReason | null,
})

export class PostgresOccupationRepository implements OccupationRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async findById(id: string): Promise<Occupation | null> {
    const row = await this.db.selectFrom('occupation').selectAll().where('id', '=', id).executeTakeFirst()
    return row ? toOccupation(row) : null
  }

  async findByIdForUpdate(id: string): Promise<Occupation | null> {
    const row = await this.db.selectFrom('occupation').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
    return row ? toOccupation(row) : null
  }

  async findOpenAt({
    kind,
    id,
  }: SettlementRef): Promise<Occupation | null> {
    const row = await this.db
      .selectFrom('occupation')
      .selectAll()
      .where('location_kind', '=', kind)
      .where('location_id', '=', id)
      .where('ended_at', 'is', null)
      .executeTakeFirst()
    return row ? toOccupation(row) : null
  }

  async findOpenOnCell(cell_id: string): Promise<Occupation | null> {
    const row = await this.db
      .selectFrom('occupation')
      .selectAll()
      .where('cell_id', '=', cell_id)
      .where('ended_at', 'is', null)
      .executeTakeFirst()
    return row ? toOccupation(row) : null
  }

  async listOpen(): Promise<Occupation[]> {
    const rows = await this.db.selectFrom('occupation').selectAll().where('ended_at', 'is', null).orderBy('started_at').execute()
    return rows.map(toOccupation)
  }

  async listOpenByOccupiers(player_ids: string[]): Promise<Occupation[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('occupation')
      .selectAll()
      .where('occupier_player_id', 'in', player_ids)
      .where('ended_at', 'is', null)
      .orderBy('started_at')
      .execute()
    return rows.map(toOccupation)
  }

  async listOpenByOwner(player_id: string): Promise<Occupation[]> {
    const rows = await this.db
      .selectFrom('occupation')
      .selectAll()
      .where('owner_player_id', '=', player_id)
      .where('ended_at', 'is', null)
      .orderBy('started_at')
      .execute()
    return rows.map(toOccupation)
  }

  async listOpenByOwners(player_ids: string[]): Promise<Occupation[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('occupation')
      .selectAll()
      .where('owner_player_id', 'in', player_ids)
      .where('ended_at', 'is', null)
      .orderBy('started_at')
      .execute()
    return rows.map(toOccupation)
  }

  async listOpenAt(places: SettlementRef[]): Promise<Occupation[]> {
    if (places.length === 0) {
      return []
    }
    // City and outpost ids are uuids: the id alone picks the place; the kind is checked on the rows.
    const wanted = new Set(places.map(place => `${place.kind}:${place.id}`))
    const rows = await this.db
      .selectFrom('occupation')
      .selectAll()
      .where('location_id', 'in', places.map(place => place.id))
      .where('ended_at', 'is', null)
      .execute()
    return rows.map(toOccupation).filter(occupation => wanted.has(`${occupation.location_kind}:${occupation.location_id}`))
  }

  async saveTributes(rows: { id: string, tribute: TributeStock }[]): Promise<void> {
    if (rows.length === 0) {
      return
    }
    const values = sql.join(rows.map(row => sql`(${row.id}::uuid, ${row.tribute.plastic}::double precision, ${row.tribute.mushroom}::double precision, ${row.tribute.plasma}::double precision, ${row.tribute.water}::double precision)`))
    await sql`update occupation set
      tribute_plastic = collected.plastic,
      tribute_mushroom = collected.mushroom,
      tribute_plasma = collected.plasma,
      tribute_water = collected.water
    from (values ${values}) as collected (id, plastic, mushroom, plasma, water)
    where occupation.id = collected.id`.execute(this.db)
  }

  async save(occupation: Occupation): Promise<void> {
    const values = {
      id: occupation.id,
      location_kind: occupation.location_kind,
      location_id: occupation.location_id,
      cell_id: occupation.cell_id,
      x: occupation.coordinates.x,
      y: occupation.coordinates.y,
      owner_player_id: occupation.owner_player_id,
      occupier_player_id: occupation.occupier_player_id,
      started_at: toTimestampRequired(occupation.started_at),
      resistance: occupation.resistance,
      resistance_at: toTimestampRequired(occupation.resistance_at),
      policy: occupation.policy,
      combat_strategy: occupation.combat_strategy,
      tribute_plastic: occupation.tribute.plastic,
      tribute_mushroom: occupation.tribute.mushroom,
      tribute_plasma: occupation.tribute.plasma,
      tribute_water: occupation.tribute.water,
      tribute_hauled: occupation.tribute_hauled,
      sabotage_carry: occupation.sabotage_carry,
      sabotage_pending_json: JSON.stringify(occupation.sabotage_pending),
      sabotage_reported_at: toTimestampRequired(occupation.sabotage_reported_at),
      sabotage_reported_resistance: occupation.sabotage_reported_resistance,
      revolt_cooldown_until: toTimestamp(occupation.revolt_cooldown_until),
      start_battle_id: occupation.start_battle_id,
      ended_at: toTimestamp(occupation.ended_at),
      end_reason: occupation.end_reason,
    }
    const { id: _id, ...updates } = values
    await this.db
      .insertInto('occupation')
      .values(values)
      .onConflict(oc => oc.column('id').doUpdateSet(updates))
      .execute()
  }

  async listMapMarks({
    places,
    at,
  }: { places: SettlementRef[], at: number }): Promise<OccupationMapMark[]> {
    const city_ids = places.filter(place => place.kind === 'city').map(place => place.id)
    const outpost_ids = places.filter(place => place.kind === 'outpost').map(place => place.id)
    const ids = [ ...city_ids, ...outpost_ids ]
    if (ids.length === 0) {
      return []
    }
    const after = toTimestampRequired(at)
    const [
      open,
      cities,
      outposts,
    ] = await Promise.all([
      this.db.selectFrom('occupation')
        .select([ 'location_kind', 'location_id', 'occupier_player_id' ])
        .where('location_id', 'in', ids)
        .where('ended_at', 'is', null)
        .execute(),
      city_ids.length > 0
        ? this.db.selectFrom('city').select([ 'id', 'occupation_immune_until' ])
          .where('id', 'in', city_ids)
          .where('occupation_immune_until', '>', after)
          .execute()
        : Promise.resolve([]),
      outpost_ids.length > 0
        ? this.db.selectFrom('outpost').select([ 'id', 'occupation_immune_until' ])
          .where('id', 'in', outpost_ids)
          .where('occupation_immune_until', '>', after)
          .execute()
        : Promise.resolve([]),
    ])
    const marks = new Map<string, OccupationMapMark>()
    const markOf = (kind: OccupationLocationKind, id: string): OccupationMapMark => {
      const key = `${kind}:${id}`
      const mark = marks.get(key) ?? { kind, id, occupier_player_id: null, immune_until: null }
      marks.set(key, mark)
      return mark
    }
    for (const row of open) {
      markOf(row.location_kind as OccupationLocationKind, row.location_id).occupier_player_id = row.occupier_player_id
    }
    for (const row of cities) {
      markOf('city', row.id).immune_until = fromTimestamp(row.occupation_immune_until)
    }
    for (const row of outposts) {
      markOf('outpost', row.id).immune_until = fromTimestamp(row.occupation_immune_until)
    }
    return [ ...marks.values() ]
  }

  async getSettlementState({
    kind,
    id,
  }: SettlementRef): Promise<SettlementOccupationState> {
    const row = kind === 'city'
      ? await this.db.selectFrom('city').select([
        'militia_count',
        'militia_updated_at',
        'occupation_immune_until',
      ]).where('id', '=', id).executeTakeFirst()
      : await this.db.selectFrom('outpost').select([
        'militia_count',
        'militia_updated_at',
        'occupation_immune_until',
      ]).where('id', '=', id).executeTakeFirst()
    return {
      militia: {
        count: row?.militia_count ?? 0,
        updated_at: row ? fromTimestamp(row.militia_updated_at) : null,
      },
      immune_until: row ? fromTimestamp(row.occupation_immune_until) : null,
    }
  }

  async saveMilitia({
    kind,
    id,
    state,
  }: SettlementRef & { state: MilitiaState }): Promise<void> {
    const values = {
      militia_count: Math.max(0, Math.floor(state.count)),
      militia_updated_at: toTimestamp(state.updated_at),
    }
    if (kind === 'city') {
      await this.db.updateTable('city').set(values).where('id', '=', id).execute()
    } else {
      await this.db.updateTable('outpost').set(values).where('id', '=', id).execute()
    }
  }

  async setImmuneUntil({
    kind,
    id,
    until,
  }: SettlementRef & { until: number | null }): Promise<void> {
    const values = { occupation_immune_until: toTimestamp(until) }
    if (kind === 'city') {
      await this.db.updateTable('city').set(values).where('id', '=', id).execute()
    } else {
      await this.db.updateTable('outpost').set(values).where('id', '=', id).execute()
    }
  }

  async listSettlementsForMilitia(): Promise<SettlementRef[]> {
    const [
      cities,
      outposts,
    ] = await Promise.all([
      this.db.selectFrom('city').select('id').execute(),
      this.db.selectFrom('outpost').select('id').where('type', '=', OutpostType.PERMANENT).execute(),
    ])
    return [
      ...cities.map(row => ({
        kind: 'city' as const,
        id: row.id,
      })),
      ...outposts.map(row => ({
        kind: 'outpost' as const,
        id: row.id,
      })),
    ]
  }

  async saveReport({
    report_id,
    metadata,
  }: { report_id: string, metadata: ReportOccupationMetadata }): Promise<void> {
    await this.db
      .insertInto('report_occupation')
      .values({
        report_id,
        occupation_id: metadata.occupation_id,
        metadata_json: JSON.stringify(metadata),
      })
      .execute()
  }

  async getReport(report_id: string): Promise<ReportOccupationMetadata | null> {
    const row = await this.db.selectFrom('report_occupation').select('metadata_json').where('report_id', '=', report_id).executeTakeFirst()
    return row ? row.metadata_json as unknown as ReportOccupationMetadata : null
  }

  async saveSabotageReport({
    report_id,
    metadata,
  }: { report_id: string, metadata: ReportOccupationSabotageMetadata }): Promise<void> {
    await this.db
      .insertInto('report_occupation_sabotage')
      .values({
        report_id,
        occupation_id: metadata.occupation_id,
        metadata_json: JSON.stringify(metadata),
      })
      .execute()
  }

  async getSabotageReport(report_id: string): Promise<ReportOccupationSabotageMetadata | null> {
    const row = await this.db.selectFrom('report_occupation_sabotage').select('metadata_json').where('report_id', '=', report_id).executeTakeFirst()
    return row ? row.metadata_json as unknown as ReportOccupationSabotageMetadata : null
  }
}
