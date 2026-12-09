/** The rollout Letter from the game (slice 077 §11): French UI copy. */

const PARIS_DATE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const WHOLE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/** « 12/12 à 18:00 », Paris time. */
export function formatUpkeepDate(at: number): string {
  const parts = Object.fromEntries(PARIS_DATE.formatToParts(new Date(at)).map(part => [
    part.type,
    part.value,
  ]))
  return `${parts.day}/${parts.month} à ${parts.hour}:${parts.minute}`
}

export const UPKEEP_LETTER_SUBJECT = 'Nouveauté : l\'entretien des troupes'

/** The body of the Letter for one Player, with their own upkeep and share. */
export function upkeepLetterBody({
  charge_from,
  rate_per_hour,
  share,
}: {
  charge_from: number
  rate_per_hour: number
  /** `U / ΣP`, `null` without production. */
  share: number | null
}): string {
  const own = rate_per_hour <= 0
    ? 'Aujourd\'hui, vous n\'avez aucune troupe à nourrir.'
    : `Aujourd'hui, votre armée consommerait ${WHOLE.format(rate_per_hour)} champignons par heure${share === null ? '' : `, soit ${WHOLE.format(share * 100)} % de la production de champignons de vos villes`}.`
  return [
    `À partir du ${formatUpkeepDate(charge_from)}, vos troupes mangeront : chaque unité consomme des champignons chaque heure, où qu'elle soit (1 % de sa valeur). Vos villes paient cet entretien ensemble, chacune selon sa production de champignons.`,
    own,
    'Si vos réserves s\'épuisent et que la production ne suffit plus, c\'est la pénurie de vivres : après 6 heures, des unités désertent peu à peu, jusqu\'à ce que l\'armée soit de nouveau nourrie.',
    'Pour alléger l\'entretien : le Réfectoire (troupes en ville), les technologies Rationnement et Vivres de campagne, et « Démobiliser » sur la page des troupes.',
    'D\'ici là, l\'entretien est affiché mais pas prélevé.',
  ].join('\n\n')
}
