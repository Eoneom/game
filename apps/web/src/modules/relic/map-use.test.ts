import { describe, expect, it } from 'vitest'

import { prismCopy, relicData } from '#relic/fixtures'
import { readyCellPowers } from '#relic/map-use'
import { relicAcquiredText, relicLostText } from '#relic/ws-listener'

const survey = {
  id: 'compass.survey',
  kind: 'active' as const,
  revealed: false,
  name: null,
  description: null,
  hint: 'indice',
  effects_text: [],
  drawbacks_text: [],
  active: { cost: { water: 500 }, duration_s: null, cooldown_s: 43_200, target: 'cell' as const },
  world: null,
}

describe('relic map entry and toasts (slice 050)', () => {
  it('lists cell-target powers of awake held copies that are off cooldown', () => {
    const ready = readyCellPowers(relicData({ copies: [ prismCopy({ powers: [ survey ] }) ] }), 1000)
    expect(ready).toEqual([ { copy_id: 'copy-1', power_id: 'compass.survey', name: '???', relic_name: 'Le Prisme Ostrel', cost: '500 eau pure' } ])
    expect(readyCellPowers(relicData({ copies: [ prismCopy({ powers: [ survey ], cooldowns: { 'compass.survey': 5000 } }) ] }), 1000)).toEqual([])
    expect(readyCellPowers(relicData({ copies: [ prismCopy({ powers: [ survey ], dormant: true }) ] }), 1000)).toEqual([])
    expect(readyCellPowers(undefined, 1000)).toEqual([])
  })

  it('words acquisitions and losses', () => {
    expect(relicAcquiredText({ copy_id: 'c', relic_code: 'ostrel_prism', city_id: 'x', via: 'excavation' })).toBe('Vos troupes ont exhumé une relique.')
    expect(relicLostText({ copy_id: 'c', relic_code: 'ostrel_prism', reason: 'stolen' })).toBe('Une de vos reliques a été volée.')
  })
})
