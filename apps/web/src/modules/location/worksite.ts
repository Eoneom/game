import type {
  DefenseBuildFinishedEventPayload,
  LocationActivityDataResponse,
  TroopRecruitmentFinishedEventPayload,
} from '@eoneom/api-client'

import { formatInteger } from '#helpers/number'
import { queryClient } from '#helpers/query-client'
import { activityKeys } from '#location/activity-hooks'
import { BuildingTranslations } from '#building/translations'
import { TechnologyTranslations } from '#technology/translations'
import { TroopTranslations } from '#troop/translations'
import { DefenseTranslations } from '#defense/translations'
import { formatDetail } from '#ui/shell/detail'
import { RadioInput } from '#ui/radio/store'

/**
 * « CHANTIER » radio messages (slice 057): building and research completion events carry only the city, so the
 * finished item is read from the location activity already in cache, before the listener invalidates it. Recruitment
 * and fortification batches send their own finish event with the unit, the count and the city (slice 078).
 */

const cachedActivity = (cityId: string): LocationActivityDataResponse | undefined =>
  queryClient.getQueryData<LocationActivityDataResponse>(activityKeys.city(cityId))

/** Code of the building a completion event of the city finished, from the cached activity. */
export const finishedCode = (cityId: string, kind: 'building'): string | undefined =>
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

const lowerFirst = (text: string): string => text.charAt(0).toLocaleLowerCase('fr') + text.slice(1)

/**
 * « 40 explorateurs », « 1 explorateur », « explorateurs » when the count is unknown (slice 078): the singular is the
 * catalogue name with its first letter lowercased, the plural the translation's lowercase `plural`.
 */
export const countedName = (count: number | null, name: string, plural: string): string => {
  if (count === null) return plural
  return count === 1 ? `${formatInteger(1)} ${lowerFirst(name)}` : `${formatInteger(count)} ${plural}`
}

/** « Recrutement terminé : 40 explorateurs à Ville-Exemple », once per batch (slice 078). */
export const recruitmentFinishedRadio = (payload: TroopRecruitmentFinishedEventPayload): RadioInput => {
  const translation = TroopTranslations[payload.troop_code]
  const name = translation?.name ?? payload.troop_code
  return {
    id: `recruitment-finished-${payload.city_id}-${payload.started_at}`,
    channel: 'chantier',
    text: `Recrutement terminé : ${countedName(payload.count, name, translation?.plural ?? name)} à ${payload.city_name}`,
    link: { to: `/city/${payload.city_id}/base/troop`, search: { detail: formatDetail('troop', payload.troop_code) } },
  }
}

/** « Fortification terminée : 12 tourelles à Ville-Exemple », once per batch (slice 078). */
export const fortificationFinishedRadio = (payload: DefenseBuildFinishedEventPayload): RadioInput => {
  const translation = DefenseTranslations[payload.defense_code]
  const name = translation?.name ?? payload.defense_code
  return {
    id: `fortification-finished-${payload.city_id}-${payload.started_at}`,
    channel: 'chantier',
    text: `Fortification terminée : ${countedName(payload.count, name, translation?.plural ?? name)} à ${payload.city_name}`,
    link: { to: `/city/${payload.city_id}/base/defense`, search: { detail: formatDetail('defense', payload.defense_code) } },
  }
}

/** A queued item dropped by the server (missing resources, requirement lost): kept until dismissed. */
export const droppedRadio = (text: string, to: string): RadioInput => ({ channel: 'chantier', text, error: true, link: { to } })
