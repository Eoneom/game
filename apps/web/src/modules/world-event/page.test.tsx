import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { WorldEventView } from '@eoneom/api-client'
import type { HordeDetailView } from '@server-core/world-event/view'

import { worldEventView } from '#world-event/fixtures'

const navigate = vi.fn()
let data: { current: WorldEventView[], recent: WorldEventView[] } | undefined
let horde: HordeDetailView | undefined
let isError = false
const refetch = vi.fn()

let search: Record<string, unknown> = {}
let meteorology = 0
let options: { radius: number, max_duration_ms: number, remaining: number, targets: unknown[] } | undefined
const launch = vi.fn()

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate, useRouterState: () => '/world/event', useSearch: () => search, Link: () => null }))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 40, y: 55 } } ] } }) }))
vi.mock('#outpost/hooks', () => ({ useListOutposts: () => ({ data: { outposts: [ { id: 'o1', coordinates: { x: 90, y: 90 } } ] } }) }))
vi.mock('#map/hooks', () => ({
  cellKey: ({ x, y }: { x: number, y: number }) => `${x}:${y}`,
  useWorldExploration: () => ({ data: new Map([ [ '20:20', {} ] ]) }),
}))
vi.mock('#world-event/hooks', async importOriginal => ({
  ...await importOriginal<typeof import('#world-event/hooks')>(),
  useWorldEvents: () => ({ data, isError, refetch }),
  useHordeDetail: () => ({ data: horde }),
  useMeteorologyLevel: () => meteorology,
  useClearingOptions: (id: string | null) => ({ data: id ? options : undefined, isPending: false, error: null }),
  useLaunchClearing: () => ({ mutate: launch, isPending: false }),
}))

import { WorldEventsPage } from '#world-event/page'

