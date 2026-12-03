import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import { relicData } from '#relic/fixtures'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))
vi.mock('#city/hooks', () => ({ useGetCity: () => ({ data: undefined }) }))
vi.mock('#hook/now', () => ({ useNow: () => 1_000_000 }))
vi.mock('#relic/hooks', () => ({
  useRelics: () => ({ data: relicData(), isPending: false, isError: false }),
  useActivateRelic: () => ({ mutate: vi.fn(), isPending: false }),
}))

import { JournalRelicsTab, chainProgressLabel } from '#journal/relics-tab'

describe('Journal « Reliques » tab (slice 050)', () => {
  it('lists the relics the player knows of, chain progress, copies left, held copies and « ??? » powers', () => {
    render(<JournalRelicsTab />)
    expect(screen.getByRole('heading', { name: 'Le Prisme Ostrel' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'La Boussole-Mère' })).toBeInTheDocument()
    expect(screen.getByText('À reconstituer au Reliquaire · Étape 4 / 6')).toBeInTheDocument()
    expect(screen.getByText('À reconstituer au Reliquaire · Récit complet')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByText('Cendrelune')).toBeInTheDocument()
    expect(screen.getByText('Effet inconnu')).toBeInTheDocument()
    // The catalogue never offers « Activer »: powers are used from the city panel.
    expect(screen.queryByRole('button', { name: /Activer/ })).toBeNull()
  })

  it('labels the chain progress', () => {
    const [ prism, compass ] = relicData().catalogue
    expect(chainProgressLabel(prism)).toBe('Récit complet')
    expect(chainProgressLabel(compass)).toBe('Étape 4 / 6')
    expect(chainProgressLabel({ ...compass, chain: { ...compass.chain, status: 'not_started', step: 0 } })).toBe('Récit non commencé')
  })
})
