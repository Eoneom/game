import {
  Request,
  Response
} from 'express'
import { Factory } from '#adapter/factory'

export type HealthReadyResponse = {
  status: 'ok' | 'nok'
  checks: {
    database: boolean
    job_queue: boolean
  }
}

const CHECK_TIMEOUT_MS = 3_000

const withTimeout = async (check: () => Promise<boolean>): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      check(),
      new Promise<boolean>(resolve => {
        timer = setTimeout(() => resolve(false), CHECK_TIMEOUT_MS)
      }),
    ])
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Readiness (slice 062): 200 when the database answers and the job queue is started, 503 otherwise. Liveness stays
 * `GET /api/v1/health` (slice 001).
 */
export const healthReadyHandler = async (
  _req: Request,
  res: Response<HealthReadyResponse>
) => {
  const [
    database,
    job_queue 
  ] = await Promise.all([
    withTimeout(async () => {
      await Factory.getRepository().ping()
      return true
    }),
    withTimeout(() => Factory.getJobQueue().isReady()),
  ])
  const ready = database && job_queue
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ok' : 'nok',
    checks: {
      database,
      job_queue
    }
  })
}
