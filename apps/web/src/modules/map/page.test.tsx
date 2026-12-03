import React from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { FactionCode, MovementAction, TERRAIN_IDS, Terrain, UNKNOWN_TERRAIN_INDEX, WORLD_SIZE } from '@eoneom/api-client'

import { MapPage } from '#map/page'

const NOW = Date.now()

const data = vi.hoisted(() => ({
  incoming: [] as unknown[],
  espionage: 1,
  wreckage: new Map<string, unknown>(),
  sites: new Map<string, unknown>(),
  posts: [] as unknown[],
  advance: vi.fn(),
  unknownCells: [] as [number, number][],
  territory: undefined as unknown,
}))

vi.mock('react-konva', () => ({
  Stage: ({ children }: { children: React.ReactNode }) => <div data-testid="stage">{children}</div>,
  Layer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Group: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Shape: () => null,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
}))

vi.mock('#city/hooks', () => ({
  useGetCity: (id?: string) => ({ data: id ? { id, name: 'Core', coordinates: { x: 50, y: 50 } } : undefined }),
  useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Core', coordinates: { x: 50, y: 50 } } ], count_limit: 3 } }),
}))

vi.mock('#outpost/hooks', () => ({
  useGetOutpost: () => ({ data: undefined }),
  useListOutposts: () => ({ data: { outposts: [], count_limit: 2 } }),
}))

vi.mock('#technology/hooks', () => ({
  useListTechnologies: () => ({ data: { technologies: [ { code: 'espionage', level: data.espionage } ] } }),
}))

vi.mock('#troop/hooks', () => ({
  useListMovements: () => ({
    data: [ {
      id: 'own-1',
      action: 'explore',
      kind: 'outgoing',
      origin: { x: 44, y: 46 },
      destination: { x: 44, y: 54 },
      departure_at: NOW - 1_000,
      arrive_at: NOW + 100_000,
      battle_id: null,
      resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
      troops: [],
    } ],
  }),
  useListIncomingMovements: () => ({ data: data.incoming }),
  useMovementCapacity: () => ({ data: { used: 1, limit: 5 } }),
  useListTroops: () => ({ data: [] }),
  useGetMovement: (id: string | null) => ({ data: id ? { id } : undefined, isPending: false, isError: false }),
}))

vi.mock('#map/hooks', async importOriginal => {
  const original = await importOriginal<typeof import('#map/hooks')>()
  const markers = {
    viewer: { player_id: 'me', faction_code: 'the_confederation', alliance_id: null },
    cities: [
      { id: 'c1', name: 'Core', player_id: 'me', owner_name: 'Moi', faction_code: 'the_confederation', alliance_tag: null, relation: 'mine', size: 2, coordinates: { x: 50, y: 50 } },
      { id: 'e1', name: 'Harrow', player_id: 'sys', owner_name: 'Harrow', faction_code: 'the_ash_liturgy', alliance_tag: 'SYS', relation: 'system', size: 1, coordinates: { x: 52, y: 50 } },
    ],
    outposts: [],
  }
  return {
    ...original,
    // Plain everywhere, a lake on (60, 60) (slice 055 terrain arrays).
    useWorldTerrain: () => ({ data: {
      size: WORLD_SIZE,
      seed: 1,
      generator_version: 1,
      terrain: (() => {
        const terrain = new Uint8Array(WORLD_SIZE * WORLD_SIZE).fill(TERRAIN_IDS.indexOf(Terrain.PLAIN))
        terrain[(60 - 1) * WORLD_SIZE + 60 - 1] = TERRAIN_IDS.indexOf(Terrain.LAKE)
        // Inconnu cells of the fog (slice 064).
        for (const [ x, y ] of data.unknownCells) terrain[(y - 1) * WORLD_SIZE + x - 1] = UNKNOWN_TERRAIN_INDEX
        return terrain
      })(),
      ids: [ ...TERRAIN_IDS ],
      altitude: new Uint8Array(WORLD_SIZE * WORLD_SIZE).fill(100),
      features: new Uint8Array(WORLD_SIZE * WORLD_SIZE),
      unknown_index: UNKNOWN_TERRAIN_INDEX,
    } }),
    useWorldFog: () => ({ data: { vision_sources: [ { kind: 'city', x: 50, y: 50, radius: 3, owner_player_id: 'me' } ], mapped_count: 40, land_count: 1000, fog_notice: false } }),
    useWorldSightings: () => ({ data: { stacks: [], movements: [] } }),
    useWorldExploration: () => ({ data: new Map([ [ '50:50', { plastic: 1, mushroom: 1, solar: 1, water: 1 } ], [ '52:50', { plastic: 1.5, mushroom: 0.9, solar: 1.1, water: 1.2 } ], [ '51:52', { plastic: 1, mushroom: 1, solar: 1, water: 1 } ] ]) }),
    useWorldMarkers: () => ({ data: markers }),
    useMinimapMarkers: () => ({ data: markers }),
    useWorldTargets: () => ({ data: undefined, isPending: true }),
    useCellIntel: () => ({ data: null }),
  }
})

