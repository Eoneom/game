import { beforeEach, describe, expect, it } from 'vitest'
import { BuildingCode, DefenseCode, TechnologyCode, TroopCode } from '@eoneom/api-client'

import { queryClient } from '#helpers/query-client'
import { activityKeys } from '#location/activity-hooks'
import { formatInteger } from '#helpers/number'
import { TroopTranslations } from '#troop/translations'
import { DefenseTranslations } from '#defense/translations'
import {
  buildingFinishedRadio,
  countedName,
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

})

describe('one message per batch (slice 078)', () => {
  const troop = (count: number | null, troop_code = TroopCode.EXPLORER) => ({
    player_id: 'me',
    city_id: 'c1',
    city_name: 'Ville-Exemple',
    troop_code,
    count,
    started_at: 1000,
  })

  it('counts the name: 1, 40, 1 200 (narrow no-break space) and unknown', () => {
    expect(countedName(1, 'Explorateur', 'explorateurs')).toBe('1 explorateur')
    expect(countedName(40, 'Explorateur', 'explorateurs')).toBe('40 explorateurs')
    expect(countedName(1200, 'Transporteur léger', 'transporteurs légers')).toBe(`${formatInteger(1200)} transporteurs légers`)
    expect(formatInteger(1200)).toBe('1 200')
    expect(countedName(null, 'Explorateur', 'explorateurs')).toBe('explorateurs')
    expect(countedName(1, 'Barbelés', 'barbelés')).toBe('1 barbelés')
  })

  it('names the unit, the count and the city, with an id per batch and the detail link', () => {
    expect(recruitmentFinishedRadio(troop(40))).toEqual({
      id: 'recruitment-finished-c1-1000',
      channel: 'chantier',
      text: 'Recrutement terminé : 40 explorateurs à Ville-Exemple',
      link: { to: '/city/c1/base/troop', search: { detail: 'troop:explorer' } },
    })
    expect(recruitmentFinishedRadio(troop(1)).text).toBe('Recrutement terminé : 1 explorateur à Ville-Exemple')
    expect(recruitmentFinishedRadio(troop(1200, TroopCode.LIGHT_TRANSPORTER)).text)
      .toBe('Recrutement terminé : 1 200 transporteurs légers à Ville-Exemple')
    expect(recruitmentFinishedRadio(troop(null)).text).toBe('Recrutement terminé : explorateurs à Ville-Exemple')
    const defense = { player_id: 'me', city_id: 'c1', city_name: 'Ville-Exemple', defense_code: DefenseCode.TURRET, started_at: 2000 }
    expect(fortificationFinishedRadio({ ...defense, count: 12 })).toEqual({
      id: 'fortification-finished-c1-2000',
      channel: 'chantier',
      text: 'Fortification terminée : 12 tourelles à Ville-Exemple',
      link: { to: '/city/c1/base/defense', search: { detail: 'defense:turret' } },
    })
    expect(fortificationFinishedRadio({ ...defense, count: null }).text).toBe('Fortification terminée : tourelles à Ville-Exemple')
  })

  it('has a lowercase plural for every unit and defense', () => {
    for (const code of Object.values(TroopCode)) {
      const plural = TroopTranslations[code].plural
      expect(plural, code).not.toBe('')
      expect(plural, code).toBe(plural.toLocaleLowerCase('fr'))
    }
    for (const code of Object.values(DefenseCode)) {
      const plural = DefenseTranslations[code].plural
      expect(plural, code).not.toBe('')
      expect(plural, code).toBe(plural.toLocaleLowerCase('fr'))
    }
  })
})
