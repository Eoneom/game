import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, className }: {
    children: React.ReactNode
    to: string
    params?: Record<string, string>
    className?: string
  }) => {
    const path = Object.entries(params ?? {}).reduce((href, [ key, value ]) => href.replace(`$${key}`, value), to)
    return <a href={path} className={className}>{children}</a>
  },
}))

import { AllianceLink } from '#alliance/link'

describe('AllianceLink (slice 067 §3.8)', () => {
  it('links « [TAG] Name » to the public page of the alliance', () => {
    render(<AllianceLink id="a1" name="Les Rouilleurs" tag="ABC" />)
    const link = screen.getByRole('link', { name: '[ABC] Les Rouilleurs' })
    expect(link).toHaveAttribute('href', '/alliance/a1')
    expect(link).toHaveClass('text-amber')
  })

  it('shows the name alone without a tag', () => {
    render(<AllianceLink id="a2" name="Sans étiquette" />)
    expect(screen.getByRole('link', { name: 'Sans étiquette' })).toHaveAttribute('href', '/alliance/a2')
  })
})
