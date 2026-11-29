import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { EntityHero } from '#ui/entity-hero'
import { LoreText } from '#ui/lore-text'

describe('detail panel pictures and lore (slice 057)', () => {
  it('shows the picture across the panel from the 512 px file', () => {
    render(<EntityHero src="/buildings/solar_panel.webp" alt="Panneau solaire" />)
    const image = screen.getByRole('img', { name: 'Panneau solaire' })
    expect(image).toHaveAttribute('srcset', '/buildings/solar_panel-256.webp 256w, /buildings/solar_panel.webp 512w')
    expect(image).toHaveAttribute('sizes', '400px')
    expect(image).toHaveClass('w-full', 'h-72')
  })

  it('sets the lore larger than the body and in italics, and drops an empty one', () => {
    const { container } = render(<><LoreText>Les panneaux grincent au vent.</LoreText><LoreText>{''}</LoreText></>)
    const lore = screen.getByText('Les panneaux grincent au vent.')
    expect(lore).toHaveClass('text-heading', 'italic', 'font-normal')
    expect(container.querySelectorAll('.lore-text')).toHaveLength(1)
  })
})
