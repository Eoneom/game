import { describe, expect, it } from 'vitest'

import {
  canAfford,
  formatTerraformBonus,
  formatTerraformDuration,
  improvementLine,
} from '#terraform/format'
import { terraformFinishedRadio } from '#terraform/ws-listener'

describe('terraforming labels (slice 060)', () => {
  it('writes bonuses without trailing zeros and the improvement line of a cell', () => {
    expect(formatTerraformBonus(0.2)).toBe('+0,2')
    expect(formatTerraformBonus(0.05)).toBe('+0,05')
    expect(improvementLine({ plastic: 0, mushroom: 0.2, water: 0.3, solar: 0 })).toBe('Aménagé : Champignon +0,2, Eau pure +0,3')
    expect(improvementLine({ plastic: 0, mushroom: 0, water: 0, solar: 0 })).toBeNull()
    expect(improvementLine(undefined)).toBeNull()
  })

  it('checks the cost of a run against a stock', () => {
    const cost = { plastic: 30_000, mushroom: 30_000, plasma: 15_000, water: 0 }
    expect(canAfford({ plastic: 30_000, mushroom: 30_000, plasma: 15_000, water: 0 }, cost)).toBe(true)
    expect(canAfford({ plastic: 30_000, mushroom: 30_000, plasma: 14_999, water: 0 }, cost)).toBe(false)
    expect(canAfford(undefined, cost)).toBe(false)
  })

  it('writes durations in days, hours and minutes (slice 067)', () => {
    expect(formatTerraformDuration(24 * 3_600_000)).toBe('1 j 00 h')
    expect(formatTerraformDuration(0.9 * 24 * 3_600_000)).toBe('21 h 36')
    expect(formatTerraformDuration(45 * 60_000)).toBe('45 min')
  })

  it('announces a finished run on CHANTIER and a lost one on ALERTE', () => {
    expect(terraformFinishedRadio({
      location: { kind: 'city', id: 'c1' },
      resource: 'mushroom',
      tier: 'small',
      outcome: 'finished',
      gain: 0.05,
      coefficient: 0.62,
      report_id: 'r1',
    })).toMatchObject({ channel: 'chantier', text: 'Terraformation terminée : Champignon +0,05 (×0,62)', action: 'Voir le rapport' })
    expect(terraformFinishedRadio({
      location: { kind: 'outpost', id: 'o1' },
      resource: 'plastic',
      tier: 'large',
      outcome: 'cancelled',
      gain: 0,
      coefficient: 1,
      report_id: null,
    })).toMatchObject({ channel: 'alerte', link: undefined })
  })
})
