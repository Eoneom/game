import type {
  ReportTerraformMetadata,
  TerraformProject,
  TerraformWork,
} from '#core/terraform/type'

/** Running city projects, outpost improvement orders and `terraform` report metadata (slice 060). */
export interface TerraformRepository {
  findProjectByCity(city_id: string): Promise<TerraformProject | null>
  findProject(project_id: string): Promise<TerraformProject | null>
  createProject(project: TerraformProject): Promise<void>
  deleteProject(project_id: string): Promise<void>

  findWorkByOutpost(outpost_id: string): Promise<TerraformWork | null>
  findWork(work_id: string): Promise<TerraformWork | null>
  findWorkByMovement(movement_id: string): Promise<TerraformWork | null>
  /** Every order of a player's outposts (the outpost dashboards and the source city view). */
  listWorksByPlayer(player_id: string): Promise<TerraformWork[]>
  createWork(work: TerraformWork): Promise<void>
  saveWork(work: TerraformWork): Promise<void>
  deleteWork(work_id: string): Promise<void>

  createReportMetadata(args: { report_id: string, metadata: ReportTerraformMetadata }): Promise<void>
  getReportMetadata(report_id: string): Promise<ReportTerraformMetadata | null>
}
