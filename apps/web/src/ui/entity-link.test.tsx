import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BuildingCode, DefenseCode, TechnologyCode, TroopCode } from '@eoneom/api-client'

const location = { current: null as { cityId: string | null, outpostId: string | null } | null }

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, search, className, onClick }: {
    children: React.ReactNode
    to: string
    params?: Record<string, string>
    search?: Record<string, string>
    className?: string
    onClick?: React.MouseEventHandler<HTMLAnchorElement>
  }) => {
    const path = Object.entries(params ?? {}).reduce((href, [ key, value ]) => href.replace(`$${key}`, value), to)
    const query = search ? `?${new URLSearchParams(search).toString()}` : ''
    return <a href={`${path}${query}`} className={className} onClick={onClick}>{children}</a>
  },
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => location.current }))

import { EntityLink, entityName } from '#ui/entity-link'

describe('EntityLink (slice 067 §3.7)', () => {
  it('opens the catalogue panel of the entry with its detail', () => {
    render(<EntityLink kind="troop" code={TroopCode.LIGHT_TRANSPORTER} cityId="c1" />)
    const link = screen.getByRole('link', { name: entityName({ kind: 'troop', code: TroopCode.LIGHT_TRANSPORTER }) })
    expect(link).toHaveAttribute('href', `/city/c1/base/troop?detail=troop%3A${TroopCode.LIGHT_TRANSPORTER}`)
  })

  it('routes each kind to its panel, the Enceinte to the Défense panel', () => {
    render(
      <>
        <EntityLink kind="building" code={BuildingCode.RESEARCH_LAB} cityId="c1" />
        <EntityLink kind="building" code={BuildingCode.CITY_WALL} cityId="c1" />
        <EntityLink kind="technology" code={TechnologyCode.ARCHITECTURE} cityId="c1" />
        <EntityLink kind="defense" code={DefenseCode.RAMPART} cityId="c1">Remparts ×3</EntityLink>
      </>
    )
    const hrefs = screen.getAllByRole('link').map(link => link.getAttribute('href'))
    expect(hrefs).toEqual([
      '/city/c1/base/building?detail=building%3Aresearch_lab',
      '/city/c1/base/defense?detail=defense%3Acity_wall',
      '/city/c1/base/technology?detail=technology%3Aarchitecture',
      '/city/c1/base/defense?detail=defense%3Arampart',
    ])
    expect(screen.getByRole('link', { name: 'Remparts ×3' })).toBeInTheDocument()
  })

  it('uses the current city when none is given, and stays text without one', () => {
    location.current = { cityId: 'c7', outpostId: null }
    const { unmount } = render(<EntityLink kind="technology" code={TechnologyCode.ARCHITECTURE} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/city/c7/base/technology?detail=technology%3Aarchitecture')
    unmount()

    location.current = { cityId: null, outpostId: 'o1' }
    render(<EntityLink kind="technology" code={TechnologyCode.ARCHITECTURE} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(entityName({ kind: 'technology', code: TechnologyCode.ARCHITECTURE })).tagName).toBe('SPAN')
  })

  it('stays text when the caller says the entry is not in the catalogue', () => {
    location.current = { cityId: 'c7', outpostId: null }
    render(<EntityLink kind="defense" code={DefenseCode.TURRET} cityId={null} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('shows a decorative 40 px thumbnail on request', () => {
    const { container } = render(<EntityLink kind="troop" code={TroopCode.LIGHT_TRANSPORTER} cityId="c1" thumb />)
    const image = container.querySelector('img')
    expect(image).toHaveAttribute('alt', '')
    expect(image?.parentElement).toHaveClass('h-10', 'w-10')
  })

  it('does not open a clickable row around it', () => {
    const onRow = vi.fn()
    render(
      <ul>
        <li onClick={onRow}><EntityLink kind="troop" code={TroopCode.LIGHT_TRANSPORTER} cityId="c1" /></li>
      </ul>
    )
    fireEvent.click(screen.getByRole('link'))
    expect(onRow).not.toHaveBeenCalled()
  })
})
