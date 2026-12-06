import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { RESEARCH_QUEUE_LIMIT, TechnologyCode } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  data: undefined as unknown,
  cancel: vi.fn(),
  cancelQueued: vi.fn(),
  reorder: vi.fn(),
}))

vi.mock('#technology/hooks', () => ({
  useListTechnologies: () => ({ data: mocks.data }),
  useCancelTechnology: () => ({ mutate: mocks.cancel }),
  useCancelQueuedTechnologyResearch: () => ({ mutate: mocks.cancelQueued }),
  useReorderTechnologyQueue: () => ({ mutate: mocks.reorder }),
}))

import { TechnologyQueuePanel } from '#technology/list/queue'

const queued = (id: string, technology_code: TechnologyCode, city_name: string) => ({
  id,
  technology_code,
  city_name,
  start_at: Date.now(),
  finish_at: Date.now() + 60_000,
  duration_seconds: 60,
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.data = undefined
})

describe('« Recherche » queue panel', () => {
  it('says nothing is being researched before the list loads', () => {
    render(<TechnologyQueuePanel cityId="c1" />)

    expect(screen.getByRole('region')).toHaveTextContent(`Aucune recherche en cours · File 0/${RESEARCH_QUEUE_LIMIT}`)
  })

  it('shows the running research and the player-wide queue with the city of each row, and acts on it', () => {
    mocks.data = {
      technologies: [
        { code: TechnologyCode.ARCHITECTURE, level: 1, research_at: Date.now() + 60_000, research_started_at: Date.now() - 60_000 },
        { code: TechnologyCode.REPLICATION_CATALYST, level: 0 },
      ],
      research_queue: [ queued('q1', TechnologyCode.ARCHITECTURE, 'Ville Nord'), queued('q2', TechnologyCode.REPLICATION_CATALYST, 'Ville Sud') ],
    }
    render(<TechnologyQueuePanel cityId="c1" />)

    expect(screen.getByText('Recherche en cours')).toBeInTheDocument()
    expect(screen.getByText('→ niveau 2')).toBeInTheDocument()
    const first = screen.getByRole('button', { name: 'Déplacer Architecture niveau 3' }).closest('li') as HTMLElement
    const second = screen.getByRole('button', { name: 'Déplacer Catalyseur de réplication niveau 1' }).closest('li') as HTMLElement
    expect(first).toHaveTextContent('· Ville Nord')
    expect(second).toHaveTextContent('· Ville Sud')

    fireEvent.click(within(first).getByRole('button', { name: 'Descendre' }))
    fireEvent.click(within(first).getByRole('button', { name: 'Annuler' }))
    expect(mocks.reorder).toHaveBeenCalledWith([ 'q2', 'q1' ])
    expect(mocks.cancelQueued).toHaveBeenCalledWith('q1')

    fireEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0])
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/ }))
    expect(mocks.cancel).toHaveBeenCalledTimes(1)
  })
})
