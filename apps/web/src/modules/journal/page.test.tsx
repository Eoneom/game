import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { JournalDataResponse } from '@eoneom/api-client'

const state = vi.hoisted(() => ({
  journal: undefined as JournalDataResponse | undefined,
  navigate: vi.fn(),
  markOpened: vi.fn(),
}))

const opened = (overrides: Partial<JournalDataResponse> = {}): JournalDataResponse => ({
  visible: true,
  opened: true,
  relics_tab: false,
  arcs: [
    {
      id: 'before',
      title: 'Le monde d\'avant',
      kind: 'lore',
      complete: false,
      found: 2,
      chain: null,
      fragments: [
        { id: 'frag.before.2', order: 2, title: 'Compagnon pense à tout', acquired_at: 100, unread: true },
        { id: 'frag.before.5', order: 5, title: 'Lettre à Mila', acquired_at: 200, unread: false },
      ],
    },
  ],
  unread_count: 1,
  ...overrides,
})

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => state.navigate,
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#expedition/hooks', () => ({
  useJournal: () => ({ data: state.journal, isPending: false }),
  useMarkJournalOpened: () => ({ mutate: state.markOpened }),
  useJournalFragment: (id?: string) => ({
    data: id ? { id, arc: 'before', order: 2, title: 'Compagnon pense à tout', source: 'Affiche publicitaire, An −29', text: 'COMPAGNON PENSE À TOUT.', acquired_at: 0, site_event_id: null, relic_hint: null, next_fragment_id: null } : undefined,
    error: null,
    isPending: false,
  }),
}))
vi.mock('#journal/relics-tab', () => ({
  JournalRelicsTab: () => <p>Catalogue des reliques</p>,
  ChainRelicBlock: () => <p>Bloc relique</p>,
}))

import { JournalPage, arcRows } from '#journal/page'

const fragment = (order: number) => ({ id: `f${order}`, order, title: `Fragment ${order}`, acquired_at: order, unread: false })
const kinds = (orders: number[], complete = false) => arcRows({ fragments: orders.map(fragment), complete })
  .map(row => row.kind === 'owned' ? row.fragment.order : row.kind === 'gap' ? '…' : 'complet')

describe('JournalPage (slices 049, 059)', () => {
  beforeEach(() => {
    state.journal = opened()
    state.navigate.mockReset()
    state.markOpened.mockReset()
  })

  it('lists discovered arcs with the found count, gaps « … » and never a total', async () => {
    const onSelect = vi.fn()
    render(<JournalPage onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: /Le monde d'avant\s*2 fragments$/ })).toBeInTheDocument()
    expect(screen.queryByText(/\d+ \/ \d+/)).not.toBeInTheDocument()
    expect(screen.queryByText('Fragment manquant')).not.toBeInTheDocument()
    expect(screen.queryByText('???')).not.toBeInTheDocument()
    // order 2 then 5: a gap before 2 and between 2 and 5, nothing after the last one.
    expect(screen.getAllByLabelText('Lacune')).toHaveLength(2)
    expect(screen.queryByText('Complet')).not.toBeInTheDocument()
    expect(screen.getByLabelText('non lu')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Compagnon pense à tout/ }))
    expect(onSelect).toHaveBeenCalledWith({ arc: 'before', fragment: 'frag.before.2' })
  })

  it('builds rows from the order: gaps where it jumps, « Complet » only when complete', () => {
    expect(kinds([ 1, 2, 5 ])).toEqual([ 1, 2, '…', 5 ])
    expect(kinds([ 3 ])).toEqual([ '…', 3 ])
    expect(kinds([ 1, 2, 3 ])).toEqual([ 1, 2, 3 ])
    expect(kinds([ 1, 2, 3 ], true)).toEqual([ 1, 2, 3, 'complet' ])
  })

  it('reads a fragment with its source line', () => {
    render(<JournalPage arcId="before" fragmentId="frag.before.2" onSelect={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Compagnon pense à tout' })).toBeInTheDocument()
    expect(screen.getByText('Affiche publicitaire, An −29')).toBeInTheDocument()
    expect(screen.getByText('COMPAGNON PENSE À TOUT.')).toBeInTheDocument()
  })

  it('redirects to the city dashboard while the Journal is hidden', () => {
    state.journal = { visible: false, opened: false, relics_tab: false, arcs: [], unread_count: 0 }
    const { container } = render(<JournalPage onSelect={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
    expect(state.navigate).toHaveBeenCalledWith({ to: '/city/c1/base', replace: true })
  })

  it('shows the « Reliques » tab only once a relic clue exists', async () => {
    const { unmount } = render(<JournalPage tab="relics" onSelect={vi.fn()} />)
    expect(screen.queryByRole('tab', { name: 'Reliques' })).not.toBeInTheDocument()
    expect(screen.queryByText('Catalogue des reliques')).not.toBeInTheDocument()
    unmount()
    state.journal = opened({ relics_tab: true })
    const onSelect = vi.fn()
    render(<JournalPage tab="relics" onSelect={onSelect} />)
    expect(screen.getByRole('tab', { name: 'Reliques' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Catalogue des reliques')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Récits' }))
    expect(onSelect).toHaveBeenCalledWith({})
  })

  it('shows the opening page the first time, marks it opened once, then lands on the arc of the first fragment', async () => {
    state.journal = opened({
      opened: false,
      arcs: [
        { id: 'before', title: 'Le monde d\'avant', kind: 'lore', complete: false, found: 1, chain: null, fragments: [ fragment(4) ] },
        { id: 'mother_compass', title: 'La Boussole-Mère', kind: 'chain', complete: false, found: 1, chain: { relic: 'mother_compass', acquisition: 'rebuild', status: 'in_progress', open_site: null }, fragments: [ { ...fragment(1), acquired_at: 0 } ] },
      ],
    })
    const onSelect = vi.fn()
    const { rerender } = render(<JournalPage onSelect={onSelect} />)
    expect(screen.getByRole('heading', { name: 'Le carnet' })).toBeInTheDocument()
    expect(screen.getByText(/Le carnet était coincé sous une dalle, emballé dans un sac étanche\./)).toBeInTheDocument()
    expect(screen.getByText(/Peut-être qu'à la fin, quelqu'un comprendra ce qui s'est passé ici\./)).toBeInTheDocument()
    expect(state.markOpened).toHaveBeenCalledTimes(1)
    // The server answered: the page stays until the player moves on.
    state.journal = { ...state.journal, opened: true }
    rerender(<JournalPage onSelect={onSelect} />)
    expect(screen.getByRole('heading', { name: 'Le carnet' })).toBeInTheDocument()
    expect(state.markOpened).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir le carnet' }))
    expect(onSelect).toHaveBeenCalledWith({ arc: 'mother_compass' })
  })

  it('rereads the opening page from the « Le carnet » link without marking it again', async () => {
    const onSelect = vi.fn()
    const { rerender } = render(<JournalPage onSelect={onSelect} />)
    expect(screen.queryByRole('heading', { name: 'Le carnet' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Le carnet' }))
    expect(onSelect).toHaveBeenCalledWith({ carnet: true })
    rerender(<JournalPage carnet onSelect={onSelect} />)
    expect(screen.getByRole('heading', { name: 'Le carnet' })).toBeInTheDocument()
    expect(state.markOpened).not.toHaveBeenCalled()
  })
})