vi.mock('#map/wreckage', async importOriginal => ({
  ...await importOriginal<typeof import('#map/wreckage')>(),
  useWorldWreckage: () => ({ data: data.wreckage }),
}))

vi.mock('#expedition/hooks', async importOriginal => ({
  ...await importOriginal<typeof import('#expedition/hooks')>(),
  useWorldSites: () => ({ data: data.sites }),
}))

vi.mock('#world-event/hooks', async importOriginal => ({
  ...await importOriginal<typeof import('#world-event/hooks')>(),
  useWorldEvents: () => ({ data: { current: [], recent: [] } }),
}))

vi.mock('#movement/post/hooks', () => ({
  usePosts: () => ({ data: data.posts }),
  useAdvancePost: () => ({ mutate: data.advance, isPending: false }),
}))

vi.mock('#relic/hooks', () => ({
  useRelics: () => ({ data: undefined }),
  useActivateRelic: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('#territory/hooks', async importOriginal => ({
  ...(await importOriginal<typeof import('#territory/hooks')>()),
  useWorldTerritory: () => ({ data: data.territory }),
}))

vi.mock('#movement/send', () => ({
  MovementSendWizard: ({ state, origin }: { state: unknown; origin: unknown }) => (
    <div data-testid="wizard">{JSON.stringify({ origin, state })}</div>
  ),
}))
vi.mock('#movement/details', () => ({
  MovementDetails: ({ movement }: { movement: { id: string } }) => <div data-testid="movement-details">{movement.id}</div>,
}))
vi.mock('#movement/incoming/details', () => ({
  IncomingMovementDetails: ({ movement }: { movement: { id: string } }) => <div data-testid="incoming-details">{movement.id}</div>,
}))

/** 700 × 700 stage, zoom 3 (15 rows): cells of 700 / 15 px, window x 42.5 … 57.5, y 57.5 (top) … 42.5. */
const CELL = 700 / 15
const pointOf = (x: number, y: number) => ({ clientX: (x - 42.5) * CELL, clientY: (57.5 - y) * CELL })

const click = (point: { clientX: number; clientY: number }) => {
  const stage = document.getElementById('map') as HTMLElement
  fireEvent.pointerDown(stage, { ...point, button: 0, pointerId: 1 })
  fireEvent.pointerUp(stage, { ...point, button: 0, pointerId: 1 })
}

beforeAll(() => {
  globalThis.ResizeObserver = class {
    private callback: ResizeObserverCallback
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
    }
    observe() {
      this.callback([ { contentRect: { width: 700, height: 700 } } as ResizeObserverEntry ], this as unknown as ResizeObserver)
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

beforeEach(() => {
  data.incoming = []
  data.espionage = 1
  data.wreckage = new Map()
  data.sites = new Map()
  data.posts = []
  data.advance = vi.fn()
  data.unknownCells = []
  data.territory = undefined
})

afterEach(cleanup)

/** The shell keeps `detail=` in the URL (slice 057); here a state stands in for it. */
const Harness: React.FC<{ onSearchChange: (patch: object) => void, onDetailChange: (detail: string | undefined) => void, from?: string }> = ({ onSearchChange, onDetailChange, from }) => {
  const [ detail, setDetail ] = React.useState<string | undefined>()
  return (
    <MapPage
      origin={{ kind: 'city', id: 'c1' }}
      search={{ from }}
      onSearchChange={onSearchChange}
      detail={detail}
      onDetailChange={next => {
        onDetailChange(next)
        setDetail(next)
      }}
    />
  )
}

const renderMap = (onSearchChange = vi.fn(), onDetailChange = vi.fn(), from?: string) => {
  render(<Harness onSearchChange={onSearchChange} onDetailChange={onDetailChange} from={from} />)
  return onSearchChange
}

describe('MapPage (slices 044, 057)', () => {
  it('opens the cell menu from the keyboard: Enter on the map acts on the centre cell, Escape closes it (accessibility pass)', () => {
    renderMap()
    const map = screen.getByRole('application')
    map.focus()
    fireEvent.keyDown(map, { key: 'Enter' })
    const menu = screen.getByRole('menu', { name: /Actions sur la case/ })
    expect(within(menu).getAllByRole('menuitem')[0]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(map).toHaveFocus()
  })

  it('opens the cell menu on a system city and hands the attack to the send wizard in the detail panel', () => {
    const onDetailChange = vi.fn()
    renderMap(vi.fn(), onDetailChange)
    expect(screen.getByText('15×15')).toBeInTheDocument()

    click(pointOf(52, 50))
    const menu = screen.getByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual([ 'Attaquer', 'Espionner', 'Détails' ])

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Attaquer' }))
    expect(screen.queryByRole('menu')).toBeNull()
    const wizard = JSON.parse(screen.getByTestId('wizard').textContent ?? '{}')
    expect(wizard.origin).toEqual({ kind: 'city', id: 'c1' })
    expect(wizard.state).toMatchObject({ step: 'ordre', x: 52, y: 50, action: MovementAction.ATTACK })
    expect(screen.getByRole('complementary', { name: 'Envoyer des troupes' })).toBeInTheDocument()
    expect(onDetailChange).toHaveBeenLastCalledWith('send:52:50:attack')
  })

  it('disables « Espionner » without the Espionnage technology', () => {
    data.espionage = 0
    renderMap()
    click(pointOf(52, 50))
    expect(screen.getByRole('menuitem', { name: /Espionner/ })).toBeDisabled()
  })

  it('shows cell details in the detail panel from « Détails », and settles an explored empty cell', () => {
    const onDetailChange = vi.fn()
    renderMap(vi.fn(), onDetailChange)
    click(pointOf(51, 52))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([
      'Établir un avant-poste',
      'Fouiller la caseRévèle les épaves éventuelles',
      'EmbuscadeAttaque toute troupe ennemie qui traverse la case',
      'Détails',
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Détails' }))
    const drawer = screen.getByRole('complementary', { name: 'Case (51, 52)' })
    expect(within(drawer).getByText(/Coefficients de la cellule/)).toBeInTheDocument()
    expect(within(drawer).getByRole('button', { name: 'Établir un avant-poste' })).toBeEnabled()
    // Without a record the drawer says nothing about wreckage (slice 048).
    expect(within(drawer).queryByText('Épaves')).toBeNull()

    expect(onDetailChange).toHaveBeenLastCalledWith('cell:51:52')

    fireEvent.click(within(drawer).getByRole('button', { name: 'Fermer le panneau' }))
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(onDetailChange).toHaveBeenLastCalledWith(undefined)
  })

  it('offers « Récupérer » on the own cell with a record, and shows the « Épaves » line in the drawer (slice 048)', () => {
    data.wreckage = new Map([ [ '50:50', {
      x: 50,
      y: 50,
      wreckage: { plastic: 27_500, mushroom: 18_750, plasma: 0 },
      seen_at: Date.now() - 3 * 3_600_000,
      source: 'spy',
      visible: false,
      world_event_id: null,
    } ] ])
    renderMap()
    click(pointOf(50, 50))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([ 'Récupérer', 'Détails' ])

    fireEvent.click(screen.getByRole('menuitem', { name: 'Détails' }))
    const drawer = screen.getByRole('complementary', { name: 'Case (50, 50)' })
    expect(drawer).toHaveTextContent(/27\s500 plastique, 18\s750 champignon, 0 plasma/)
    expect(within(drawer).getByText('vues il y a 3 h · par espionnage')).toBeInTheDocument()
    fireEvent.click(within(drawer).getByRole('button', { name: 'Récupérer' }))
    const wizard = JSON.parse(screen.getByTestId('wizard').textContent ?? '{}')
    expect(wizard.state).toMatchObject({ step: 'ordre', x: 50, y: 50, action: MovementAction.COLLECT })
  })

  it('opens the own movement details when its token or the path ahead is clicked', () => {
    renderMap()
    click(pointOf(44, 50))
    expect(screen.getByTestId('movement-details')).toHaveTextContent('own-1')
    expect(screen.getByRole('link', { name: 'Ouvrir dans Déplacements' })).toHaveAttribute('href', '/city/c1/world/movement')
  })

  it('opens the incoming attack card on its path from Détection 2', () => {
    data.incoming = [ {
      id: 'in-1',
      target: { kind: 'city', id: 'c1', name: 'Core', coordinates: { x: 50, y: 50 } },
      arrive_at: NOW + 60_000,
      origin: { x: 56, y: 44 },
      departure_at: NOW - 60_000,
      attacker: { name: 'Raider', faction_code: FactionCode.THE_ASH_LITURGY },
    } ]
    renderMap()
    click(pointOf(53, 47))
    expect(screen.getByTestId('incoming-details')).toHaveTextContent('in-1')
    expect(screen.getByRole('complementary', { name: 'Attaque entrante' })).toBeInTheDocument()
  })

  it('validates « Aller à » and writes the layers to the URL', () => {
    const onSearchChange = renderMap()
    const [ x, y ] = screen.getAllByRole('spinbutton')
    fireEvent.change(x, { target: { value: '0' } })
    fireEvent.change(y, { target: { value: String(WORLD_SIZE) } })
    fireEvent.click(screen.getByRole('button', { name: 'Aller' }))
    expect(screen.getByRole('alert')).toHaveTextContent(`Coordonnées entre 1 et ${WORLD_SIZE}`)

    fireEvent.click(screen.getByRole('button', { name: /Calques/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cibles et menaces' }))
    expect(onSearchChange).toHaveBeenCalledWith({ layers: 'movements,targets,wreckage,sites,events,territory' })
  })

  it('turns the « Territoires » layer off from the toolbar, and lists it in the legend (slice 065)', () => {
    const onSearchChange = renderMap()
    const legendButton = screen.queryByRole('button', { name: 'Légende' })
    if (legendButton) fireEvent.click(legendButton)
    const legend = screen.getByRole('region', { name: 'Légende' })
    expect(within(legend).getByText('Territoire ennemi')).toBeInTheDocument()
    expect(within(legend).getByText('Votre territoire')).toBeInTheDocument()
    // Slice 070: the occupation ring and the répit shield.
    expect(within(legend).getByText(/Occupée : anneau et fanion/)).toBeInTheDocument()
    expect(within(legend).getByText(/En répit : aucune occupation pendant 24 h/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Calques/ }))
    const toggle = screen.getByRole('checkbox', { name: 'Territoires' })
    expect(toggle).toBeChecked()
    fireEvent.click(toggle)
    expect(onSearchChange).toHaveBeenCalledWith({ layers: 'movements,wreckage,sites,events' })
  })

  it('writes the centre and zoom to the URL once the view settles', async () => {
    vi.useFakeTimers()
    try {
      const onSearchChange = renderMap()
      fireEvent.click(screen.getByRole('button', { name: 'Zoom arrière' }))
      expect(screen.getByText('21×21')).toBeInTheDocument()
      await act(async () => {
        vi.advanceTimersByTime(400)
      })
      expect(onSearchChange).toHaveBeenCalledWith({ x: 50, y: 50, zoom: 4 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuses a camp and a city on foreign land and names the owner in the drawer (slice 065)', () => {
    data.territory = {
      owners: [ { player_id: 'p2', name: 'Bob', alliance_tag: 'TAG', relation: 'enemy' } ],
      rows: [ [ 52, 50, 52, 0 ] ],
    }
    renderMap()
    click(pointOf(51, 52))
    const camp = screen.getByRole('menuitem', { name: /Établir un avant-poste/ })
    expect(camp).toBeDisabled()
    expect(camp).toHaveTextContent('Territoire de [TAG] Bob')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Détails' }))
    const drawer = screen.getByRole('complementary', { name: 'Case (51, 52)' })
    // The state line and the reason under the disabled camp button.
    expect(within(drawer).getAllByText('Territoire de [TAG] Bob')).toHaveLength(2)
    expect(within(drawer).getByRole('button', { name: 'Établir un avant-poste' })).toBeDisabled()
  })

  it('offers the camp on own land, with « Votre territoire » in the drawer (slice 065)', () => {
    data.territory = {
      owners: [ { player_id: 'me', name: 'Moi', alliance_tag: null, relation: 'mine' } ],
      rows: [ [ 52, 49, 53, 0 ] ],
    }
    renderMap()
    click(pointOf(51, 52))
    expect(screen.getByRole('menuitem', { name: /Établir un avant-poste/ })).toBeEnabled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Détails' }))
    expect(within(screen.getByRole('complementary', { name: 'Case (51, 52)' })).getByText('Votre territoire')).toBeInTheDocument()
  })

  it('offers only « Explorer » on an Inconnu cell (slice 064)', () => {
    data.unknownCells = [ [ 55, 55 ] ]
    renderMap()
    click(pointOf(55, 55))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([ 'Explorer', 'Détails' ])
  })

  it('advances the scouts of a reconnaissance from the cell menu, then leaves the mode (slice 064)', () => {
    data.posts = [ { id: 'post-1', coordinates: { x: 54, y: 54 }, troops: [ { code: 'explorer', count: 3 } ] } ]
    data.unknownCells = [ [ 55, 55 ] ]
    const onSearchChange = renderMap(vi.fn(), vi.fn(), 'post-1')
    expect(screen.getByRole('status')).toHaveTextContent('Avancer vers…')
    click(pointOf(55, 55))
    fireEvent.click(screen.getByRole('menuitem', { name: /Avancer vers…/ }))
    expect(data.advance).toHaveBeenCalledWith({ post_id: 'post-1', destination: { x: 55, y: 55 } }, expect.anything())
    data.advance.mock.calls[0][1].onSuccess()
    expect(onSearchChange).toHaveBeenCalledWith({ from: undefined })
  })
})
