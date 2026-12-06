import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { BUILDING_UPGRADE_QUEUE_LIMIT, BuildingCode } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  data: undefined as unknown,
  cancel: vi.fn(),
  cancelQueued: vi.fn(),
  reorder: vi.fn(),
}))

vi.mock('#building/hooks', () => ({
  useListBuildings: () => ({ data: mocks.data }),
  useCancelBuildingUpgrade: () => ({ mutate: mocks.cancel }),
  useCancelQueuedBuildingUpgrade: () => ({ mutate: mocks.cancelQueued }),
  useReorderBuildingQueue: () => ({ mutate: mocks.reorder }),
}))

import { BuildingQueuePanel } from '#building/list/queue'

const queued = (id: string, building_code: BuildingCode) => ({ id, building_code, start_at: Date.now(), finish_at: Date.now() + 60_000, duration_seconds: 60 })

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.data = undefined
})

describe('« Construction » queue panel (slice 007)', () => {
  it('says nothing is being built before the list loads', () => {
    render(<BuildingQueuePanel cityId="c1" />)

    expect(screen.getByRole('region')).toHaveTextContent(`Aucune construction en cours · File 0/${BUILDING_UPGRADE_QUEUE_LIMIT}`)
  })

  it('shows the running upgrade and the queued levels projected after it', () => {
    mocks.data = {
      buildings: [
        { code: BuildingCode.MUSHROOM_FARM, level: 3, upgrade_at: Date.now() + 60_000, upgrade_started_at: Date.now() - 60_000 },
        { code: BuildingCode.RECYCLING_PLANT, level: 1 },
      ],
      upgrade_queue: [ queued('q1', BuildingCode.MUSHROOM_FARM), queued('q2', BuildingCode.RECYCLING_PLANT) ],
    }

    render(<BuildingQueuePanel cityId="c1" />)

    expect(screen.getByText('Construction en cours')).toBeInTheDocument()
    expect(screen.getByText('→ niveau 4')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Déplacer Ferme à champignons niveau 5' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Déplacer Centre de recyclage niveau 2' })).toBeInTheDocument()
    expect(screen.getByText(`2/${BUILDING_UPGRADE_QUEUE_LIMIT}`)).toBeInTheDocument()
  })

  it('cancels the running upgrade after confirmation, a queued one at once, and reorders the queue', () => {
    mocks.data = {
      buildings: [
        { code: BuildingCode.MUSHROOM_FARM, level: 3, upgrade_at: Date.now() + 60_000, upgrade_started_at: Date.now() - 60_000 },
        { code: BuildingCode.RECYCLING_PLANT, level: 1 },
      ],
      upgrade_queue: [ queued('q1', BuildingCode.MUSHROOM_FARM), queued('q2', BuildingCode.RECYCLING_PLANT) ],
    }
    render(<BuildingQueuePanel cityId="c1" />)

    const second = screen.getByRole('button', { name: 'Déplacer Centre de recyclage niveau 2' }).closest('li') as HTMLElement
    fireEvent.click(within(second).getByRole('button', { name: 'Annuler' }))
    fireEvent.click(within(second).getByRole('button', { name: 'Monter' }))
    expect(mocks.cancelQueued).toHaveBeenCalledWith('q2')
    expect(mocks.reorder).toHaveBeenCalledWith([ 'q2', 'q1' ])

    const [ cancelRunning ] = screen.getAllByRole('button', { name: 'Annuler' })
    fireEvent.click(cancelRunning)
    expect(screen.getByText('Vous récupérez 50 % du coût.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Confirmer/ }))
    expect(mocks.cancel).toHaveBeenCalledTimes(1)
  })
})
