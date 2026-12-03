import {
  NextFunction, Request, Response
} from 'express'
import {
  OnboardingResponse,
  OnboardingSeenResponse,
  OnboardingTutorialResponse,
} from '@eoneom/api-client/src/endpoints/onboarding/shared'
import { markDockEntrySeen } from '#app/command/onboarding/seen'
import { closeTutorial } from '#app/command/onboarding/tutorial'
import { getOnboardingOverview } from '#app/query/onboarding/overview'
import { now } from '#shared/time'
import { getPlayerIdFromContext } from '#web/helpers'

/** `GET /player/onboarding` (slice 066): stores new reveals, answers the player, the tutorial and the revealed entries. */
export const onboardingOverviewHandler = async (
  _req: Request,
  res: Response<OnboardingResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await getOnboardingOverview({
        player_id,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /player/onboarding/seen` (slice 066): an entry's screen was opened. Idempotent. */
export const onboardingSeenHandler = async (
  req: Request,
  res: Response<OnboardingSeenResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await markDockEntrySeen({
        player_id,
        entry: req.body?.entry,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /player/onboarding/tutorial` (slice 066): closes a pending tutorial. Idempotent. */
export const onboardingTutorialHandler = async (
  req: Request,
  res: Response<OnboardingTutorialResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await closeTutorial({
        player_id,
        outcome: req.body?.outcome,
        step: req.body?.step,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}
