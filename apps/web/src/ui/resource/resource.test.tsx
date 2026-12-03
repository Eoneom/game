import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { formatResources } from '#ui/resource/format'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceLabel } from '#ui/resource/resource-label'
import { ResourceList } from '#ui/resource/resource-list'

describe('resource components (slice 067)', () => {
  it('ResourceAmount: hidden icon, amount and the invariable name for screen readers', () => {
    const { container } = render(<ResourceAmount resource="mushroom" amount={420} />)
    expect(container).toHaveTextContent('420 champignon')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByText('champignon')).toHaveClass('sr-only')
    expect(container.querySelector('[data-short]')).toBeNull()
  })

  it('ResourceAmount: full amounts use French grouping, compact ones keep the exact value in the tooltip', () => {
    const { container: full } = render(<ResourceAmount resource="plastic" amount={12480} />)
    expect(full.textContent?.replace(/\s/g, ' ')).toBe('12 480 plastique')
    const { container: compact } = render(<ResourceAmount resource="plastic" amount={12480} format="compact" />)
    expect(compact.querySelector('.resource-amount')).toHaveAttribute('title', expect.stringMatching(/^Plastique : 12\s480$/))
  })

  it('ResourceAmount: a short amount is danger, data-short and says « manque N »', () => {
    const { container } = render(<ResourceAmount resource="plastic" amount={5000} available={3760} />)
    const amount = container.querySelector('.resource-amount')
    expect(amount).toHaveAttribute('data-short', 'true')
    expect(amount).toHaveClass('text-danger')
    expect(amount?.textContent?.replace(/\s/g, ' ')).toBe('5 000 plastique manque 1 240')

    const { container: compact } = render(<ResourceAmount resource="plastic" amount={5000} available={3760} format="compact" />)
    expect(compact.querySelector('.resource-amount')?.getAttribute('title')?.replace(/\s/g, ' ')).toBe('Plastique : 5 000 (manque 1 240)')
    expect(compact.querySelector('.sr-only:last-child')?.textContent?.replace(/\s/g, ' ')).toBe('(manque 1 240)')
  })

  it('ResourceAmount: sign for gains and losses', () => {
    const { container } = render(<ResourceAmount resource="water" amount={30} sign="+" />)
    expect(container).toHaveTextContent('+30 eau pure')
  })

  it('ResourceList: table order, zeros hidden unless asked, « — » when empty', () => {
    const { container } = render(<ResourceList amounts={{ water: 80, plastic: 420, mushroom: 0 }} />)
    expect(container.textContent).toBe('420 plastique, 80 eau pure')
    const { container: zeros } = render(<ResourceList amounts={{ plastic: 0, mushroom: 5 }} zeros />)
    expect(zeros.textContent).toBe('0 plastique, 5 champignon')
    const { container: empty } = render(<ResourceList amounts={{ plastic: 0 }} />)
    expect(empty.textContent).toBe('—')
    const { container: nothing } = render(<ResourceList amounts={{}} empty={null} />)
    expect(nothing.textContent).toBe('')
  })

  it('ResourceList: short entries against a stock', () => {
    const { container } = render(<ResourceList amounts={{ plastic: 100, plasma: 10 }} available={{ plastic: 500, plasma: 2 }} />)
    expect(container.querySelectorAll('[data-short]')).toHaveLength(1)
    expect(container.querySelector('[data-short]')).toHaveAttribute('data-resource', 'plasma')
  })

  it('ResourceLabel: icon and label, with a coefficient', () => {
    const { container } = render(<ResourceLabel resource="plastic">×1,42</ResourceLabel>)
    expect(container).toHaveTextContent('Plastique ×1,42')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('formatResources: the text-only wording', () => {
    expect(formatResources({ plastic: 420, water: 80, mushroom: 0 })).toBe('420 plastique, 80 eau pure')
    expect(formatResources({})).toBe('')
  })
})