describe('world events page (slice 053)', () => {
  let store: Record<string, string>

  beforeEach(() => {
    navigate.mockClear()
    refetch.mockClear()
    horde = undefined
    isError = false
    search = {}
    meteorology = 0
    options = undefined
    launch.mockClear()
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists current events with their effects and actions, and story texts in « Chroniques »', () => {
    data = {
      current: [
        worldEventView(),
        worldEventView({
          id: 'caravan',
          kind: 'opportunity',
          code: 'merchant_caravan',
          region: null,
          effects: null,
          point: { x: 48, y: 51 },
          caravan: { resource: 'plastic' as never, price: 15, remaining_lots: 80, total_lots: 100, player_remaining_lots: 10 },
        }),
        worldEventView({
          id: 'convoy',
          kind: 'opportunity',
          code: 'crashed_convoy',
          region: null,
          effects: null,
          point: { x: 20, y: 20 },
          convoy: { remaining: { plastic: 1200, mushroom: 900, plasma: 40 } },
        }),
      ],
      recent: [
        worldEventView({ id: 'story', kind: 'story', code: 'story_first_ruins', status: 'finished', region: null, effects: null, finished_at: 1, story: { title: 'Les bâtiments blancs', body: 'La dernière tempête a arraché des collines entières de gravats.' } }),
      ],
    }
    render(<WorldEventsPage />)
    expect(screen.getByRole('heading', { name: 'En cours et à venir' })).toBeInTheDocument()
    expect(screen.getByText(/^Production des villes et avant-postes de la région/)).toBeInTheDocument()
    expect(screen.getByText('La dernière tempête a arraché des collines entières de gravats.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer des transporteurs' }))
    expect(navigate).toHaveBeenCalledWith({ to: '/city/c1/world/movement/send', search: { step: 'ordre', x: 48, y: 51, action: 'caravan' } })
    // The convoy cell is explored: « Récupérer » rather than « Explorer ».
    fireEvent.click(screen.getByRole('button', { name: 'Récupérer' }))
    expect(navigate).toHaveBeenLastCalledWith({ to: '/city/c1/world/movement/send', search: { step: 'ordre', x: 20, y: 20, action: 'collect' } })
  })

  it('shows a drifting cloud where it stands, its heading and speed, and the windows over the viewer\'s settlements (slice 071)', () => {
    const now = Date.now()
    data = {
      current: [
        worldEventView({
          status: 'announced',
          starts_at: now + 3_600_000,
          ends_at: now + 7 * 3_600_000,
          // Eastwards along y = 55 from (34, 55): over Aube (40, 55) mid-way, never over the outpost (90, 90).
          region: { center: { x: 34, y: 55 }, radius: 5, drift: { heading: 90, cells_per_hour: 2 }, current_center: { x: 34, y: 55 } },
        }),
      ],
      recent: [],
    }
    render(<WorldEventsPage />)
    expect(screen.getByText('Se déplace vers l\'est · 2 cases/h')).toBeInTheDocument()
    const section = screen.getByRole('region', { name: 'Passe sur vos emplacements' })
    expect(section).toHaveTextContent(/^Passe sur vos emplacementsAube \(40, 55\) de .+ à .+$/)
    expect(section).not.toHaveTextContent('Avant-poste')
  })

  it('waits for the events, and offers to retry when they cannot be read', () => {
    data = undefined
    const { unmount } = render(<WorldEventsPage />)
    expect(screen.getByText('Chargement…')).toBeInTheDocument()
    unmount()

    isError = true
    render(<WorldEventsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('says when nothing is announced and nothing finished', () => {
    data = { current: [], recent: [] }
    render(<WorldEventsPage />)

    expect(screen.getByText('Aucun événement annoncé pour le moment.')).toBeInTheDocument()
    expect(screen.getByText('Aucun événement terminé.')).toBeInTheDocument()
  })

  it('shows a horde: next wave, ratio, the viewer\'s cities with their waves, the allies to reinforce and the rankings', () => {
    const now = Date.now()
    data = {
      current: [ worldEventView({
        id: 'h1',
        kind: 'horde',
        code: 'ash_night',
        region: null,
        effects: null,
        starts_at: now - 3_600_000,
        ends_at: now + 3_600_000,
        horde: { wave: 2, wave_count: 6, next_wave_at: now + 3_600_000, destroyed_ratio: 0.63, tier: 2 },
      }) ],
      recent: [],
    }
    horde = {
      event_id: 'h1',
      my_cities: [ {
        city_id: 'c1',
        name: 'Aube',
        coordinates: { x: 40, y: 55 },
        next_wave_power: 0,
        city_power: 1200,
        waves: [
          { wave: 1, result: 'held', report_id: 'r1' },
          { wave: 2, result: 'lost', report_id: 'r2' },
          { wave: 3, result: 'pending', report_id: null },
          { wave: 4, result: null, report_id: null },
        ],
      } ],
      alliance_cities: [
        { player_name: 'Alliée', city_id: 'c9', name: 'Rive', coordinates: { x: 60, y: 61 }, next_wave_power: 900, city_power: 500 },
      ],
      me: { score: 1500, rank: 3, waves_held: 1, waves_lost: 1 },
      top: [
        { rank: 1, player_name: 'Premier', alliance_tag: 'TAG', score: 4000 },
        { rank: 2, player_name: 'Second', alliance_tag: null, score: 3000 },
      ],
      alliances: [ { rank: 1, tag: 'TAG', name: 'Les Veilleurs', score: 9000 } ],
      server: { destroyed_ratio: 0.63, tier: 2, horde_value_sent: 1, horde_value_destroyed: 1 },
    }
    render(<WorldEventsPage />)

    expect(screen.getByText(/^Prochaine vague \(3\/6\) dans/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Hordes repoussées' })).toHaveAttribute('aria-valuenow', '63')
    expect(screen.getByText(/· rang 3 · vagues tenues 1, perdues 1$/)).toBeInTheDocument()
    const cities = screen.getByRole('region', { name: 'Mes villes' })
    expect(within(cities).getByText('—')).toBeInTheDocument()
    expect(within(cities).getByRole('img', { name: 'Vague 3 en approche' })).toBeInTheDocument()
    expect(within(cities).getByRole('img', { name: 'Vague 4 à venir' })).toBeInTheDocument()
    fireEvent.click(within(cities).getByRole('button', { name: 'Vague 2 : perdue, voir le rapport' }))
    expect(navigate).toHaveBeenLastCalledWith({ to: '/inbox/report', search: { report_id: 'r2' } })
    expect(within(cities).getByRole('button', { name: 'Vague 1 : tenue, voir le rapport' })).toBeInTheDocument()

    const alliance = screen.getByRole('region', { name: 'Alliance' })
    expect(alliance).toHaveTextContent(/Alliée — Rive \(60, 61\) · vague 900 \/ défense 500/)
    fireEvent.click(within(alliance).getByRole('button', { name: 'Renforcer' }))
    expect(navigate).toHaveBeenLastCalledWith({ to: '/city/c1/world/movement/send', search: { step: 'ordre', x: 60, y: 61, action: 'reinforce' } })

    expect(screen.getByRole('region', { name: 'Meilleurs défenseurs' })).toHaveTextContent(/1\. \[TAG\] Premier — 4\s000.*2\. Second — 3\s000/)
    expect(screen.getByRole('region', { name: 'Meilleures alliances' })).toHaveTextContent(/1\. \[TAG\] Les Veilleurs — 9\s000/)
  })

  it('names each wave after its result, with or without a report', () => {
    const now = Date.now()
    data = {
      current: [ worldEventView({
        id: 'h1',
        kind: 'horde',
        code: 'ash_night',
        region: null,
        effects: null,
        starts_at: now - 3_600_000,
        ends_at: now + 3_600_000,
        horde: { wave: 3, wave_count: 6, next_wave_at: now + 3_600_000, destroyed_ratio: 0.5, tier: 1 },
      }) ],
      recent: [],
    }
    horde = {
      event_id: 'h1',
      my_cities: [ {
        city_id: 'c1',
        name: 'Aube',
        coordinates: { x: 40, y: 55 },
        next_wave_power: 800,
        city_power: 1200,
        waves: [
          { wave: 1, result: 'held', report_id: null },
          { wave: 2, result: 'lost', report_id: null },
          { wave: 3, result: 'pending', report_id: null },
          { wave: 4, result: 'held', report_id: 'r4' },
          { wave: 5, result: 'pending', report_id: 'r5' },
        ],
      } ],
      alliance_cities: [],
      me: { score: 0, rank: null, waves_held: 2, waves_lost: 1 },
      top: [],
      alliances: [],
      server: { destroyed_ratio: 0.5, tier: 1, horde_value_sent: 1, horde_value_destroyed: 1 },
    }
    render(<WorldEventsPage />)

    const cities = screen.getByRole('region', { name: 'Mes villes' })
    expect(within(cities).getByRole('img', { name: 'Vague 1 tenue' })).toHaveTextContent('✓')
    expect(within(cities).getByRole('img', { name: 'Vague 2 perdue' })).toHaveTextContent('✗')
    expect(within(cities).getByRole('img', { name: 'Vague 3 en approche' })).toHaveTextContent('…')
    expect(within(cities).queryByRole('img', { name: /Vague [12] en approche/ })).not.toBeInTheDocument()
    expect(within(cities).getByRole('button', { name: 'Vague 4 : tenue, voir le rapport' })).toHaveTextContent('✓')
    expect(within(cities).getByRole('button', { name: 'Vague 5 : en approche, voir le rapport' })).toHaveTextContent('…')
  })

  it('sums up a finished horde in « Chroniques » with its ratio only', () => {
    data = {
      current: [],
      recent: [ worldEventView({
        id: 'h0',
        kind: 'horde',
        code: 'ash_night',
        status: 'finished',
        finished_at: Date.now() - 3_600_000,
        region: null,
        effects: null,
        horde: { wave: 6, wave_count: 6, next_wave_at: null, destroyed_ratio: 0.85, tier: 3 },
      }) ],
    }
    render(<WorldEventsPage />)

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '85')
    // The status chip and the end time.
    expect(screen.getAllByText(/^Terminé/)).toHaveLength(2)
    expect(screen.queryByText(/Prochaine vague/)).toBeNull()
  })

  it('sends explorers to an unexplored convoy, and shows a region on the map', () => {
    data = {
      current: [
        worldEventView({ id: 'convoy', kind: 'opportunity', code: 'crashed_convoy', region: null, effects: null, point: { x: 30, y: 30 }, convoy: null }),
        worldEventView({ id: 'storm', status: 'announced', starts_at: Date.now() + 3_600_000 }),
      ],
      recent: [],
    }
    render(<WorldEventsPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Explorer' }))
    expect(navigate).toHaveBeenLastCalledWith({ to: '/city/c1/world/movement/send', search: { step: 'ordre', x: 30, y: 30, action: 'explore' } })
    expect(screen.getByText(/^Début dans/)).toBeInTheDocument()
    expect(screen.getByText(/^Région de/)).toBeInTheDocument()
    const [ , regionButton ] = screen.getAllByRole('button', { name: 'Voir sur la carte' })
    fireEvent.click(regionButton)
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ search: expect.anything() }))
  })

  describe('favourable weather and seeding (slice 076)', () => {
    const HOUR = 3_600_000
    const target = (overrides: Record<string, unknown> = {}) => ({
      kind: 'city',
      id: 'c1',
      name: 'Aube',
      coordinates: { x: 40, y: 55 },
      owner_name: 'Joueur',
      relation: 'mine',
      window: { from: Date.now() - HOUR, to: Date.now() + 2 * HOUR },
      ends_at: Date.now() + 2 * HOUR,
      cost: { plastic: 3600, mushroom: 3600, plasma: 360 },
      available: true,
      reason: null,
      ...overrides,
    })

    it('shows an Embellie with its own effects, and no seeding', () => {
      meteorology = 3
      options = { radius: 2, max_duration_ms: 8 * HOUR, remaining: 3, targets: [ target() ] }
      data = {
        current: [
          worldEventView({
            id: 'rain',
            code: 'fertile_rain',
            ends_at: Date.now() + 5 * HOUR,
            effects: { polarity: 'favourable', resource_multipliers: { mushroom: 1.4, water: 1.2 } },
          }),
        ],
        recent: [],
      }
      render(<WorldEventsPage />)
      expect(screen.getByRole('heading', { name: /Pluie fertile/ })).toBeInTheDocument()
      expect(screen.getByText(/^Champignons des villes et avant-postes de la région \+40/)).toBeInTheDocument()
      expect(screen.getByText(/^Eau pure des villes de la région \+20/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Ensemencer' })).not.toBeInTheDocument()
    })

    it('lists the open Trouées of a storm and offers « Ensemencer » with Météorologie and a place to protect', () => {
      data = {
        current: [
          worldEventView({
            id: 'storm',
            ends_at: Date.now() + 5 * HOUR,
            clearings: [
              { id: 'k1', center: { x: 40, y: 55 }, radius: 2, starts_at: Date.now() - HOUR, ends_at: Date.now() + HOUR, player_name: 'Joueur Allié', alliance_tag: 'TAG', mine: false },
              { id: 'k2', center: { x: 41, y: 50 }, radius: 1, starts_at: Date.now() - 2 * HOUR, ends_at: Date.now() - 1000, player_name: 'Joueur', alliance_tag: null, mine: true },
            ],
          }),
        ],
        recent: [],
      }
      const { rerender } = render(<WorldEventsPage />)
      const clearings = screen.getByRole('region', { name: 'Trouées' })
      expect(within(clearings).getAllByRole('listitem')).toHaveLength(1)
      expect(within(clearings).getByText(/rayon 2 · jusqu'à .* · par Joueur Allié \[TAG\]/)).toBeInTheDocument()
      // Without Météorologie, no button.
      expect(screen.queryByRole('button', { name: 'Ensemencer' })).not.toBeInTheDocument()

      meteorology = 1
      options = { radius: 1, max_duration_ms: 8 * HOUR, remaining: 3, targets: [ target() ] }
      rerender(<WorldEventsPage />)
      fireEvent.click(screen.getByRole('button', { name: 'Ensemencer' }))
      expect(navigate).toHaveBeenLastCalledWith({ to: '/events', search: { seed: 'storm' } })

      // No place to protect: no button.
      options = { radius: 1, max_duration_ms: 8 * HOUR, remaining: 3, targets: [] }
      rerender(<WorldEventsPage />)
      expect(screen.queryByRole('button', { name: 'Ensemencer' })).not.toBeInTheDocument()
    })

    it('opens the seeding dialog from `?seed=`, prefilled, and launches after confirmation', () => {
      meteorology = 2
      search = { seed: 'storm', target_kind: 'city', target_id: 'c2' }
      options = {
        radius: 2,
        max_duration_ms: 8 * HOUR,
        remaining: 2,
        targets: [
          target(),
          target({ id: 'c2', name: 'Alliée', coordinates: { x: 43, y: 55 }, owner_name: 'Joueur Allié', relation: 'ally', cost: { plastic: 1800, mushroom: 1800, plasma: 180 } }),
          target({ id: 'c3', name: 'Levant', coordinates: { x: 48, y: 55 }, available: false, reason: 'not-covered-yet', ends_at: null }),
        ],
      }
      data = { current: [ worldEventView({ id: 'storm', ends_at: Date.now() + 5 * HOUR }) ], recent: [] }
      render(<WorldEventsPage />)
      expect(screen.getByRole('dialog', { name: 'Ensemencer la tempête' })).toBeInTheDocument()
      const select = screen.getByLabelText('Au-dessus de') as HTMLSelectElement
      expect(select.value).toBe('city:c2')
      expect(screen.getByRole('option', { name: /Levant .* pas encore sous le nuage/ })).toBeDisabled()
      expect(screen.getByText('2 cases')).toBeInTheDocument()
      expect(screen.getByText('2 ensemencements restants sur cet événement')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Ensemencer' }))
      fireEvent.click(screen.getByRole('button', { name: /Confirmer/ }))
      expect(launch).toHaveBeenCalledWith({ city_id: 'c1', target: { kind: 'city', id: 'c2' } }, expect.anything())

      fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
      expect(navigate).toHaveBeenLastCalledWith({ to: '/events', search: {} })
    })

    it('without Météorologie, the dialog says what to research', () => {
      search = { seed: 'storm' }
      data = { current: [ worldEventView({ id: 'storm', code: 'mist', ends_at: Date.now() + 5 * HOUR }) ], recent: [] }
      render(<WorldEventsPage />)
      expect(screen.getByRole('dialog', { name: 'Ensemencer la brume' })).toBeInTheDocument()
      expect(screen.getByText(/Recherchez Météorologie pour ensemencer les nuages\./)).toBeInTheDocument()
    })
  })
})
