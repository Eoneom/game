import React from 'react'

import { PlayerProfileContent } from '#player/profile/page'
import { DetailPanel } from '#ui/shell/detail-panel'

/** `detail=player:<id>` (slice 057): a player's profile next to any main panel (Classements, Alliance, reports…). */
export const PlayerDetail: React.FC<{ playerId: string, onClose: () => void }> = ({ playerId, onClose }) => (
  <DetailPanel title="Profil du joueur" onClose={onClose}>
    <PlayerProfileContent playerId={playerId} />
  </DetailPanel>
)
