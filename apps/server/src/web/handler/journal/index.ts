import {
  NextFunction, Request, Response
} from 'express'
import {
  JournalFragmentResponse,
  JournalResponse,
} from '@eoneom/api-client/src/endpoints/journal/shared'
import {
  getJournalOverview,
  readJournalFragment,
} from '#app/query/journal/overview'
import { now } from '#shared/time'
import { getPlayerIdFromContext } from '#web/helpers'

/** `GET /journal` (slice 049). */
export const journalOverviewHandler = async (
  _req: Request,
  res: Response<JournalResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await getJournalOverview({ player_id }),
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /journal/fragment/:fragment_id` (slice 049): reads and marks read an owned fragment. */
export const journalFragmentHandler = async (
  req: Request,
  res: Response<JournalFragmentResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await readJournalFragment({
        player_id,
        fragment_id: String(req.params.fragment_id ?? ''),
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}
