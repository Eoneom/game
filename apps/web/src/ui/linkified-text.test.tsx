import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('#ui/coordinates-link', () => ({
  CoordinatesLink: ({ coordinates, children }: { coordinates: { x: number, y: number }, children: React.ReactNode }) =>
    <a data-x={coordinates.x} data-y={coordinates.y}>{children}</a>,
}))

import { LinkifiedText } from '#ui/linkified-text'

const links = (text: string) => {
  const { container } = render(<p>{<LinkifiedText text={text} />}</p>)
  return [ ...container.querySelectorAll('a') ].map(a => ({ text: a.textContent, x: Number(a.dataset.x), y: Number(a.dataset.y) }))
}

describe('LinkifiedText (slice 067)', () => {
  it('links the accepted spellings and keeps them as written', () => {
    expect(links('Rendez-vous en (12, 34), puis (12,34) et ( 12 , 34 ).')).toEqual([
      { text: '(12, 34)', x: 12, y: 34 },
      { text: '(12,34)', x: 12, y: 34 },
      { text: '( 12 , 34 )', x: 12, y: 34 },
    ])
    expect(links('Ici (5, 6) et (7 , 8)')).toHaveLength(2)
  })

  it('keeps the surrounding text', () => {
    const { container } = render(<p><LinkifiedText text="Horde en (4, 5) demain" /></p>)
    expect(container).toHaveTextContent('Horde en (4, 5) demain')
  })

  it('leaves out-of-world and leading-zero pairs as text', () => {
    expect(links('(0, 5) (401, 2) (012, 5) (400, 400) (1, 1)')).toEqual([
      { text: '(400, 400)', x: 400, y: 400 },
      { text: '(1, 1)', x: 1, y: 1 },
    ])
  })

  it('does not link times, decimals or other brackets', () => {
    expect(links('à 12:34, 12.34, 12,34, [12, 34], (12.5, 3), (12; 34)')).toEqual([])
  })

  it('links at most 20 pairs', () => {
    const text = Array.from({ length: 25 }, (_, index) => `(${index + 1}, 1)`).join(' ')
    expect(links(text)).toHaveLength(20)
    expect(screen.getAllByText(/\(2[1-5], 1\)/).length).toBeGreaterThan(0)
  })

  it('keeps line breaks', () => {
    const { container } = render(<p className="whitespace-pre-wrap"><LinkifiedText text={'Ligne (1, 2)\nSuite'} /></p>)
    expect(container.querySelector('p')?.textContent).toBe('Ligne (1, 2)\nSuite')
  })
})
