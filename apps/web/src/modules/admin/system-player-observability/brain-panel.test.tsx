import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AdminSystemPlayerBrain } from '@eoneom/api-client'

import { SystemPlayerBrainPanel } from './brain-panel'
import { formatAiLabel } from './labels'

const brain: AdminSystemPlayerBrain = {
  goals: [
    {
      code: 'found_city',
      priority: 85,
      status: 'saving',
      reason: '[u:assembler] verrouillé · site (12, 40)',
      next_step: '[b:cloning_factory] 4 · Core I (fondateur)',
      chain: [
        { label: '[b:cloning_factory] 4', met: false, missing: 'niveau 3/4' },
        { label: '[b:cloning_factory] 5', met: false, missing: 'niveau 3/5' },
      ],
    },
    {
      code: 'defend',
      priority: 1000,
      status: 'done',
      reason: 'aucune menace',
      next_step: null,
      chain: [],
    },
  ],
  pacing: {
    reference: null,
    targets: { cities: 2, outposts: 11, building_levels: 60, army_power: 12 },
    current: { cities: 1, outposts: 7, building_levels: 70, army_power: 5 },
    computed_at: 0,
  },
  decisions: [
    { at: 0, goal: 'expand_outposts', label: 'avant-poste (5, 6) [plain] score 1.20', result: 'success' },
    { at: 0, goal: 'army', label: '3 × [u:prime_unit] · Core I (armée)', result: 'skipped', reason: 'ressources insuffisantes' },
  ],
  reserved_city_site: { x: 12, y: 40 },
  threats: [],
  attackers: [ { name: 'Pillard', attacks: 2, last_at: 0, captured: true } ],
  abandoned: [ { coordinates: { x: 3, y: 4 }, reason: 'sans collecteur depuis 48 h', at: 0 } ],
}

describe('SystemPlayerBrainPanel (slice 058 §9)', () => {
  it('translates the code tokens of the AI labels', () => {
    expect(formatAiLabel('[b:cloning_factory] 4 · [t:architecture] 2 · [u:harvester] · [r:plastic]')).toBe('Usine de clonage 4 · Architecture 2 · Moissonneur · Plastique')
  })

  it('shows the open goals with their status, the chain, the pacing and the memory', () => {
    render(<SystemPlayerBrainPanel brain={brain} />)

    const goals = screen.getByRole('region', { name: 'Objectifs' })
    expect(goals).toHaveTextContent('Épargne')
    expect(goals).toHaveTextContent('Fonder une ville')
    expect(goals).toHaveTextContent('Prochaine étape : Usine de clonage 4 · Core I (fondateur)')
    expect(goals).toHaveTextContent('Atteints : Défendre')
    const chain = screen.getByRole('region', { name: 'Chaînes' })
    expect(within(chain).getAllByRole('listitem')).toHaveLength(2)
    expect(chain).toHaveTextContent('Usine de clonage 5 — niveau 3/5')
    expect(screen.getByRole('region', { name: 'Rythme' })).toHaveTextContent('aucun joueur humain, référence fixe')
    const memory = screen.getByRole('region', { name: 'Mémoire' })
    expect(memory).toHaveTextContent('Site de ville réservé : (12, 40)')
    expect(memory).toHaveTextContent('Pillard ×2 (a pris une position)')
    expect(memory).toHaveTextContent('sans collecteur depuis 48 h')
    expect(screen.getByText(/Dernières décisions \(2\)/)).toBeInTheDocument()
  })

  it('waits for the first tick without a brain', () => {
    render(<SystemPlayerBrainPanel />)
    expect(screen.getByText(/en attente du premier tick IA/)).toBeInTheDocument()
  })
})
