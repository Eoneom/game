import { AppEvent } from '@eoneom/api-client'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { onboardingKeys } from '#onboarding/hooks'

/**
 * Events that can change a dock condition (slice 066 §2.2): building, research, recruitment and defense finished,
 * movements, reports and letters, world events, alliance and guild membership, exchange fills, Guide progress.
 */
export const ONBOARDING_REFRESH_EVENTS: readonly AppEvent[] = [
  AppEvent.BuildingUpgradeFinished,
  AppEvent.TechnologyResearchFinished,
  AppEvent.TroopRecruitmentUpdated,
  AppEvent.DefenseBuildUpdated,
  AppEvent.TroopMovementFinished,
  AppEvent.BattleFinished,
  AppEvent.ReinforcementArrived,
  AppEvent.MailReceived,
  AppEvent.ExpeditionEventResolved,
  AppEvent.JournalFragmentAdded,
  AppEvent.WorldEventUpdated,
  AppEvent.AllianceJoined,
  AppEvent.AllianceLeft,
  AppEvent.AllianceInvitationReceived,
  AppEvent.GuildBoostChanged,
  AppEvent.ExchangeFilled,
  AppEvent.ObjectiveUpdated,
]

/** Refetches `GET /player/onboarding` on those events; the existing listeners stay untouched. */
export function registerOnboardingWsListeners(): void {
  for (const event of ONBOARDING_REFRESH_EVENTS) {
    wsClient.on(event, () => {
      queryClient.invalidateQueries({ queryKey: onboardingKeys.all })
    })
  }
}
