import React, { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TroopCode } from '@eoneom/api-client'

const state = vi.hoisted(() => ({
  troops: [] as unknown[],
  queue: undefined as { queue: unknown[], limit: number } | undefined,
  recruit: vi.fn(),
}))

vi.mock('#troop/hooks', () => ({
  useListCityTroops: () => ({ data: state.troops }),
  useCityRecruitQueue: () => ({ data: state.queue }),
  useRecruitTroop: () => ({ mutate: state.recruit, isPending: false }),
}))

import { TroopDetailsRecruit } from './index'

const troop = { code: TroopCode.EXPLORER } as never

/** The recruit row with its count kept like the details panel does. */
const Harness: React.FC<{ canRecruit: boolean }> = ({ canRecruit }) => {
  const [ count, setCount ] = useState(1)
  return <TroopDetailsRecruit cityId="c1" troop={troop} count={count} onChange={setCount} canRecruit={canRecruit} />
}

const recruiting = { code: TroopCode.SETTLER, ongoing_recruitment: { count: 2, finish_at: Date.now() + 1000 } }

describe('troop recruit row', () => {
  beforeEach(() => {
    state.troops = [ { code: TroopCode.EXPLORER, count: 0, ongoing_recruitment: null } ]
    state.queue = { queue: [], limit: 2 }
    state.recruit.mockClear()
  })

  it('recruits the typed count and goes back to one', async () => {
    const user = userEvent.setup()
    render(<Harness canRecruit />)

    const quantity = screen.getByRole('spinbutton')
    fireEvent.change(quantity, { target: { value: '12' } })
    await user.click(screen.getByRole('button', { name: 'Recruter' }))

    expect(state.recruit).toHaveBeenCalledWith({ code: TroopCode.EXPLORER, count: 12 })
    expect(quantity).toHaveValue(1)
  })

  it('reads an invalid quantity as one', () => {
    render(<Harness canRecruit />)

    const quantity = screen.getByRole('spinbutton')
    fireEvent.change(quantity, { target: { value: '0' } })
    expect(quantity).toHaveValue(1)
    fireEvent.change(quantity, { target: { value: 'abc' } })
    expect(quantity).toHaveValue(1)
  })

  it('follows the caller when recruiting is not possible', () => {
    render(<Harness canRecruit={false} />)

    expect(screen.getByRole('button', { name: 'Recruter' })).toBeDisabled()
  })

  it('adds to the queue during a recruitment, until the queue is full', () => {
    state.troops = [ recruiting ]
    const { rerender } = render(<Harness canRecruit={false} />)
    expect(screen.getByRole('button', { name: 'Ajouter à la file' })).toBeEnabled()

    state.queue = { queue: [ {}, {} ], limit: 2 }
    rerender(<Harness canRecruit={false} />)
    expect(screen.getByRole('button', { name: 'Ajouter à la file' })).toBeDisabled()
  })

  it('hides the row during a recruitment without a queue slot', () => {
    state.troops = [ recruiting ]
    state.queue = { queue: [], limit: 0 }
    const { container } = render(<Harness canRecruit />)

    expect(container).toBeEmptyDOMElement()
  })
})
