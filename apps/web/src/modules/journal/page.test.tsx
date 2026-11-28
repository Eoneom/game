import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { JournalDataResponse } from '@eoneom/api-client'

const journal: JournalDataResponse = {
  arcs: [
    {
      id: 'before',
      title: 'Le monde d\'avant',
      kind: 'lore',
      locked: false,
      owned: 1,
      total: 3,
      chain: null,
      fragments: [ { id: 'frag.before.2', order: 2, title: 'Compagnon pense à tout', acquired_at: 0, unread: true } ],
    },
    { id: 'last_years', title: 'Les dernières années', kind: 'lore', locked: true, owned: 0, total: 8, chain: null, fragments: [] },
  ],
  unread_count: 1,
}

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => null }))
vi.mock('#expedition/hooks', () => ({
  useJournal: () => ({ data: journal, isPending: false }),
  useJournalFragment: (id?: string) => ({
    data: id ? { id, arc: 'before', order: 2, title: 'Compagnon pense à tout', source: 'Affiche publicitaire, An −29', text: 'COMPAGNON PENSE À TOUT.', acquired_at: 0, site_event_id: null, relic_hint: null, next_fragment_id: null } : undefined,
    error: null,
    isPending: false,
  }),
}))

import { JournalPage, arcSlots } from '#journal/page'

describe('JournalPage (slice 049)', () => {
  it('lists the arcs with progress, hides locked ones and never names missing fragments', async () => {
    const onSelect = vi.fn()
    render(<JournalPage onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: /Le monde d'avant.*1 \/ 3/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /\?\?\?.*0 \/ 8/ })).toBeInTheDocument()
    expect(screen.queryByText('Les dernières années')).not.toBeInTheDocument()
    expect(screen.getAllByText('Fragment manquant')).toHaveLength(2)
    expect(screen.getByLabelText('non lu')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Compagnon pense à tout/ }))
    expect(onSelect).toHaveBeenCalledWith({ arc: 'before', fragment: 'frag.before.2' })
  })

  it('reads a fragment with its source line', () => {
    render(<JournalPage arcId="before" fragmentId="frag.before.2" onSelect={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Compagnon pense à tout' })).toBeInTheDocument()
    expect(screen.getByText('Affiche publicitaire, An −29')).toBeInTheDocument()
    expect(screen.getByText('COMPAGNON PENSE À TOUT.')).toBeInTheDocument()
  })

  it('builds one slot per order', () => {
    expect(arcSlots(journal.arcs[0]).map(slot => slot.kind)).toEqual([ 'missing', 'owned', 'missing' ])
  })
})
