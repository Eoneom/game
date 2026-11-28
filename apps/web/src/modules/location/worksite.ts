import type { LocationActivityDataResponse } from '@eoneom/api-client'

import { queryClient } from '#helpers/query-client'
import { activityKeys } from '#location/activity-hooks'
import { BuildingTranslations } from '#building/translations'
import { TechnologyTranslations } from '#technology/translations'
import { TroopTranslations } from '#troop/translations'
import { DefenseTranslations } from '#defense/translations'
import { formatDetail } from '#ui/shell/detail'
import { RadioInput } from '#ui/radio/store'

/**
 * « CHANTIER » radio messages (slice 057): the WebSocket completion events carry only the city, so the finished item
 * is read from the location activity already in cache, before the listener invalidates it.
 */

/** A batch whose end is this close counts as finished by a progress event. */
const BATCH_END_MARGIN_MS = 5000

const cachedActivity = (cityId: string): LocationActivityDataResponse | undefined =>
  queryClient.getQueryData<LocationActivityDataResponse>(activityKeys.city(cityId))

/** Code of the item a completion event of the city finished, from the cached activity. */
export const finishedCode = (cityId: string, kind: 'building' | 'recruitment' | 'fortification'): string | undefined =>
  cachedActivity(cityId)?.[kind]?.code

/** The research that just finished (player-wide), from any cached activity. */
const cachedResearch = () => queryClient
  .getQueriesData<LocationActivityDataResponse>({ queryKey: activityKeys.all })
  .map(([ , data ]) => data?.research)
  .find(entry => entry)

export const finishedResearchCode = (): string | undefined => cachedResearch()?.code

export const buildingFinishedRadio = (cityId: string): RadioInput => {
  const building = cachedActivity(cityId)?.building
  const base = `/city/${cityId}/base/building`
  if (!building) return { channel: 'chantier', text: 'Construction terminée.', link: { to: base } }
  return {
    channel: 'chantier',
    text: `Construction terminée : ${BuildingTranslations[building.code]?.name ?? building.code} niveau ${building.level + 1}.`,
    link: { to: base, search: { detail: formatDetail('building', building.code) } },
  }
}

/** Research is player-wide: any cached location activity knows which one ran. */
export const researchFinishedRadio = (): RadioInput => {
  const research = cachedResearch()
  if (!research) return { channel: 'chantier', text: 'Recherche terminée.' }
  return {
    channel: 'chantier',
    text: `Recherche terminée : ${TechnologyTranslations[research.code]?.name ?? research.code} niveau ${research.level + 1}.`,
    link: {
      to: `/city/${research.city_id}/base/technology`,
      search: { detail: formatDetail('technology', research.code) },
    },
  }
}

/** A recruitment progress event that ends its batch, else `null` (one unit of many). */
export const recruitmentFinishedRadio = (cityId: string, now = Date.now()): RadioInput | null => {
  const recruitment = cachedActivity(cityId)?.recruitment
  if (!recruitment || recruitment.finish_at - now > BATCH_END_MARGIN_MS) return null
  return {
    channel: 'chantier',
    text: `Recrutement terminé : ${TroopTranslations[recruitment.code]?.name ?? recruitment.code}.`,
    link: { to: `/city/${cityId}/base/troop`, search: { detail: formatDetail('troop', recruitment.code) } },
  }
}

export const fortificationFinishedRadio = (cityId: string, now = Date.now()): RadioInput | null => {
  const fortification = cachedActivity(cityId)?.fortification
  if (!fortification || fortification.finish_at - now > BATCH_END_MARGIN_MS) return null
  return {
    channel: 'chantier',
    text: `Fortification terminée : ${DefenseTranslations[fortification.code]?.name ?? fortification.code}.`,
    link: { to: `/city/${cityId}/base/defense`, search: { detail: formatDetail('defense', fortification.code) } },
  }
}

/** A queued item dropped by the server (missing resources, requirement lost): kept until dismissed. */
export const droppedRadio = (text: string, to: string): RadioInput => ({ channel: 'chantier', text, error: true, link: { to } })
