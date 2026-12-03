import { MovementAction, type PassageAction, type RebaseReason, type WorldMarkerRelation } from '@eoneom/api-client'

import { allianceDisplayName } from '#alliance/translations'
import { formatCoordinates } from '#helpers/coordinates'

/** A territory owner as the viewer sees them (`GET /world/territory`, `GET /world/cells`). */
export interface TerritoryOwnerLike {
  name: string
  alliance_tag: string | null
  relation: WorldMarkerRelation
}

/** « [TAG] Joueur »; a system player is named alone (no tag). */
const territoryOwnerName = (owner: Pick<TerritoryOwnerLike, 'name' | 'alliance_tag' | 'relation'>): string =>
  owner.relation === 'system' ? owner.name : allianceDisplayName(owner.name, owner.alliance_tag)

/** The hover card and drawer line (slice 065 §6): « Votre territoire », « Territoire de [TAG] Joueur »; none when free. */
export const territoryLine = (owner: TerritoryOwnerLike | null | undefined): string | null => {
  if (!owner) return null
  return owner.relation === 'mine' ? 'Votre territoire' : `Territoire de ${territoryOwnerName(owner)}`
}

/** Why a camp cannot go there (§2): the land of another player, allies and system players included. */
export const territoryBanReason = (owner: TerritoryOwnerLike | null | undefined): string | undefined =>
  owner && owner.relation !== 'mine' ? `Territoire de ${territoryOwnerName(owner)}` : undefined

const PASSAGE_ACTION_LABELS: Record<PassageAction, string> = {
  attack: 'Attaque',
  spy: 'Espionnage',
}

export const PASSAGE_REPORT_TITLE = 'Passage sur votre territoire'
export const PASSAGE_GONE = 'Ce mouvement a quitté votre territoire'
export const SHOW_ON_MAP = 'Voir sur la carte'
export const TERRITORY_CROSSING_NOTE = 'Ce trajet traverse un territoire étranger'

const pad = (value: number): string => String(value).padStart(2, '0')

/** « 14:02 », local time. */
const formatPassageClock = (at: number): string => {
  const date = new Date(at)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** « 14:02 — Attaque »: one passage of a report. */
export const passageLine = ({ action, entry_at }: { action: PassageAction, entry_at: number }): string =>
  `${formatPassageClock(entry_at)} — ${PASSAGE_ACTION_LABELS[action]}`

/**
 * The radio ALERTE (§6): « Passage hostile sur votre territoire : [TAG] Joueur — Attaque, 14:02 »; grouped passages
 * give « … : [TAG] Joueur — 3 passages ». Never an origin, a destination or troops.
 */
export const passageRadioText = ({
  mover,
  action,
  entry_at,
  passage_count,
}: {
  mover: { name: string, alliance_tag: string | null }
  action: PassageAction
  entry_at: number
  passage_count: number
}): string => {
  const who = allianceDisplayName(mover.name, mover.alliance_tag)
  const what = passage_count > 1
    ? `${passage_count} passages`
    : `${PASSAGE_ACTION_LABELS[action]}, ${formatPassageClock(entry_at)}`
  return `Passage hostile sur votre territoire : ${who} — ${what}`
}

export const POST_REPORT_TITLE = 'Troupes sur votre territoire'

/**
 * The stationing ALERTE (slice 068 §4.4): « Des troupes de [TAG] Joueur stationnent sur votre territoire en (x, y) »;
 * grouped posts give « … stationnent sur votre territoire (3 postes) ».
 */
export const postRadioText = ({
  post_owner,
  coordinates,
  post_count,
}: {
  post_owner: { name: string, alliance_tag: string | null }
  coordinates: { x: number, y: number }
  post_count: number
}): string => {
  const who = allianceDisplayName(post_owner.name, post_owner.alliance_tag)
  return post_count > 1
    ? `Des troupes de ${who} stationnent sur votre territoire (${post_count} postes)`
    : `Des troupes de ${who} stationnent sur votre territoire en ${formatCoordinates(coordinates)}`
}

/** « 14:02 — (40, 12) »: one post of a stationing report. */
export const postLine = ({ at, x, y }: { at: number, x: number, y: number }): string =>
  `${formatPassageClock(at)} — ${formatCoordinates({ x, y })}`

/** The neutral summary note of an `attack` or `spy` (§6): no owner named, no alert promised. */
export const territoryCrossingNote = (action: string | undefined, crosses: boolean | undefined): string | null =>
  crosses && (action === MovementAction.ATTACK || action === MovementAction.SPY) ? TERRITORY_CROSSING_NOTE : null

/** Why a `base` came back (§5); old reports without a reason read as the outpost limit. */
export const rebaseReasonLine = (rebase: {
  reason: RebaseReason
  claimant: { name: string, alliance_tag: string | null } | null
} | undefined): string => {
  if (rebase?.reason === 'territory_claimed') {
    const owner = rebase.claimant ? `de ${allianceDisplayName(rebase.claimant.name, rebase.claimant.alliance_tag)}` : 'd\'un autre joueur'
    return `Vos troupes n'ont pas pu s'établir : la case appartient désormais au territoire ${owner}.`
  }
  return 'Limite d\'avant-postes atteinte.'
}
