import React from 'react'
import type { FactionCode, TroopIncomingMovement } from '@eoneom/api-client'

import { factionColor } from '#faction/color'
import { FactionTranslations } from '#faction/translations'
import { incomingTargetName } from '#movement/incoming/translations'
import { CoordinatesLink } from '#ui/coordinates-link'

/** « Ville Bastion (3, 4) » with the coordinates as a link (slice 067). */
export const IncomingTargetLabel: React.FC<{ target: TroopIncomingMovement['target'] }> = ({ target }) => (
  <span>{incomingTargetName(target)} <CoordinatesLink coordinates={target.coordinates} /></span>
)

/** « Interception de vos troupes vers (x, y) » (slice 068 §15): the meeting cell as a link. */
export const IncomingInterceptionLabel: React.FC<{ target: TroopIncomingMovement['target'] }> = ({ target }) => (
  <span>Interception de vos troupes vers <CoordinatesLink coordinates={target.coordinates} /></span>
)

/**
 * The attacker as Détection reveals it: name in its faction colour, faction in words. Not a profile link: the
 * incoming endpoint sends no player id (slice 067 §3.2).
 */
export const IncomingAttacker: React.FC<{ attacker?: { name: string, faction_code: FactionCode } }> = ({ attacker }) => attacker
  ? <><span style={{ color: factionColor(attacker.faction_code) }}>{attacker.name}</span> ({FactionTranslations[attacker.faction_code].name})</>
  : <>Inconnu</>
