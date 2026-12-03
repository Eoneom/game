import type { OnboardingTutorial } from '@eoneom/api-client/src/endpoints/onboarding/shared'
import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { OnboardingService } from '#core/onboarding/service'

/**
 * `POST /player/onboarding/tutorial` (slice 066 §5.1): closes a `pending` tutorial as completed or skipped, with the
 * step shown and the time. Any later call returns the stored state unchanged (replays never call it).
 */
export async function closeTutorial({
  player_id,
  outcome,
  step,
  at,
}: {
  player_id: string
  outcome: unknown
  step: unknown
  at: number
}): Promise<{ tutorial: OnboardingTutorial }> {
  const input = OnboardingService.assertTutorialClose({
    outcome,
    step,
  })
  return runCommand('onboarding:tutorial', async () => {
    const repository = Factory.getRepository()
    await repository.onboarding.closeTutorial({
      player_id,
      outcome: input.outcome,
      step: input.step,
      at,
    })
    const player = await repository.onboarding.getPlayer(player_id)
    return {
      tutorial: {
        state: player.tutorial_state,
        closed_at: player.tutorial_closed_at,
        closed_step: player.tutorial_closed_step,
      },
    }
  })
}
