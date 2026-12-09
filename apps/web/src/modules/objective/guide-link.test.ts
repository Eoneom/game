import { describe, expect, it } from 'vitest'
import { GUIDE_STEP_DOCK_LINK, type DockEntryCode, type GuideStepCode, type ObjectiveTargetView } from '@eoneom/api-client'

import { guideLink } from '#objective/guide-tab'
import { GUIDE_STEP_COPY, OBJECTIVE_LINK_LABELS, type ObjectiveLinkTarget } from '#objective/translations'

/** The dock entry each « Y aller » target opens; the map has none. */
const TARGET_ENTRY: Record<ObjectiveLinkTarget, DockEntryCode | null> = {
  building: 'buildings',
  technology: 'technologies',
  troop: 'troops',
  defense: 'defense',
  map: null,
  exchange: 'exchange',
  alliance: 'alliance',
  guilds: 'guilds',
}

describe('Guide « Y aller » links (slices 052, 066)', () => {
  it('sends guide_wall to Défense, where the Enceinte is built', () => {
    expect(GUIDE_STEP_COPY.guide_wall.link).toBe('defense')
    expect(OBJECTIVE_LINK_LABELS.defense).toBe('Défense')
    expect(guideLink('defense', 'c1')).toEqual({ to: '/city/$cityId/base/defense', params: { cityId: 'c1' }, label: 'Défense' })
    expect(guideLink('defense', null)).toBeNull()
  })

  it('matches the server\'s step → dock entry map, so a linked entry is revealed by the time its step comes', () => {
    for (const [ code, copy ] of Object.entries(GUIDE_STEP_COPY) as [ GuideStepCode, { link: ObjectiveLinkTarget } ][]) {
      expect(GUIDE_STEP_DOCK_LINK[code] ?? null, code).toBe(TARGET_ENTRY[copy.link])
    }
  })
})

describe('Guide « Y aller » opens the target detail (slice 078)', () => {
  const building = (code: string, reached = false): ObjectiveTargetView =>
    ({ kind: 'building', code, level: 1, reached }) as ObjectiveTargetView

  it('opens the Centre de recyclage detail on guide_recycling', () => {
    expect(guideLink(GUIDE_STEP_COPY.guide_recycling.link, 'c1', [ { ...building('recycling_plant'), level: 2 } ])).toEqual({
      to: '/city/$cityId/base/building',
      params: { cityId: 'c1' },
      search: { detail: 'building:recycling_plant' },
      label: 'Centre de recyclage',
    })
  })

  it('opens the Enceinte in Défense on guide_wall', () => {
    expect(guideLink(GUIDE_STEP_COPY.guide_wall.link, 'c1', [ building('city_wall') ])).toMatchObject({
      to: '/city/$cityId/base/defense',
      search: { detail: 'defense:city_wall' },
      label: 'Enceinte',
    })
  })

  it('opens Architecture on guide_architecture', () => {
    expect(guideLink(GUIDE_STEP_COPY.guide_architecture.link, 'c1', [
      { kind: 'technology', code: 'architecture', level: 1, reached: false } as ObjectiveTargetView,
    ])).toMatchObject({
      to: '/city/$cityId/base/technology',
      search: { detail: 'technology:architecture' },
      label: 'Architecture',
    })
  })

  it('opens the first warehouse not reached on guide_storage, else the first one', () => {
    expect(guideLink('building', 'c1', [
      building('plastic_warehouse', true),
      building('mushroom_warehouse'),
    ])?.search).toEqual({ detail: 'building:mushroom_warehouse' })
    expect(guideLink('building', 'c1', [
      building('plastic_warehouse', true),
      building('mushroom_warehouse', true),
    ])?.search).toEqual({ detail: 'building:plastic_warehouse' })
  })

  it('keeps today\'s link for steps without targets, and without a city', () => {
    expect(guideLink(GUIDE_STEP_COPY.guide_scouts.link, 'c1', [])).toEqual({
      to: '/city/$cityId/base/troop',
      params: { cityId: 'c1' },
      label: 'Troupes',
    })
    expect(guideLink('exchange', null, [ building('recycling_plant') ])).toEqual({ to: '/exchange', label: 'Bourse' })
    expect(guideLink('building', null, [ building('recycling_plant') ])).toBeNull()
  })
})
