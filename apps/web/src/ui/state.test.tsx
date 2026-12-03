import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: React.ReactNode, to: string, className?: string }) => (
    <a href={to} className={className}>{children}</a>
  ),
}))

import { EmptyState, Loading } from '#ui/state'

describe('Loading and EmptyState (slice 067 §3.9)', () => {
  it('announces loading in one look', () => {
    render(<Loading />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Chargement…')
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status).toHaveClass('text-meta', 'text-label')
  })

  it('takes a custom label', () => {
    render(<Loading label="Chargement des cibles…" />)
    expect(screen.getByRole('status')).toHaveTextContent('Chargement des cibles…')
  })

  it('writes an empty sentence with an optional call to action', () => {
    render(<EmptyState cta={{ label: 'Placer un ordre', to: '/exchange' }}>Aucun ordre ouvert.</EmptyState>)
    const sentence = screen.getByText(/Aucun ordre ouvert\./)
    expect(sentence).toHaveClass('text-meta', 'text-amber-dim')
    expect(screen.getByRole('link', { name: 'Placer un ordre' })).toHaveAttribute('href', '/exchange')
  })

  it('needs no call to action', () => {
    render(<EmptyState>Aucune lettre reçue.</EmptyState>)
    expect(screen.getByText('Aucune lettre reçue.')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })
})
