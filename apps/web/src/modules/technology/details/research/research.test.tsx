import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RESEARCH_QUEUE_LIMIT, TechnologyCode } from '@eoneom/api-client'

const state = vi.hoisted(() => ({
  city: null as Record<string, unknown> | null,
  list: undefined as { technologies: unknown[], research_queue?: unknown[] } | undefined,
  requirementMet: true,
  research: vi.fn(),
}))

vi.mock('#city/hooks', () => ({ useGetCity: () => ({ data: state.city }) }))
vi.mock('#technology/hooks', () => ({
  useListTechnologies: () => ({ data: state.list }),
  useResearchTechnology: () => ({ mutate: state.research, isPending: false }),
}))
vi.mock('#requirement/hook', () => ({ useRequirement: () => ({ isRequirementMet: state.requirementMet }) }))

import { TechnologyDetailsResearch } from './index'

const technology = {
  code: TechnologyCode.ARCHITECTURE,
  research_cost: { plastic: 500, mushroom: 200, plasma: 0, duration: 60 },
  requirement: { buildings: [], technologies: [] },
} as never

describe('technology research button', () => {
  beforeEach(() => {
    state.city = { plastic: 1000, mushroom: 1000, plasma: 0 }
    state.list = { technologies: [ { code: TechnologyCode.ARCHITECTURE, level: 1 } ], research_queue: [] }
    state.requirementMet = true
    state.research.mockClear()
  })

  it('researches the technology when nothing runs and the city can pay', async () => {
    const user = userEvent.setup()
    render(<TechnologyDetailsResearch cityId="c1" technology={technology} />)

    await user.click(screen.getByRole('button', { name: 'Rechercher' }))

    expect(state.research).toHaveBeenCalledWith(TechnologyCode.ARCHITECTURE)
  })

  it('refuses without the resources, the requirements or a known city', () => {
    state.city = { plastic: 499, mushroom: 1000, plasma: 0 }
    const { rerender } = render(<TechnologyDetailsResearch cityId="c1" technology={technology} />)
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeDisabled()

    state.city = { plastic: 1000, mushroom: 1000, plasma: 0 }
    state.requirementMet = false
    rerender(<TechnologyDetailsResearch cityId="c1" technology={technology} />)
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeDisabled()

    state.requirementMet = true
    state.city = null
    rerender(<TechnologyDetailsResearch cityId="c1" technology={technology} />)
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeDisabled()
  })

  it('queues behind a running research, whatever the stock, until the queue is full', () => {
    state.city = { plastic: 0, mushroom: 0, plasma: 0 }
    state.list = { technologies: [ { code: TechnologyCode.OUTPOST_LOGISTICS, level: 0, research_at: Date.now() + 1000 } ], research_queue: [] }
    const { rerender } = render(<TechnologyDetailsResearch cityId="c1" technology={technology} />)
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeEnabled()

    state.list = { ...state.list, research_queue: Array.from({ length: RESEARCH_QUEUE_LIMIT }, (_, index) => ({ id: `q${index}` })) }
    rerender(<TechnologyDetailsResearch cityId="c1" technology={technology} />)
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeDisabled()
  })

  it('stops « Météorologie » at level 3, counting the running and queued levels (slice 076)', () => {
    const meteorology = { ...technology as object, code: TechnologyCode.METEOROLOGY } as never
    state.list = { technologies: [ { code: TechnologyCode.METEOROLOGY, level: 3 } ], research_queue: [] }
    const { rerender } = render(<TechnologyDetailsResearch cityId="c1" technology={meteorology} />)
    expect(screen.getByRole('button', { name: 'Niveau maximum' })).toBeDisabled()

    state.list = { technologies: [ { code: TechnologyCode.METEOROLOGY, level: 1, research_at: Date.now() + 1000 } ], research_queue: [ { id: 'q1', technology_code: TechnologyCode.METEOROLOGY } ] }
    rerender(<TechnologyDetailsResearch cityId="c1" technology={meteorology} />)
    expect(screen.getByRole('button', { name: 'Niveau maximum' })).toBeDisabled()

    state.list = { technologies: [ { code: TechnologyCode.METEOROLOGY, level: 2 } ], research_queue: [] }
    rerender(<TechnologyDetailsResearch cityId="c1" technology={meteorology} />)
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeEnabled()
  })

  it('is disabled before the list is loaded only when the city cannot pay', () => {
    state.list = undefined
    render(<TechnologyDetailsResearch cityId="c1" technology={technology} />)

    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeEnabled()
  })
})
