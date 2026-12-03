import { describe, expect, it } from 'vitest'
import { GUIDE_STEP_DOCK_LINK, type DockEntryCode, type GuideStepCode } from '@eoneom/api-client'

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
    expect(guideLink('defense', 'c1')).toEqual({ to: '/city/$cityId/base/defense', params: { cityId: 'c1' } })
    expect(guideLink('defense', null)).toBeNull()
  })

  it('matches the server\'s step → dock entry map, so a linked entry is revealed by the time its step comes', () => {
    for (const [ code, copy ] of Object.entries(GUIDE_STEP_COPY) as [ GuideStepCode, { link: ObjectiveLinkTarget } ][]) {
      expect(GUIDE_STEP_DOCK_LINK[code] ?? null, code).toBe(TARGET_ENTRY[copy.link])
    }
  })
})
