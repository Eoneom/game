import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FactionCode, MovementAction, type Coordinates } from '@eoneom/api-client'

vi.mock('#ui/coordinates-link', () => ({
  CoordinatesLink: ({ coordinates }: { coordinates: Coordinates }) => <a href="#">({coordinates.x}, {coordinates.y})</a>,
}))

import { MovementSendStepDestination } from './step-destination'
import type { LocationDirectory } from '#movement/location-label'
import type { DestinationInfo } from '#movement/api/destination'
import type { RecentTarget } from '#movement/send/recent-targets'

const NOW = Date.UTC(2026, 5, 1, 12)

const directory: LocationDirectory = {
  cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 10, y: 10 } }, { id: 'c2', name: 'Brume', coordinates: { x: 20, y: 30 } } ],
  outposts: [ { id: 'o1', coordinates: { x: 15, y: 16 } } ],
  allied_cities: [ { tag: 'ABC', name: 'Bastion', coordinates: { x: 50, y: 60 } } ],
}

const recent: RecentTarget[] = [
  { coordinates: { x: 77, y: 88 }, action: MovementAction.ATTACK, sent_at: NOW - 3_600_000 },
  { coordinates: { x: 10, y: 10 }, action: MovementAction.SPY, sent_at: NOW - 60_000 },
]

const onDestinationChange = vi.fn()
const onOriginChange = vi.fn()
const onNext = vi.fn()

const renderStep = (props: Partial<React.ComponentProps<typeof MovementSendStepDestination>> = {}) => render(
  <MovementSendStepDestination
    origin={{ kind: 'city', id: 'c1' }}
    originCoordinates={{ x: 10, y: 10 }}
    directory={directory}
    destination={null}
    destinationInfo={undefined}
    destinationLoading={false}
    recentTargets={recent}
    now={NOW}
    onDestinationChange={onDestinationChange}
    onOriginChange={onOriginChange}
    onNext={onNext}
    {...props}
  />,
)

