import { getDatabase } from '#adapter/database/context'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type { DB } from '#adapter/database/types'
import type { ResourceRouteRepository } from '#app/port/repository/resource-route'
import type { CarrierReservation } from '#core/exchange/type'
import type {
  ResourceRoute,
  RouteCargo,
  RouteCarrier,
  RouteEndpoint,
  RouteEndpointKind,
  RouteLogEntry,
  RoutePauseReason,
  RouteRule,
  RouteSkipDetail,
  RouteSkipReason,
  RouteState,
  RouteTripDetail,
} from '#core/route/type'
import type { TroopCode } from '#core/troop/constant/code'
import {
  type Kysely,
  type Selectable,
  sql,
} from 'kysely'

const toRoute = (row: Selectable<DB['route']>, carriers: RouteCarrier[]): ResourceRoute => ({
  id: row.id,
  player_id: row.player_id,
  name: row.name,
  origin: {
    kind: row.origin_kind as RouteEndpointKind,
    id: row.origin_id,
  },
  destination: {
    kind: row.destination_kind as RouteEndpointKind,
    id: row.destination_id,
  },
  carriers,
  cargo: row.cargo_json as unknown as RouteCargo,
  rule: row.rule_json as unknown as RouteRule,
  state: row.state as RouteState,
  pause_reason: row.pause_reason as RoutePauseReason | null,
  last_departure_at: fromTimestamp(row.last_departure_at),
  on_trip: row.on_trip,
  created_at: fromTimestampRequired(row.created_at),
})

const routeValues = (route: ResourceRoute) => ({
  player_id: route.player_id,
  name: route.name,
  origin_kind: route.origin.kind,
  origin_id: route.origin.id,
  destination_kind: route.destination.kind,
  destination_id: route.destination.id,
  cargo_json: JSON.stringify(route.cargo),
  rule_json: JSON.stringify(route.rule),
  state: route.state,
  pause_reason: route.pause_reason,
  last_departure_at: toTimestamp(route.last_departure_at),
  on_trip: route.on_trip,
})

const toLogEntry = (row: Selectable<DB['route_log']>): RouteLogEntry => row.kind === 'skip'
  ? {
    id: row.id,
    route_id: row.route_id,
    at: fromTimestampRequired(row.at),
    kind: 'skip',
    detail: row.detail_json as unknown as RouteSkipDetail,
  }
  : {
    id: row.id,
    route_id: row.route_id,
    at: fromTimestampRequired(row.at),
    kind: 'trip',
    detail: row.detail_json as unknown as RouteTripDetail,
  }

