import { Factory } from '#adapter/factory'
import { serverBuildId } from '#adapter/build-id'
import { runCommand } from '#command/run'
import {
  BUG_REPORT_DAILY_LIMIT,
  BUG_REPORT_HOURLY_LIMIT
} from '#core/bug-report/constant'
import { BugReportEntity } from '#core/bug-report/entity'
import { BugReportError } from '#core/bug-report/error'
import { BugReportService } from '#core/bug-report/service'
import { BugReportLocation } from '#core/bug-report/value'
import { RequestError } from '@eoneom/api-client'
import { id } from '#shared/identification'
import { now } from '#shared/time'

interface CreateBugReportParams {
  player_id: string
  description: unknown
  context: unknown
}

/**
 * 5 reports per hour, then 20 per day, per player (in-memory limiter of slice 032). The hourly window is checked first,
 * so a refusal by the hourly limit never uses the daily budget.
 */
const assertBugReportRateLimit = (player_id: string): void => {
  const limiter = Factory.getRateLimiter()
  if (!limiter.tryConsume({
    key: `${player_id}:bug-report:hour`,
    ...BUG_REPORT_HOURLY_LIMIT
  })) {
    throw new Error(RequestError.RATE_LIMITED)
  }
  if (!limiter.tryConsume({
    key: `${player_id}:bug-report:day`,
    ...BUG_REPORT_DAILY_LIMIT
  })) {
    throw new Error(RequestError.RATE_LIMITED)
  }
}

/** The reporter's city or outpost shown by the reported page; `null` for another page or someone else's location. */
const findLocation = async ({
  player_id,
  page
}: {
  player_id: string
  page: string
}): Promise<BugReportLocation | null> => {
  const target = BugReportService.locationOfPage(page)
  if (!target) {
    return null
  }
  const repository = Factory.getRepository()
  try {
    if (target.kind === 'city') {
      const city = await repository.city.get(target.id)
      if (city.player_id !== player_id) {
        return null
      }
      const cell = await repository.cell.getById(city.cell_id)
      return {
        kind: 'city',
        id: city.id,
        name: city.name,
        coordinates: cell.coordinates,
      }
    }
    const outpost = await repository.outpost.getById(target.id)
    if (outpost.player_id !== player_id) {
      return null
    }
    const cell = await repository.cell.getById(outpost.cell_id)
    return {
      kind: 'outpost',
      id: outpost.id,
      type: outpost.type,
      coordinates: cell.coordinates,
    }
  } catch {
    // A location that no longer exists does not block the report.
    return null
  }
}

/** Stores a player's bug report with its technical context (slice 063 §3). */
export async function createBugReport({
  player_id,
  description,
  context
}: CreateBugReportParams): Promise<{ id: string }> {
  const normalized_description = BugReportService.normalizeDescription(description)
  const player = await Factory.getRepository().player.get(player_id)
  if (player.system_controlled) {
    throw new Error(BugReportError.SYSTEM_PLAYER)
  }
  assertBugReportRateLimit(player_id)

  const client_context = BugReportService.sanitizeClientContext(context)
  const location = await findLocation({
    player_id,
    page: client_context.page ?? ''
  })
  const report = BugReportEntity.create({
    id: id(),
    player_id,
    description: normalized_description,
    context: BugReportService.withServerContext(client_context, {
      location,
      server_version: serverBuildId(),
    }),
    status: 'open',
    outcome: null,
    note: null,
    closed_by: null,
    closed_at: null,
    created_at: now(),
  })

  await runCommand('bug-report:create', async () => {
    await Factory.getRepository().bug_report.create(report)
  })
  return { id: report.id }
}
