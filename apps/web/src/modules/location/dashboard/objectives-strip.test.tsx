import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ObjectiveOverviewDataResponse, ObjectiveView } from '@eoneom/api-client'

let overview: ObjectiveOverviewDataResponse | undefined
const claim = vi.fn()
const claimAll = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search, className }: {
    children: React.ReactNode
    to: string
    search?: Record<string, string>
    className?: string
  }) => <a className={className} href={search ? `${to}?${new URLSearchParams(search).toString()}` : to}>{children}</a>,
}))
vi.mock('#objective/hooks', () => ({
  useObjectiveOverview: () => ({ data: overview, isError: false, refetch: vi.fn() }),
  useClaimObjective: () => ({ mutate: claim, isPending: false }),
  useClaimAllObjectives: () => ({ mutate: claimAll, isPending: false }),
}))
vi.mock('#city/hooks', () => ({
  useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Nouvelle-Rouille' }, { id: 'c2', name: 'Cendre' } ], count_limit: 3 } }),
}))

import { ObjectivesStrip } from './objectives-strip'

const objective = (overrides: Partial<ObjectiveView> = {}): ObjectiveView => ({
  id: 'o1',
  kind: 'guide',
  code: 'guide_scouts',
  status: 'active',
  progress: { current: 2, target: 3 },
  reward: { plastic: 800, mushroom: 800 },
  skippable_at: null,
  expires_at: null,
  position: { index: 9, total: 23 },
  chain_code: null,
  assigned_at: 0,
  completed_at: null,
  claimed_at: null,
  world_event_id: null,
  story: null,
  ...overrides,
})

const panel = (overrides: Partial<ObjectiveOverviewDataResponse> = {}): ObjectiveOverviewDataResponse => ({
  guide: { current: objective(), done: 8, total: 23, finished: false, closed: [] },
  daily: { period_end: Date.now() + 3_600_000, reroll_available: true, tasks: [] },
  weekly: { period_end: Date.now() + 86_400_000, tasks: [] },
  story: [],
  rewards: [],
  claimable_count: 0,
  ...overrides,
})

describe('ObjectivesStrip (slice 052)', () => {
  beforeEach(() => {
    claim.mockReset()
    claimAll.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the current Guide step with its progress and reward, linked to /objectives', () => {
    overview = panel()
    render(<ObjectivesStrip location={{ kind: 'city', id: 'c1' }} />)
    const strip = screen.getByRole('region', { name: /Objectifs/ })
    expect(within(strip).getByRole('link', { name: /Objectifs/ })).toHaveAttribute('href', '/objectives')
    expect(strip).toHaveTextContent('Étape 9/23 · Premiers éclaireurs')
    expect(within(strip).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')
    expect(strip).toHaveTextContent('2 / 3')
    expect(within(strip).queryByRole('button', { name: 'Récupérer' })).not.toBeInTheDocument()
  })

  it('claims a completed step into the dashboard\'s city', async () => {
    overview = panel({ guide: { current: objective({ status: 'completed', progress: { current: 3, target: 3 } }), done: 8, total: 23, finished: false, closed: [] } })
    render(<ObjectivesStrip location={{ kind: 'city', id: 'c1' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Récupérer' }))
    expect(claim).toHaveBeenCalledWith({ objective_id: 'o1', city_id: 'c1' })
  })

  it('opens the city select first on an outpost dashboard', async () => {
    overview = panel({ guide: { current: objective({ status: 'completed' }), done: 8, total: 23, finished: false, closed: [] } })
    render(<ObjectivesStrip location={{ kind: 'outpost', id: 'o9' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Récupérer' }))
    expect(claim).not.toHaveBeenCalled()
    await userEvent.selectOptions(screen.getByLabelText('Ville'), 'c2')
    await userEvent.click(screen.getByRole('button', { name: 'Récupérer' }))
    expect(claim).toHaveBeenCalledWith({ objective_id: 'o1', city_id: 'c2' })
  })

  it('switches to the day\'s and week\'s tasks once the Guide is finished', async () => {
    overview = panel({
      guide: { current: null, done: 21, total: 23, finished: true, closed: [] },
      daily: {
        period_end: Date.now() + 3_600_000,
        reroll_available: true,
        tasks: [
          objective({ id: 't1', kind: 'daily', code: 'task_build', status: 'completed' }),
          objective({ id: 't2', kind: 'daily', code: 'task_research', status: 'claimed' }),
          objective({ id: 't3', kind: 'daily', code: 'task_trade' }),
        ],
      },
      weekly: { period_end: Date.now() + 86_400_000, tasks: [ objective({ id: 't4', kind: 'weekly', code: 'task_build', status: 'completed' }), objective({ id: 't5', kind: 'weekly' }), objective({ id: 't6', kind: 'weekly' }) ] },
    })
    render(<ObjectivesStrip location={{ kind: 'city', id: 'c1' }} />)
    const strip = screen.getByRole('region', { name: /Objectifs/ })
    expect(strip).toHaveTextContent('Tâches du jour 2 / 3 · Semaine 1 / 3')
    expect(within(strip).getByRole('link', { name: /Objectifs/ })).toHaveAttribute('href', '/objectives?tab=tasks')
    await userEvent.click(within(strip).getByRole('button', { name: 'Récupérer (2)' }))
    expect(claimAll).toHaveBeenCalledWith({ city_id: 'c1' })
  })
})
