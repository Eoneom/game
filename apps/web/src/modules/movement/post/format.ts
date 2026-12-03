import { MovementAction, TroopRole, troop_role } from '@eoneom/api-client'
import type { FieldPostResume, TroopPost } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'

const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000

/** « Rentre seule dans 17 h » / « dans 25 min » / « d'un instant à l'autre ». */
export const timeLeftLabel = (expires_at: number, now: number): string => {
  const left = expires_at - now
  if (left <= MINUTE_MS) return 'Rentre seule d\'un instant à l\'autre'
  if (left < HOUR_MS) return `Rentre seule dans ${Math.ceil(left / MINUTE_MS)} min`
  return `Rentre seule dans ${Math.floor(left / HOUR_MS)} h`
}

/** The stance badge (slice 068 §15). */
export const postBadge = (post: Pick<TroopPost, 'kind' | 'stance'>): string => {
  if (post.stance === 'ambush') return 'En embuscade'
  if (post.stance === 'intercept') return 'En interception'
  return post.kind === 'reconnaissance' ? 'En reconnaissance' : 'En halte'
}

/** The order « Reprendre » sends again, as a noun. */
const RESUME_NOUNS: Partial<Record<MovementAction, string>> = {
  [MovementAction.ATTACK]: 'Attaque',
  [MovementAction.SPY]: 'Espionnage',
  [MovementAction.TRANSPORT]: 'Transport',
  [MovementAction.REINFORCE]: 'Renfort',
  [MovementAction.EXPLORE]: 'Exploration',
  [MovementAction.BASE]: 'Retour',
  [MovementAction.COLLECT]: 'Récupération',
  [MovementAction.CARAVAN]: 'Vente à la caravane',
  [MovementAction.SUPPORT]: 'Soutien',
  [MovementAction.AMBUSH]: 'Embuscade',
}

/** « Reprendre : Attaque sur (40, 12) ». */
export const resumeLabel = (resume: FieldPostResume): string =>
  `Reprendre : ${RESUME_NOUNS[resume.action] ?? 'Ordre'} sur ${formatCoordinates(resume.destination)}`

/** Why the stack cannot ambush: it needs a combat unit, and an interception waiting keeps its stance. */
export const ambushBlocker = (post: Pick<TroopPost, 'troops' | 'stance'>): string | null => {
  if (post.stance === 'intercept') return 'Ces troupes attendent une interception.'
  const combat = post.troops.some(troop => troop.count > 0 && troop_role[troop.code] === TroopRole.COMBAT)
  return combat ? null : 'Il faut au moins une unité de combat.'
}

/** « Rencontre prévue à 14:05 ». */
export const meetingLabel = (meet_at: number): string => {
  const date = new Date(meet_at)
  return `Rencontre prévue à ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
