import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DefenseCode, type DefenseListDataResponse, type DefenseListEntry } from '@eoneom/api-client'

const state = vi.hoisted(() => ({
  city: null as Record<string, unknown> | null,
  defenses: undefined as Partial<DefenseListDataResponse> | undefined,
  requirementMet: true,
  build: vi.fn(),
}))

vi.mock('#city/hooks', () => ({ useGetCity: () => ({ data: state.city }) }))
vi.mock('#defense/hooks', () => ({
  useCityDefenses: () => ({ data: state.defenses }),
  useBuildDefense: () => ({ mutate: state.build, isPending: false }),
}))
vi.mock('#requirement/hook', () => ({ useRequirement: () => ({ isRequirementMet: state.requirementMet }) }))
vi.mock('#requirement/index', () => ({ Requirement: () => null }))
vi.mock('#cost/index', () => ({
  Cost: (props: { plastic: number, mushroom: number, plasma: number, duration: number }) => (
    <p data-testid="cost">{`${props.plastic}/${props.mushroom}/${props.plasma}/${props.duration}`}</p>
  ),
}))

import { DefenseDetails } from './index'

const turret: DefenseListEntry = {
  code: DefenseCode.TURRET,
  count: 7,
  points: 10,
  attack: 40,
  life: 120,
  armed: true,
  cost: { plastic: 100, mushroom: 50, plasma: 5, duration: 60 },
  requirement: { buildings: [], technologies: [] },
}

const rich = { plastic: 100_000, mushroom: 100_000, plasma: 100_000 }

const defenses = (overrides: Partial<DefenseListDataResponse> = {}): Partial<DefenseListDataResponse> => ({
  capacity: { total: 100, used: 30, queued: 20 },
  ongoing_build: null,
  build_queue: [],
  build_queue_limit: 0,
  ...overrides,
} as Partial<DefenseListDataResponse>)

describe('defense details', () => {
  beforeEach(() => {
    state.city = { ...rich }
    state.defenses = defenses()
    state.requirementMet = true
    state.build.mockClear()
  })

  it('shows the free capacity as the maximum, the cost of the batch and the defense stats', () => {
    render(<DefenseDetails cityId="c1" defense={turret} />)

    expect(screen.getByRole('heading', { name: 'Tourelle' })).toBeInTheDocument()
    expect(screen.getByText('Quantité (max 5)')).toBeInTheDocument()
    expect(screen.getByTestId('cost')).toHaveTextContent('100/50/5/60')
    expect(screen.getByText('Armée')).toBeInTheDocument()
    expect(screen.getByText('Dans la ville :')).toHaveTextContent('7')

    const quantity = screen.getByRole('spinbutton')
    fireEvent.change(quantity, { target: { value: '3' } })
    expect(screen.getByTestId('cost')).toHaveTextContent('300/150/15/180')
  })

  it('builds the chosen count and goes back to one', async () => {
    const user = userEvent.setup()
    render(<DefenseDetails cityId="c1" defense={turret} />)

    const quantity = screen.getByRole('spinbutton')
    fireEvent.change(quantity, { target: { value: '4' } })
    await user.click(screen.getByRole('button', { name: 'Construire' }))

    expect(state.build).toHaveBeenCalledWith({ code: DefenseCode.TURRET, count: 4 })
    expect(quantity).toHaveValue(1)
  })

  it('reads an invalid quantity as one', () => {
    render(<DefenseDetails cityId="c1" defense={turret} />)

    const quantity = screen.getByRole('spinbutton')
    fireEvent.change(quantity, { target: { value: '-4' } })
    expect(quantity).toHaveValue(1)
    fireEvent.change(quantity, { target: { value: '' } })
    expect(quantity).toHaveValue(1)
  })

  it('refuses a batch above the free capacity', () => {
    render(<DefenseDetails cityId="c1" defense={turret} />)

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '6' } })

    expect(screen.getByRole('button', { name: 'Construire' })).toBeDisabled()
  })

  it('refuses to build without the resources or the requirements', () => {
    state.city = { plastic: 99, mushroom: 100_000, plasma: 100_000 }
    const { rerender } = render(<DefenseDetails cityId="c1" defense={turret} />)
    expect(screen.getByRole('button', { name: 'Construire' })).toBeDisabled()

    state.city = { ...rich }
    state.requirementMet = false
    rerender(<DefenseDetails cityId="c1" defense={{ ...turret }} />)
    expect(screen.getByRole('button', { name: 'Construire' })).toBeDisabled()
  })

  it('says the wall is full when not even one unit fits', () => {
    state.defenses = defenses({ capacity: { total: 50, used: 45, queued: 0 } })
    render(<DefenseDetails cityId="c1" defense={turret} />)

    expect(screen.getByText('Quantité (max 0)')).toBeInTheDocument()
    expect(screen.getByText('Capacité de l\'enceinte atteinte : améliorez l\'enceinte.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Construire' })).toBeDisabled()
  })

  it('adds to the queue while a batch is built, until the queue is full', () => {
    const ongoing = { defense_code: DefenseCode.TURRET, count: 1 } as never
    state.city = { plastic: 0, mushroom: 0, plasma: 0 }
    state.defenses = defenses({ ongoing_build: ongoing, build_queue: [], build_queue_limit: 2 })
    const { rerender } = render(<DefenseDetails cityId="c1" defense={turret} />)
    expect(screen.getByRole('button', { name: 'Ajouter à la file' })).toBeEnabled()

    state.defenses = defenses({ ongoing_build: ongoing, build_queue: [ {}, {} ] as never, build_queue_limit: 2 })
    rerender(<DefenseDetails cityId="c1" defense={{ ...turret }} />)
    expect(screen.getByRole('button', { name: 'Ajouter à la file' })).toBeDisabled()
  })

  it('blocks building in an occupied city', () => {
    state.city = { ...rich, occupation: { id: 'o1' } }
    render(<DefenseDetails cityId="c1" defense={turret} />)

    expect(screen.getByRole('status')).toHaveTextContent('Ville occupée : construction des défenses bloquée')
    expect(screen.getByRole('button', { name: 'Construire' })).toBeDisabled()
  })

  it('shows the attack per round of a varying defense and an unarmed one without life', () => {
    render(<DefenseDetails cityId="c1" defense={{ ...turret, code: DefenseCode.MINEFIELD, armed: false, life: 0, attack_by_round: [ 50, 40, 30, 20, 10 ] }} />)

    expect(screen.getByText(/Attaque par tour/)).toHaveTextContent('50 / 40 / 30 / 20 / 10')
    expect(screen.getByText('Non armée')).toBeInTheDocument()
    expect(screen.getByText('Vie')).toHaveTextContent('—')
  })

  it('assumes no capacity before the list is loaded', () => {
    state.defenses = undefined
    render(<DefenseDetails cityId="c1" defense={turret} />)

    expect(screen.getByText('Quantité (max 0)')).toBeInTheDocument()
  })
})
