import React from 'react'

import { LayoutPage } from '#ui/layout/page'
import { translateError } from '#helpers/error-translations'
import { usePlayerProfile } from '#player/hooks'
import { ProfileIdentity } from '#player/profile/identity'
import { ProfileRanks } from '#player/profile/ranks'
import { ProfileAchievements } from '#player/profile/achievements'
import { ProfileBattleRecord } from '#player/profile/battle-record'

/**
 * Public profile of a Player (slice 054): identity, ranks, achievements and battle record. System players show no
 * ranks and no achievements. Never anything the Player owns. Also the `player:<id>` detail panel (slice 057).
 */
export const PlayerProfileContent: React.FC<{ playerId: string }> = ({ playerId }) => {
  const { data: profile, isPending, error } = usePlayerProfile(playerId)

  let content: React.ReactNode = <p className="m-0 text-body text-label">Chargement…</p>
  if (error) {
    content = <p role="alert" className="m-0 text-body text-danger">{translateError(error.message)}</p>
  } else if (!isPending && profile) {
    content = (
      <div className="@container space-y-3">
        <ProfileIdentity profile={profile} />
        <div className="grid gap-3 @2xl:grid-cols-[3fr_2fr]">
          {profile.system_controlled ? null : (
            <div className="space-y-3">
              <ProfileRanks ranks={profile.ranks} />
              <ProfileAchievements achievements={profile.achievements} />
            </div>
          )}
          <ProfileBattleRecord record={profile.battle_record} />
        </div>
      </div>
    )
  }

  return <>{content}</>
}

/** Profile as a main panel (« Profil » in the dock, or another player's page). */
export const PlayerProfilePage: React.FC<{ playerId: string }> = ({ playerId }) => (
  <LayoutPage><PlayerProfileContent playerId={playerId} /></LayoutPage>
)
