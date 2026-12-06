import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

import { MapToolbar } from '#map/toolbar'
import { DEFAULT_MAP_LAYERS, type MapLayers } from '#map/search'
import type { MapZoomLevel } from '#map/viewport'

afterEach(cleanup)

const renderToolbar = (props: Partial<React.ComponentProps<typeof MapToolbar>> = {}) => {
  const handlers = { onZoom: vi.fn(), onGoTo: vi.fn(), onRecenter: vi.fn(), onLayersChange: vi.fn(), onShowTargets: vi.fn() }
  const all = {
    zoom: 3 as MapZoomLevel,
    rows: 15,
    columns: 21,
    layers: DEFAULT_MAP_LAYERS,
    center: { x: 50, y: 60 },
    ...handlers,
    ...props,
  }
  const view = render(<MapToolbar {...all} />)
  return { ...handlers, rerender: (next: Partial<React.ComponentProps<typeof MapToolbar>>) => view.rerender(<MapToolbar {...all} {...next} />) }
}

describe('map toolbar (slices 044, 057)', () => {
  it('zooms by step or straight to a level, and disables the steps at the ends', () => {
    const { onZoom, rerender } = renderToolbar()

    fireEvent.click(screen.getByRole('button', { name: 'Zoom avant' }))
    fireEvent.click(screen.getByRole('button', { name: 'Zoom arrière' }))
    fireEvent.click(screen.getByRole('button', { name: 'Niveau de zoom 6' }))
    expect(onZoom.mock.calls).toEqual([ [ 2 ], [ 4 ], [ 6 ] ])
    expect(screen.getByRole('button', { name: 'Niveau de zoom 3' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('15 lignes sur 21 colonnes')).toBeInTheDocument()

    rerender({ zoom: 1 })
    expect(screen.getByRole('button', { name: 'Zoom avant' })).toBeDisabled()
    rerender({ zoom: 8 })
    expect(screen.getByRole('button', { name: 'Zoom arrière' })).toBeDisabled()
  })

  it('prefills « Aller à » with the centre, follows the map until the player types, then goes to the cell', () => {
    const { onGoTo, rerender } = renderToolbar()
    const [ x, y ] = screen.getAllByRole('spinbutton')
    expect(x).toHaveValue(50)
    expect(y).toHaveValue(60)

    rerender({ center: { x: 51, y: 61 } })
    expect(x).toHaveValue(51)

    fireEvent.focus(x)
    fireEvent.change(x, { target: { value: '12' } })
    fireEvent.focus(y)
    fireEvent.change(y, { target: { value: '34' } })
    rerender({ center: { x: 52, y: 62 } })
    expect(x).toHaveValue(12)

    fireEvent.click(screen.getByRole('button', { name: 'Aller' }))
    expect(onGoTo).toHaveBeenCalledWith({ x: 12, y: 34 })
    expect(screen.queryByRole('alert')).toBeNull()
    // Back to following the map.
    expect(x).toHaveValue(52)
  })

  it('refuses a decimal coordinate', () => {
    const { onGoTo } = renderToolbar()
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '1.5' } })

    fireEvent.click(screen.getByRole('button', { name: 'Aller' }))

    expect(onGoTo).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/^Coordonnées entre 1 et \d+$/)
    expect(screen.getAllByRole('spinbutton')[0]).toHaveAttribute('aria-invalid', 'true')
  })

  it('recentres, and lists the targets when the overlay is on', () => {
    const { onRecenter, onShowTargets } = renderToolbar()

    fireEvent.click(screen.getByRole('button', { name: 'Recentrer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Liste des cibles' }))

    expect(onRecenter).toHaveBeenCalled()
    expect(onShowTargets).toHaveBeenCalled()
  })

  it('hides « Recentrer » and « Liste des cibles » when they have nothing to do', () => {
    renderToolbar({ onRecenter: null, onShowTargets: null })

    expect(screen.queryByRole('button', { name: 'Recentrer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Liste des cibles' })).toBeNull()
  })

  it('opens the layers and toggles each of them', () => {
    const { onLayersChange } = renderToolbar()
    const toggle = screen.getByRole('button', { name: /Calques/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const group = screen.getByRole('group', { name: 'Calques' })

    for (const name of [ 'Mouvements', 'Épaves', 'Sites', 'Événements', 'Territoires', 'Cibles et menaces' ]) {
      fireEvent.click(within(group).getByRole('checkbox', { name }))
    }
    fireEvent.click(within(group).getByRole('checkbox', { name: 'Bonus de terrain' }))

    const changes = (onLayersChange.mock.calls as [ MapLayers ][]).map(([ layers ]) => layers)
    expect(changes).toEqual([
      { ...DEFAULT_MAP_LAYERS, movements: false },
      { ...DEFAULT_MAP_LAYERS, wreckage: false },
      { ...DEFAULT_MAP_LAYERS, sites: false },
      { ...DEFAULT_MAP_LAYERS, events: false },
      { ...DEFAULT_MAP_LAYERS, territory: false },
      { ...DEFAULT_MAP_LAYERS, targets: true },
      { ...DEFAULT_MAP_LAYERS, terrain: 'plastic' },
    ])
  })

  it('picks the resource of the terrain bonus, and turns the bonus off', () => {
    const { onLayersChange } = renderToolbar({ layers: { ...DEFAULT_MAP_LAYERS, terrain: 'plastic' } })
    fireEvent.click(screen.getByRole('button', { name: /Calques/ }))

    fireEvent.change(screen.getByRole('combobox', { name: 'Ressource du bonus de terrain' }), { target: { value: 'water' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bonus de terrain' }))

    expect((onLayersChange.mock.calls as [ MapLayers ][]).map(([ layers ]) => layers.terrain)).toEqual([ 'water', null ])
  })
})