export class PostgresResourceRouteRepository implements ResourceRouteRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  private async withCarriers(rows: Selectable<DB['route']>[]): Promise<ResourceRoute[]> {
    if (rows.length === 0) {
      return []
    }
    const carrier_rows = await this.db
      .selectFrom('route_carrier')
      .selectAll()
      .where('route_id', 'in', rows.map(row => row.id))
      .orderBy('troop_code')
      .execute()
    return rows.map(row => toRoute(row, carrier_rows
      .filter(carrier => carrier.route_id === row.id)
      .map(carrier => ({
        code: carrier.troop_code as TroopCode,
        count: carrier.count,
      }))))
  }

  private async saveCarriers(route: ResourceRoute): Promise<void> {
    await this.db.deleteFrom('route_carrier').where('route_id', '=', route.id).execute()
    const carriers = route.carriers.filter(carrier => carrier.count > 0)
    if (carriers.length === 0) {
      return
    }
    await this.db
      .insertInto('route_carrier')
      .values(carriers.map(carrier => ({
        route_id: route.id,
        troop_code: carrier.code,
        count: carrier.count,
      })))
      .execute()
  }

  async create(route: ResourceRoute): Promise<void> {
    await this.db
      .insertInto('route')
      .values({
        id: route.id,
        ...routeValues(route),
        created_at: toTimestampRequired(route.created_at),
      })
      .execute()
    await this.saveCarriers(route)
  }

  async save(route: ResourceRoute): Promise<void> {
    await this.db
      .updateTable('route')
      .set(routeValues(route))
      .where('id', '=', route.id)
      .execute()
    await this.saveCarriers(route)
  }

  async delete(route_id: string): Promise<void> {
    await this.db.deleteFrom('route').where('id', '=', route_id).execute()
  }

  async findById(route_id: string): Promise<ResourceRoute | null> {
    const row = await this.db.selectFrom('route').selectAll().where('id', '=', route_id).executeTakeFirst()
    if (!row) {
      return null
    }
    const [ route ] = await this.withCarriers([ row ])
    return route
  }

  async listByPlayer(player_id: string): Promise<ResourceRoute[]> {
    const rows = await this.db
      .selectFrom('route')
      .selectAll()
      .where('player_id', '=', player_id)
      .orderBy('created_at')
      .orderBy('id')
      .execute()
    return this.withCarriers(rows)
  }

  async listActive(): Promise<ResourceRoute[]> {
    const rows = await this.db
      .selectFrom('route')
      .selectAll()
      .where('state', '=', 'active')
      .orderBy('created_at')
      .orderBy('id')
      .execute()
    return this.withCarriers(rows)
  }

  async listByOrigin(endpoint: RouteEndpoint): Promise<ResourceRoute[]> {
    const rows = await this.db
      .selectFrom('route')
      .selectAll()
      .where('origin_kind', '=', endpoint.kind)
      .where('origin_id', '=', endpoint.id)
      .orderBy('created_at')
      .orderBy('id')
      .execute()
    return this.withCarriers(rows)
  }

  async listByDestination(endpoint: RouteEndpoint): Promise<ResourceRoute[]> {
    const rows = await this.db
      .selectFrom('route')
      .selectAll()
      .where('destination_kind', '=', endpoint.kind)
      .where('destination_id', '=', endpoint.id)
      .orderBy('created_at')
      .orderBy('id')
      .execute()
    return this.withCarriers(rows)
  }

  async listToCityOwners({
    player_ids,
    owner_ids,
  }: {
    player_ids: string[]
    owner_ids: string[]
  }): Promise<ResourceRoute[]> {
    if (player_ids.length === 0 || owner_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('route')
      .innerJoin('city', 'city.id', 'route.destination_id')
      .selectAll('route')
      .where('route.destination_kind', '=', 'city')
      .where('route.player_id', 'in', player_ids)
      .where('city.player_id', 'in', owner_ids)
      .whereRef('city.player_id', '!=', 'route.player_id')
      .orderBy('route.created_at')
      .orderBy('route.id')
      .execute()
    return this.withCarriers(rows)
  }

  async listLeavingCell({
    cell_id,
    player_id,
  }: {
    cell_id: string
    player_id: string
  }): Promise<ResourceRoute[]> {
    const rows = await this.db
      .selectFrom('route')
      .leftJoin('city', join => join
        .onRef('city.id', '=', 'route.origin_id')
        .on('route.origin_kind', '=', 'city'))
      .leftJoin('outpost', join => join
        .onRef('outpost.id', '=', 'route.origin_id')
        .on('route.origin_kind', '=', 'outpost'))
      .selectAll('route')
      .where('route.player_id', '=', player_id)
      .where(eb => eb.or([
        eb('city.cell_id', '=', cell_id),
        eb('outpost.cell_id', '=', cell_id),
      ]))
      .orderBy('route.created_at')
      .orderBy('route.id')
      .execute()
    return this.withCarriers(rows)
  }

  async repointEndpoint({
    from,
    to,
  }: {
    from: RouteEndpoint
    to: RouteEndpoint
  }): Promise<void> {
    await this.db
      .updateTable('route')
      .set({
        origin_kind: to.kind,
        origin_id: to.id,
      })
      .where('origin_kind', '=', from.kind)
      .where('origin_id', '=', from.id)
      .execute()
    await this.db
      .updateTable('route')
      .set({
        destination_kind: to.kind,
        destination_id: to.id,
      })
      .where('destination_kind', '=', from.kind)
      .where('destination_id', '=', from.id)
      .execute()
  }

  async listReservedInCell({
    cell_id,
    player_id,
    except_route_id = null,
  }: {
    cell_id: string
    player_id: string
    except_route_id?: string | null
  }): Promise<CarrierReservation[]> {
    let query = this.db
      .selectFrom('route_carrier')
      .innerJoin('route', 'route.id', 'route_carrier.route_id')
      .leftJoin('city', join => join
        .onRef('city.id', '=', 'route.origin_id')
        .on('route.origin_kind', '=', 'city'))
      .leftJoin('outpost', join => join
        .onRef('outpost.id', '=', 'route.origin_id')
        .on('route.origin_kind', '=', 'outpost'))
      .select(({ fn }) => [
        'route_carrier.troop_code',
        fn.sum<number>('route_carrier.count').as('count'),
      ])
      .where('route.player_id', '=', player_id)
      .where('route.on_trip', '=', false)
      .where(eb => eb.or([
        eb('city.cell_id', '=', cell_id),
        eb('outpost.cell_id', '=', cell_id),
      ]))
    if (except_route_id) {
      query = query.where('route.id', '!=', except_route_id)
    }
    const rows = await query.groupBy('route_carrier.troop_code').execute()
    return rows.map(row => ({
      troop_code: row.troop_code as TroopCode,
      count: Number(row.count),
    }))
  }

  async hasMovement(route_id: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('movement')
      .select('id')
      .where('route_id', '=', route_id)
      .limit(1)
      .executeTakeFirst()
    return Boolean(row)
  }

  async hasBattleInProgress(cell_id: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('battle')
      .select('id')
      .where('cell_id', '=', cell_id)
      .where('status', '=', 'in_progress')
      .limit(1)
      .executeTakeFirst()
    return Boolean(row)
  }

  async listLog({
    route_ids,
    limit,
  }: {
    route_ids: string[]
    limit: number
  }): Promise<RouteLogEntry[]> {
    if (route_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('route_log')
      .selectAll()
      .select(sql<number>`row_number() over (partition by route_id order by at desc, id desc)`.as('rank'))
      .where('route_id', 'in', route_ids)
      .orderBy('at', 'desc')
      .orderBy('id', 'desc')
      .execute()
    return rows.filter(row => Number(row.rank) <= limit).map(toLogEntry)
  }

  private async trimLog(route_id: string, keep: number): Promise<void> {
    await sql`
      DELETE FROM route_log
      WHERE route_id = ${route_id}
        AND id NOT IN (
          SELECT id FROM route_log WHERE route_id = ${route_id} ORDER BY at DESC, id DESC LIMIT ${keep}
        )
    `.execute(this.db)
  }

  async addTrip({
    route_id,
    at,
    detail,
    keep,
  }: {
    route_id: string
    at: number
    detail: RouteTripDetail
    keep: number
  }): Promise<void> {
    await this.db
      .insertInto('route_log')
      .values({
        route_id,
        at: toTimestampRequired(at),
        kind: 'trip',
        detail_json: JSON.stringify(detail),
      })
      .execute()
    await this.trimLog(route_id, keep)
  }

  async completeTrip({
    route_id,
    movement_id,
    detail,
  }: {
    route_id: string
    movement_id: string
    detail: Pick<RouteTripDetail, 'delivered' | 'outcome' | 'arrived_at'>
  }): Promise<void> {
    await this.db
      .updateTable('route_log')
      .set({ detail_json: sql`detail_json || ${JSON.stringify(detail)}::jsonb` })
      .where('route_id', '=', route_id)
      .where('kind', '=', 'trip')
      .where(sql`detail_json->>'movement_id'`, '=', movement_id)
      .execute()
  }

  async addSkip({
    route_id,
    at,
    reason,
    keep,
  }: {
    route_id: string
    at: number
    reason: RouteSkipReason
    keep: number
  }): Promise<void> {
    const latest = await this.db
      .selectFrom('route_log')
      .selectAll()
      .where('route_id', '=', route_id)
      .orderBy('at', 'desc')
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirst()
    const previous = latest?.kind === 'skip' ? latest.detail_json as unknown as RouteSkipDetail : null
    if (latest && previous?.reason === reason) {
      await this.db
        .updateTable('route_log')
        .set({
          at: toTimestampRequired(at),
          detail_json: JSON.stringify({
            reason,
            count: previous.count + 1,
          } satisfies RouteSkipDetail),
        })
        .where('id', '=', latest.id)
        .execute()
      return
    }
    await this.db
      .insertInto('route_log')
      .values({
        route_id,
        at: toTimestampRequired(at),
        kind: 'skip',
        detail_json: JSON.stringify({
          reason,
          count: 1,
        } satisfies RouteSkipDetail),
      })
      .execute()
    await this.trimLog(route_id, keep)
  }

  async setPaused({
    route_ids,
    reason,
  }: {
    route_ids: string[]
    reason: RoutePauseReason
  }): Promise<void> {
    if (route_ids.length === 0) {
      return
    }
    await this.db
      .updateTable('route')
      .set({
        state: 'paused',
        pause_reason: reason,
      })
      .where('id', 'in', route_ids)
      .execute()
  }

  async listRefusals(player_id: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom('alliance_route_refusal')
      .select('refused_player_id')
      .where('player_id', '=', player_id)
      .orderBy('refused_player_id')
      .execute()
    return rows.map(row => row.refused_player_id)
  }

  async setRefusals({
    player_id,
    refused_player_ids,
  }: {
    player_id: string
    refused_player_ids: string[]
  }): Promise<void> {
    await this.db.deleteFrom('alliance_route_refusal').where('player_id', '=', player_id).execute()
    if (refused_player_ids.length === 0) {
      return
    }
    await this.db
      .insertInto('alliance_route_refusal')
      .values(refused_player_ids.map(refused_player_id => ({
        player_id,
        refused_player_id,
      })))
      .execute()
  }

  async isRefused({
    player_id,
    refused_player_id,
  }: {
    player_id: string
    refused_player_id: string
  }): Promise<boolean> {
    const row = await this.db
      .selectFrom('alliance_route_refusal')
      .select('player_id')
      .where('player_id', '=', player_id)
      .where('refused_player_id', '=', refused_player_id)
      .executeTakeFirst()
    return Boolean(row)
  }

  async createDeliveryMetadata({
    report_id,
    sender_player_id,
    route_name,
  }: {
    report_id: string
    sender_player_id: string
    route_name: string
  }): Promise<void> {
    await this.db
      .insertInto('report_delivery')
      .values({
        report_id,
        sender_player_id,
        route_name,
      })
      .execute()
  }

  async getDeliveryMetadata(report_id: string): Promise<{ sender_player_id: string, route_name: string } | null> {
    const row = await this.db
      .selectFrom('report_delivery')
      .select([
        'sender_player_id',
        'route_name',
      ])
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row ?? null
  }
}
