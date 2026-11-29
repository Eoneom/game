import type { JobQueueContext } from '#adapter/job-queue/context'
import type { TerraformJobData } from '#app/port/job-queue'

/** Slice 060: the end of a city project and of an outpost work; each job re-reads its row and is idempotent. */
export const TERRAFORM_JOB_QUEUES: Record<TerraformJobData['kind'], string> = {
  'project-finish': 'terraform.project-finish',
  'work-finish': 'terraform.work-finish',
}

const rowId = (data: TerraformJobData): string => data.kind === 'project-finish' ? data.project_id : data.work_id

export const scheduleTerraformJob = async (
  ctx: JobQueueContext,
  {
    execute_at,
    ...data
  }: TerraformJobData & { execute_at: number }
): Promise<string | null> => {
  ctx.logger.info('schedule terraform job', {
    ...data,
    execute_at,
  })
  return ctx.boss.send(TERRAFORM_JOB_QUEUES[data.kind], data, {
    startAfter: new Date(execute_at),
    singletonKey: `${rowId(data as TerraformJobData)}:${execute_at}`,
  })
}
