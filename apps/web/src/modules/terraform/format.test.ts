import { describe, expect, it } from 'vitest'

import {
  canAfford,
  formatTerraformBonus,
  formatTerraformCost,
  formatTerraformDuration,
  formatTerraformEffect,
  improvementLine,
} from '#terraform/format'
import { terraformFinishedRadio } from '#terraform/ws-listener'

describe('terraforming labels (slice 060)', () => {
  it('writes the effect of a run as « Champignon ×0,57 → ×0,67 »', () => {
    expect(formatTerraformEffect({ resource: 'mushroom', effective: 0.57, gain: 0.1 })).toBe('Champignon ×0,57 → ×0,67')
    expect(formatTerraformEffect({ resource: 'water', effective: 3.42, gain: 0.08 })).toBe('Eau ×3,42 → ×3,50')
  })

  it('writes bonuses without trailing zeros and the improvement line of a cell', () => {
    expect(formatTerraformBonus(0.2)).toBe('+0,2')
    expect(formatTerraformBonus(0.05)).toBe('+0,05')
    expect(improvementLine({ plastic: 0, mushroom: 0.2, water: 0.3, solar: 0 })).toBe('Aménagé : Champignon +0,2, Eau +0,3')
    expect(improvementLine({ plastic: 0, mushroom: 0, water: 0, solar: 0 })).toBeNull()
    expect(improvementLine(undefined)).toBeNull()
  })

  it('lists the cost of a run, water only on the aquifer track, and checks it against a stock', () => {
    const cost = { plastic: 30_000, mushroom: 30_000, plasma: 15_000, water: 0 }
    expect(formatTerraformCost(cost)).toMatch(/^30\s000 plastique · 30\s000 champignon · 15\s000 plasma$/)
    expect(formatTerraformCost({ ...cost, water: 7_500 })).toMatch(/· 7\s500 eau$/)
    expect(canAfford({ plastic: 30_000, mushroom: 30_000, plasma: 15_000, water: 0 }, cost)).toBe(true)
    expect(canAfford({ plastic: 30_000, mushroom: 30_000, plasma: 14_999, water: 0 }, cost)).toBe(false)
    expect(canAfford(undefined, cost)).toBe(false)
  })

  it('writes durations in hours and minutes', () => {
    expect(formatTerraformDuration(24 * 3_600_000)).toBe('24 h')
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
