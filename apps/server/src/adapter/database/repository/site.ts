import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import { SiteRepository } from '#app/port/repository/site'
import type { SiteTier } from '#core/site/constant/rules'
import type { SiteKind } from '#core/site/constant/type'
import type { Site } from '#core/site/type'
import type {
  ChainId,
  RelicCode,
} from '#core/journal/constant/arc'
import {
  ExpressionBuilder,
  Kysely,
  Selectable,
  sql,
} from 'kysely'

const toSite = (row: Selectable<DB['site']>): Site => ({
  id: row.id,
  kind: row.kind as SiteKind,
  type: row.type as Site['type'],
  cell_id: row.cell_id,
  coordinates: {
    x: row.x,
    y: row.y,
  },
  tier: row.tier as SiteTier | null,
  visits_left: row.visits_left,
  owner_player_id: row.owner_player_id,
  chain_id: row.chain_id as ChainId | null,
  chain_step: row.chain_step,
  relic_code: row.relic_code as RelicCode | null,
  world_event_id: row.world_event_id,
  spawned_at: fromTimestampRequired(row.spawned_at),
  expires_at: fromTimestamp(row.expires_at),
  depleted_at: fromTimestamp(row.depleted_at),
  consolation_at: fromTimestamp(row.consolation_at),
})

/** Public rows still active at `at`: not depleted, not expired. */
const activePublic = (eb: ExpressionBuilder<DB, 'site'>, at: number) => eb.and([
  eb('site.kind', '=', 'public'),
  eb('site.depleted_at', 'is', null),
  eb.or([
    eb('site.expires_at', 'is', null),
    eb('site.expires_at', '>', new Date(at)),
  ]),
])

export class PostgresSiteRepository implements SiteRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async create(site: Site): Promise<void> {
    await this.db
      .insertInto('site')
      .values({
        id: site.id,
        kind: site.kind,
        type: site.type,
        cell_id: site.cell_id,
        x: site.coordinates.x,
        y: site.coordinates.y,
        tier: site.tier,
        visits_left: site.visits_left,
        owner_player_id: site.owner_player_id,
        chain_id: site.chain_id,
        chain_step: site.chain_step,
        relic_code: site.relic_code,
        world_event_id: site.world_event_id,
        spawned_at: toTimestampRequired(site.spawned_at),
        expires_at: toTimestamp(site.expires_at),
        depleted_at: toTimestamp(site.depleted_at),
      })
      .execute()
  }

  async getById(id: string): Promise<Site | null> {
    const row = await this.db.selectFrom('site').selectAll().where('id', '=', id).executeTakeFirst()
    return row ? toSite(row) : null
  }

  async getForUpdate(id: string): Promise<Site | null> {
    const row = await this.db.selectFrom('site').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
    return row ? toSite(row) : null
  }

  async listAll(): Promise<Site[]> {
    const rows = await this.db.selectFrom('site').selectAll().execute()
    return rows.map(toSite)
  }

  async listActivePublic({ at }: { at: number }): Promise<Site[]> {
    const rows = await this.db
      .selectFrom('site')
      .selectAll()
      .where(eb => activePublic(eb, at))
      .execute()
    return rows.map(toSite)
  }

  async listVisible({
    player_id,
    at,
  }: { player_id: string, at: number }): Promise<Site[]> {
    const rows = await this.db
      .selectFrom('site')
      .selectAll()
      .where(eb => eb.or([
        activePublic(eb, at),
        eb('site.kind', '=', 'surfacing'),
        eb.and([
          eb('site.kind', 'in', [
            'trace',
            'dig',
          ]),
          eb('site.owner_player_id', '=', player_id),
        ]),
      ]))
      .execute()
    return rows.map(toSite)
  }

  async listOnCell({ cell_id }: { cell_id: string }): Promise<Site[]> {
    const rows = await this.db.selectFrom('site').selectAll().where('cell_id', '=', cell_id).execute()
    return rows.map(toSite)
  }

  async update(site: Site): Promise<void> {
    await this.db
      .updateTable('site')
      .set({
        cell_id: site.cell_id,
        x: site.coordinates.x,
        y: site.coordinates.y,
        visits_left: site.visits_left,
        expires_at: toTimestamp(site.expires_at),
        depleted_at: toTimestamp(site.depleted_at),
        ...(site.consolation_at !== undefined ? { consolation_at: toTimestamp(site.consolation_at) } : {}),
      })
      .where('id', '=', site.id)
      .execute()
  }

  async delete(id: string): Promise<void> {
    await this.db.deleteFrom('site').where('id', '=', id).execute()
  }

  async deleteStalePublic({ before }: { before: number }): Promise<number> {
    const rows = await this.db
      .deleteFrom('site')
      .where('kind', '=', 'public')
      .where(eb => eb.or([
        eb('depleted_at', '<', new Date(before)),
        eb('expires_at', '<', new Date(before)),
      ]))
      .returning('id')
      .execute()
    return rows.length
  }

  async findPrivate({
    player_id,
    chain_id,
  }: { player_id: string, chain_id: string }): Promise<Site | null> {
    const row = await this.db
      .selectFrom('site')
      .selectAll()
      .where('owner_player_id', '=', player_id)
      .where('chain_id', '=', chain_id)
      .where('kind', '<>', 'public')
      .executeTakeFirst()
    return row ? toSite(row) : null
  }

  async hasVisited({
    site_id,
    player_id,
  }: { site_id: string, player_id: string }): Promise<boolean> {
    const row = await this.db
      .selectFrom('site_visit')
      .select('site_id')
      .where('site_id', '=', site_id)
      .where('player_id', '=', player_id)
      .executeTakeFirst()
    return Boolean(row)
  }

  async addVisit({
    site_id,
    player_id,
    at,
  }: { site_id: string, player_id: string, at: number }): Promise<void> {
    await this.db
      .insertInto('site_visit')
      .values({
        site_id,
        player_id,
        visited_at: new Date(at),
      })
      .onConflict(oc => oc.columns([
        'site_id',
        'player_id',
      ]).doNothing())
      .execute()
  }

  async listVisitedSiteIds({
    player_id,
    site_ids,
  }: { player_id: string, site_ids: string[] }): Promise<string[]> {
    if (site_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('site_visit')
      .select('site_id')
      .where('player_id', '=', player_id)
      .where('site_id', 'in', site_ids)
      .execute()
    return rows.map(row => row.site_id)
  }

  async hasVisitedType({
    player_id,
    type,
  }: { player_id: string, type: string }): Promise<boolean> {
    const row = await this.db
      .selectFrom('site_event')
      .select('id')
      .where('player_id', '=', player_id)
      .where(sql<string>`site_snapshot_json->>'type'`, '=', type)
      .where(sql<string>`site_snapshot_json->>'kind'`, '=', 'public')
      .executeTakeFirst()
    return Boolean(row)
  }
}
