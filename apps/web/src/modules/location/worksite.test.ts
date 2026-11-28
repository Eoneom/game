import { beforeEach, describe, expect, it } from 'vitest'
import { BuildingCode, DefenseCode, TechnologyCode, TroopCode } from '@eoneom/api-client'

import { queryClient } from '#helpers/query-client'
import { activityKeys } from '#location/activity-hooks'
import {
  buildingFinishedRadio,
  finishedCode,
  fortificationFinishedRadio,
  recruitmentFinishedRadio,
  researchFinishedRadio,
} from '#location/worksite'

const NOW = 1_000_000

describe('« CHANTIER » radio messages (slice 057)', () => {
  beforeEach(() => {
    queryClient.clear()
  })

  it('names the finished building and research from the cached activity, linking to their detail', () => {
    queryClient.setQueryData(activityKeys.city('c1'), {
      building: { code: BuildingCode.RECYCLING_PLANT, level: 4, upgrade_at: NOW, upgrade_started_at: 0 },
      research: { code: TechnologyCode.ESPIONAGE, level: 0, research_at: NOW, research_started_at: 0, city_id: 'c1', city_name: 'Aube' },
      recruitment: null,
      fortification: null,
    })
    expect(buildingFinishedRadio('c1')).toEqual({
      channel: 'chantier',
      text: 'Construction terminée : Centre de recyclage niveau 5.',
      link: { to: '/city/c1/base/building', search: { detail: 'building:recycling_plant' } },
    })
    expect(researchFinishedRadio()).toMatchObject({
      text: 'Recherche terminée : Espionnage niveau 1.',
      link: { to: '/city/c1/base/technology', search: { detail: 'technology:espionage' } },
    })
    expect(finishedCode('c1', 'building')).toBe(BuildingCode.RECYCLING_PLANT)
    expect(buildingFinishedRadio('other')).toMatchObject({ text: 'Construction terminée.' })
  })

  it('announces a recruitment or a fortification only at the end of its batch', () => {
    queryClient.setQueryData(activityKeys.city('c1'), {
      building: null,
      research: null,
      recruitment: { code: TroopCode.LEGIONNAIRE, remaining_count: 1, finish_at: NOW + 2_000, started_at: 0 },
      fortification: { code: DefenseCode.RAILGUN, remaining_count: 4, finish_at: NOW + 60_000, started_at: 0 },
    })
    expect(recruitmentFinishedRadio('c1', NOW)).toMatchObject({ channel: 'chantier', link: { search: { detail: 'troop:legionnaire' } } })
    expect(fortificationFinishedRadio('c1', NOW)).toBeNull()
  })
})