describe('MovementSendStepDestination', () => {
  beforeEach(() => {
    onDestinationChange.mockClear()
    onOriginChange.mockClear()
    onNext.mockClear()
  })

  it('lists the quick picks without the origin cell and picks their coordinates', () => {
    renderStep()
    expect(screen.getByText('Saisissez des coordonnées ou choisissez une case ci-dessous.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Mes villes' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aube (10, 10)' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Brume (20, 30)' }))
    expect(onDestinationChange).toHaveBeenLastCalledWith({ x: 20, y: 30 })
    fireEvent.click(screen.getByRole('button', { name: 'Avant-poste (15, 16)' }))
    expect(onDestinationChange).toHaveBeenLastCalledWith({ x: 15, y: 16 })
    fireEvent.click(screen.getByRole('button', { name: '[ABC] Bastion (50, 60)' }))
    expect(onDestinationChange).toHaveBeenLastCalledWith({ x: 50, y: 60 })
    const recentButtons = screen.getAllByRole('button', { name: /Attaquer|Espionner/ })
    expect(recentButtons).toHaveLength(1)
    expect(recentButtons[0]).toHaveTextContent(/^\(77, 88\) — Attaquer, /)
    fireEvent.click(recentButtons[0])
    expect(onDestinationChange).toHaveBeenLastCalledWith({ x: 77, y: 88 })
  })

  it('hides the empty pick groups', () => {
    renderStep({ directory: { cities: directory.cities.slice(0, 1), outposts: [], allied_cities: [] }, recentTargets: [] })
    expect(screen.queryByRole('heading', { name: 'Mes villes' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Mes avant-postes' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Villes alliées' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Cibles récentes' })).not.toBeInTheDocument()
  })

  it('changes the origin to a city or an outpost', () => {
    renderStep()
    const select = screen.getByRole('combobox')
    expect(select).toHaveValue('city:c1')
    fireEvent.change(select, { target: { value: 'outpost:o1' } })
    expect(onOriginChange).toHaveBeenCalledWith({ kind: 'outpost', id: 'o1' })
  })

  it('shows a fixed origin when it cannot change', () => {
    renderStep({ onOriginChange: undefined })
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByText('Aube (10, 10)')).toBeInTheDocument()
  })

  it('shows « … » for a fixed origin not loaded yet', () => {
    renderStep({ onOriginChange: undefined, originCoordinates: null })
    expect(screen.getByText('…')).toBeInTheDocument()
  })

  it('sends the typed coordinates only once both are in the world', () => {
    renderStep()
    fireEvent.change(screen.getByLabelText('X'), { target: { value: '42' } })
    expect(onDestinationChange).toHaveBeenLastCalledWith(null)
    fireEvent.change(screen.getByLabelText('Y'), { target: { value: '43' } })
    expect(onDestinationChange).toHaveBeenLastCalledWith({ x: 42, y: 43 })
  })

  it('warns about coordinates out of the map and sends no destination', () => {
    renderStep()
    fireEvent.change(screen.getByLabelText('X'), { target: { value: '401' } })
    fireEvent.change(screen.getByLabelText('Y'), { target: { value: '5' } })
    expect(screen.getByText('Coordonnées hors de la carte (1 à 400).')).toBeInTheDocument()
    expect(onDestinationChange).toHaveBeenLastCalledWith(null)
  })

  it('refuses the origin cell: message, and Enter does not continue', () => {
    renderStep({ destination: { x: 10, y: 10 } })
    expect(screen.getByText('Choisissez une autre case que le point de départ.')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByLabelText('X'), { key: 'Enter' })
    expect(onNext).not.toHaveBeenCalled()
  })

  it('accepts the origin cell for a local pickup', () => {
    renderStep({ destination: { x: 10, y: 10 }, allowOrigin: true, destinationInfo: { kind: 'own_city', settlement: { name: 'Aube', alliance_tag: null, faction_code: FactionCode.THE_CONFEDERATION, seen_at: null } } })
    expect(screen.queryByText('Choisissez une autre case que le point de départ.')).not.toBeInTheDocument()
    expect(screen.getByText('Votre ville Aube')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByLabelText('Y'), { key: 'Enter' })
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('describes the destination cell, its site, and continues on Enter', () => {
    const info = {
      kind: 'empty',
      site: { name: 'Dépôt effondré', tier: 1, visits_left: null },
    } as unknown as DestinationInfo
    renderStep({ destination: { x: 33, y: 44 }, destinationInfo: info })
    expect(screen.getByLabelText('X')).toHaveValue(33)
    expect(screen.getByLabelText('Y')).toHaveValue(44)
    expect(screen.getByText('Case vide')).toBeInTheDocument()
    expect(screen.getByText(/^Site : Dépôt effondré/)).toBeInTheDocument()
    fireEvent.keyDown(screen.getByLabelText('X'), { key: 'Enter' })
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('says « Chargement… » while the cell loads, then « Case inconnue » without an answer', () => {
    const { rerender } = renderStep({ destination: { x: 33, y: 44 }, destinationLoading: true })
    expect(screen.getByText('Chargement…')).toBeInTheDocument()
    rerender(
      <MovementSendStepDestination
        origin={{ kind: 'city', id: 'c1' }}
        originCoordinates={{ x: 10, y: 10 }}
        directory={directory}
        destination={{ x: 33, y: 44 }}
        destinationInfo={undefined}
        destinationLoading={false}
        recentTargets={[]}
        now={NOW}
        onDestinationChange={onDestinationChange}
        onNext={onNext}
      />,
    )
    expect(screen.getByText('Case inconnue')).toBeInTheDocument()
  })

  it('follows a destination picked elsewhere in its inputs', () => {
    const { rerender } = renderStep()
    rerender(
      <MovementSendStepDestination
        origin={{ kind: 'city', id: 'c1' }}
        originCoordinates={{ x: 10, y: 10 }}
        directory={directory}
        destination={{ x: 7, y: 9 }}
        destinationInfo={undefined}
        destinationLoading={false}
        recentTargets={[]}
        now={NOW}
        onDestinationChange={onDestinationChange}
        onNext={onNext}
      />,
    )
    expect(screen.getByLabelText('X')).toHaveValue(7)
    expect(screen.getByLabelText('Y')).toHaveValue(9)
  })
})
