import { getDatabase } from '#adapter/database/context'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type { DB } from '#adapter/database/types'
import type { TerraformRepository } from '#app/port/repository/terraform'
import type {
  OutpostTerraformType,
  ReportTerraformMetadata,
  TerraformProject,
  TerraformTier,
  TerraformTrack,
  TerraformWork,
  TerraformWorkStatus,
} from '#core/terraform/type'
import type {
  Kysely,
  Selectable,
} from 'kysely'

const toProject = (row: Selectable<DB['terraform_project']>): TerraformProject => ({
  id: row.id,
  city_id: row.city_id,
  track: row.track as TerraformTrack,
  tier: row.tier as TerraformTier,
  started_at: fromTimestampRequired(row.started_at),
  finish_at: fromTimestampRequired(row.finish_at),
})

const toWork = (row: Selectable<DB['terraform_work']>): TerraformWork => ({
  id: row.id,
  outpost_id: row.outpost_id,
  player_id: row.player_id,
  source_city_id: row.source_city_id,
  type: row.type as OutpostTerraformType,
  tier: row.tier as TerraformTier,
  movement_id: row.movement_id,
  duration_ms: row.duration_ms,
  started_at: fromTimestamp(row.started_at),
  finish_at: fromTimestamp(row.finish_at),
  remaining_ms: row.remaining_ms,
  status: row.status as TerraformWorkStatus,
})

const workValues = (work: TerraformWork) => ({
  outpost_id: work.outpost_id,
  player_id: work.player_id,
  source_city_id: work.source_city_id,
  type: work.type,
  tier: work.tier,
  movement_id: work.movement_id,
  duration_ms: work.duration_ms,
  started_at: toTimestamp(work.started_at),
  finish_at: toTimestamp(work.finish_at),
  remaining_ms: work.remaining_ms,
  status: work.status,
})

export class PostgresTerraformRepository implements TerraformRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async findProjectByCity(city_id: string): Promise<TerraformProject | null> {
    const row = await this.db.selectFrom('terraform_project').selectAll().where('city_id', '=', city_id).executeTakeFirst()
    return row ? toProject(row) : null
  }

  async findProject(project_id: string): Promise<TerraformProject | null> {
    const row = await this.db.selectFrom('terraform_project').selectAll().where('id', '=', project_id).executeTakeFirst()
    return row ? toProject(row) : null
  }

  async createProject(project: TerraformProject): Promise<void> {
    await this.db
      .insertInto('terraform_project')
      .values({
        id: project.id,
        city_id: project.city_id,
        track: project.track,
        tier: project.tier,
        started_at: toTimestampRequired(project.started_at),
        finish_at: toTimestampRequired(project.finish_at),
      })
      .execute()
  }

  async deleteProject(project_id: string): Promise<void> {
    await this.db.deleteFrom('terraform_project').where('id', '=', project_id).execute()
  }

  async findWorkByOutpost(outpost_id: string): Promise<TerraformWork | null> {
    const row = await this.db.selectFrom('terraform_work').selectAll().where('outpost_id', '=', outpost_id).executeTakeFirst()
    return row ? toWork(row) : null
  }

  async findWork(work_id: string): Promise<TerraformWork | null> {
    const row = await this.db.selectFrom('terraform_work').selectAll().where('id', '=', work_id).executeTakeFirst()
    return row ? toWork(row) : null
  }

  async findWorkByMovement(movement_id: string): Promise<TerraformWork | null> {
    const row = await this.db.selectFrom('terraform_work').selectAll().where('movement_id', '=', movement_id).executeTakeFirst()
    return row ? toWork(row) : null
  }

  async listWorksByPlayer(player_id: string): Promise<TerraformWork[]> {
    const rows = await this.db.selectFrom('terraform_work').selectAll().where('player_id', '=', player_id).execute()
    return rows.map(toWork)
  }

  async createWork(work: TerraformWork): Promise<void> {
    await this.db
      .insertInto('terraform_work')
      .values({
        id: work.id,
        ...workValues(work),
      })
      .execute()
  }

  async saveWork(work: TerraformWork): Promise<void> {
    await this.db
      .updateTable('terraform_work')
      .set(workValues(work))
      .where('id', '=', work.id)
      .execute()
  }

  async deleteWork(work_id: string): Promise<void> {
    await this.db.deleteFrom('terraform_work').where('id', '=', work_id).execute()
  }

  async createReportMetadata({
    report_id,
    metadata,
  }: {
    report_id: string
    metadata: ReportTerraformMetadata
  }): Promise<void> {
    await this.db
      .insertInto('report_terraform')
      .values({
        report_id,
        metadata_json: JSON.stringify(metadata),
      })
      .execute()
  }

  async getReportMetadata(report_id: string): Promise<ReportTerraformMetadata | null> {
    const row = await this.db
      .selectFrom('report_terraform')
      .select('metadata_json')
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row ? row.metadata_json as unknown as ReportTerraformMetadata : null
  }
}
