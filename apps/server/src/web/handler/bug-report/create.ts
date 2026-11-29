import {
  NextFunction, Request, Response
} from 'express'
import type { BugReportCreateResponse } from '@eoneom/api-client/src/endpoints/bug-report/shared'
import { createBugReport } from '#app/command/bug-report/create'
import { getPlayerIdFromContext } from '#web/helpers'

/** `POST /bug-report` `{ description, context }` (slice 063 §3). */
export const bugReportCreateHandler = async (req: Request, res: Response<BugReportCreateResponse>, next: NextFunction) => {
  try {
    const body = (req.body ?? {}) as { description?: unknown, context?: unknown }
    const { id } = await createBugReport({
      player_id: getPlayerIdFromContext(res),
      description: body.description,
      context: body.context,
    })
    return res.json({
      status: 'ok',
      data: { id },
    })
  } catch (err) {
    next(err)
  }
}
