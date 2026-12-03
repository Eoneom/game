import React from 'react'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'

import { TerraformCostList, TerraformEffect } from '#terraform/amounts'

const textOf = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const text = (container.textContent ?? '').replace(/ /g, ' ')
  unmount()
  return text
}

describe('terraforming amounts (slices 060, 067)', () => {
  it('writes the effect of a run as « [icon] Champignon ×0,57 → ×0,67 »', () => {
    expect(textOf(<TerraformEffect resource="mushroom" effective={0.57} gain={0.1} />)).toBe('Champignon ×0,57 → ×0,67')
    expect(textOf(<TerraformEffect resource="water" effective={3.42} gain={0.08} />)).toBe('Eau pure ×3,42 → ×3,50')
    expect(textOf(<TerraformEffect resource="solar" effective={1} gain={0.1} />)).toBe('Solaire ×1,00 → ×1,10')
  })

  it('lists the cost of a run with icons, water only on the aquifer track, short amounts against the stock', () => {
    const cost = { plastic: 30_000, mushroom: 30_000, plasma: 15_000, water: 0 }
    expect(textOf(<TerraformCostList cost={cost} />)).toBe('30 000 plastique, 30 000 champignon, 15 000 plasma')
    expect(textOf(<TerraformCostList cost={{ ...cost, water: 7_500 }} />)).toMatch(/, 7 500 eau pure$/)
    const { container } = render(<TerraformCostList cost={cost} stock={{ plastic: 30_000, mushroom: 30_000, plasma: 14_000, water: 0 }} />)
    expect(container.querySelector('[data-short]')).toHaveAttribute('data-resource', 'plasma')
    expect(container).toHaveTextContent(/manque 1\s000/)
  })
})
