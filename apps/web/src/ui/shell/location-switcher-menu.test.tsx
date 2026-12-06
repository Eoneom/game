import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { OutpostType } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  location: { cityId: 'c1' as string | undefined, outpostId: undefined as string | undefined },
  setCity: vi.fn(),
  setOutpost: vi.fn(),
  navigate: vi.fn(),
  pathname: '/city/c1/base/building',
  cities: { cities: [] as unknown[], count_limit: 3 } as { cities: unknown[], count_limit: number } | undefined,
  outposts: { outposts: [] as unknown[], count_limit: 2 } as { outposts: unknown[], count_limit: number } | undefined,
  incoming: [] as unknown[],
  posts: [] as unknown[],
  occupations: [] as unknown[],
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: mocks.pathname } }),
}))
vi.mock('#location/context', () => ({ useLocation: () => ({ ...mocks.location, setCity: mocks.setCity, setOutpost: mocks.setOutpost }) }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: mocks.cities }) }))
vi.mock('#outpost/hooks', () => ({ useListOutposts: () => ({ data: mocks.outposts }) }))
vi.mock('#troop/hooks', () => ({ useListIncomingMovements: () => ({ data: mocks.incoming }) }))
vi.mock('#movement/post/hooks', () => ({ usePosts: () => ({ data: mocks.posts }) }))
vi.mock('#occupation/hooks', () => ({ useOccupations: () => ({ data: mocks.occupations }) }))

import { LocationSwitcher } from '#ui/shell/location-switcher'

const city = (id: string, name: string, x: number, y: number) => ({ id, name, coordinates: { x, y } })
const outpost = (id: string, x: number, y: number, type = OutpostType.PERMANENT) => ({ id, type, coordinates: { x, y } })

const lastSearch = (previous: Record<string, unknown> = { tab: 'x', detail: 'cell:1:1' }) =>
  mocks.navigate.mock.calls[mocks.navigate.mock.calls.length - 1][0].search(previous)

const open = () => fireEvent.click(screen.getByRole('button', { name: /^Emplacement :/ }))

beforeEach(() => {
  mocks.location = { cityId: 'c1', outpostId: undefined }
  mocks.pathname = '/city/c1/base/building'
  mocks.cities = { cities: [ city('c1', 'Ville Haute', 10, 20), city('c2', 'Ville Basse', 30, 40) ], count_limit: 3 }
  mocks.outposts = { outposts: [ outpost('o2', 50, 50, OutpostType.TEMPORARY), outpost('o1', 5, 5) ], count_limit: 2 }
  mocks.incoming = []
  mocks.posts = []
  mocks.occupations = []
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('HUD location switcher (slice 057 §4)', () => {
  it('names the current location and lists the cities then the outposts by coordinates, with the counts', () => {
    mocks.incoming = [ { target: { id: 'c2' } }, { target: { id: null } } ]
    render(<LocationSwitcher />)
    const toggle = screen.getByRole('button', { name: 'Emplacement : Ville Haute (10, 20) — changer d\'emplacement' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    open()

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Villes 2/3 · Avant-postes 2/2')).toBeInTheDocument()
    const items = within(document.getElementById('hud-locations') as HTMLElement).getAllByRole('button')
    expect(items.map(item => item.textContent)).toEqual([
      'Ville Haute(10, 20)',
      'Ville Basse(30, 40)attaque entrante',
      'Avant-poste (5, 5)Permanent',
      'Avant-poste (50, 50)Temporaire',
    ])
    expect(items[0]).toHaveAttribute('aria-current', 'true')
  })

  it('switches to another city on the same screen and recentres the map on it', () => {
    render(<LocationSwitcher />)
    open()

    fireEvent.click(screen.getByRole('button', { name: /Ville Basse/ }))

    expect(mocks.setCity).toHaveBeenCalledWith('c2')
    expect(mocks.navigate.mock.calls[0][0].to).toBe('/city/c2/base/building')
    expect(lastSearch()).toEqual({ tab: 'x', x: 30, y: 40, detail: undefined })
    expect(document.getElementById('hud-locations')).toBeNull()
  })

  it('switches to an outpost and keeps an empire screen where it is', () => {
    mocks.pathname = '/exchange'
    render(<LocationSwitcher />)
    open()

    fireEvent.click(screen.getByRole('button', { name: /Avant-poste \(5, 5\)/ }))

    expect(mocks.setOutpost).toHaveBeenCalledWith('o1')
    expect(mocks.navigate.mock.calls[0][0].to).toBe('/exchange')
  })

  it('opens the « Occupations » tab on an occupied place, and puts the map in « Avancer vers… » on a reconnaissance', () => {
    mocks.occupations = [
      { id: 'occ-1', role: 'occupier', resistance: 80.4, location: { kind: 'city', name: 'Bourg' }, coordinates: { x: 7, y: 8 } },
      { id: 'occ-2', role: 'owner', resistance: 10, location: { kind: 'city', name: 'Chez moi' }, coordinates: { x: 1, y: 1 } },
    ]
    mocks.posts = [
      { id: 'post-1', kind: 'reconnaissance', coordinates: { x: 3, y: 4 } },
      { id: 'post-2', kind: 'halt', coordinates: { x: 6, y: 6 } },
    ]
    render(<LocationSwitcher />)
    open()

    expect(screen.getByText('Occupations 1')).toBeInTheDocument()
    expect(screen.queryByText('Chez moi')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Bourg/ }))
    expect(mocks.navigate.mock.calls[0][0].to).toBe('/city/c1/world/movement')
    expect(lastSearch()).toEqual({ tab: 'occupations', x: 7, y: 8, detail: undefined })

    open()
    expect(screen.getByText('Reconnaissances 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Éclaireurs \(3, 4\)/ }))
    expect(mocks.navigate.mock.calls[1][0].to).toBe('/city/c1/base/building')
    expect(lastSearch({})).toEqual({ x: 3, y: 4, from: 'post-1', detail: undefined })
  })

  it('opens the occupations from an outpost', () => {
    mocks.location = { cityId: undefined, outpostId: 'o1' }
    mocks.occupations = [ { id: 'occ-1', role: 'occupier', resistance: 10, location: { kind: 'outpost', name: null }, coordinates: { x: 7, y: 8 } } ]
    render(<LocationSwitcher />)
    open()

    fireEvent.click(screen.getByRole('button', { name: /Avant-poste \(7, 8\)/ }))

    expect(mocks.navigate.mock.calls[0][0].to).toBe('/outpost/o1/world/movement')
  })

  it('closes on Escape, back on its button, and on a click outside', () => {
    render(<><LocationSwitcher /><p>Ailleurs</p></>)
    open()

    fireEvent.keyDown(screen.getByText('Villes 2/3 · Avant-postes 2/2'), { key: 'Escape' })
    expect(document.getElementById('hud-locations')).toBeNull()
    expect(screen.getByRole('button', { name: /^Emplacement :/ })).toHaveFocus()

    open()
    fireEvent.mouseDown(screen.getByText('Villes 2/3 · Avant-postes 2/2'))
    expect(document.getElementById('hud-locations')).not.toBeNull()
    fireEvent.mouseDown(screen.getByText('Ailleurs'))
    expect(document.getElementById('hud-locations')).toBeNull()
  })

  it('shows « aucun » while nothing is loaded', () => {
    mocks.cities = undefined
    mocks.outposts = undefined
    render(<LocationSwitcher />)

    expect(screen.getByRole('button', { name: 'Emplacement : aucun — changer d\'emplacement' })).toHaveTextContent('…')
    open()
    expect(screen.getByText(/^Villes\s*$/)).toBeInTheDocument()
  })
})
