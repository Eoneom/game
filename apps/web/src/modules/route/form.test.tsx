import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AllianceRole, FactionCode, OutpostType, TroopCode } from '@eoneom/api-client'

import { RouteForm, defaultDestination, destinationsFor, parseRouteEndpointKey, type RoutePlace } from '#route/form'
import type { RouteItem } from '@eoneom/api-client'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { allianceKeys } from '#alliance/hooks'
import { troopKeys } from '#troop/hooks'

/** Slice 061: the « Nouvelle route » form, its allowed destinations and its preview. */

const create = vi.fn()
const update = vi.fn()

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: null }) }))
vi.mock('#route/hooks', () => ({
  useCreateRoute: () => ({ mutate: create, isPending: false }),
  useUpdateRoute: () => ({ mutate: update, isPending: false }),
}))
vi.mock('#movement/api/estimate', () => ({
  useMovementEstimate: (input: unknown) => ({
    data: input ? { transport_capacity: 20_000, duration: 5_400, route: { steps: 4, road_steps: 1 } } : undefined,
  }),
}))

const place = (key: string, x: number, y: number): RoutePlace => {
  const [ kind, id ] = key.split(':') as [ 'city' | 'outpost', string ]
  return { key, endpoint: { kind, id }, label: key, coordinates: { x, y } }
}

let queryClient: QueryClient

const troop = (code: TroopCode, count: number, route_reserved = 0) => ({
  id: code,
  code,
  count,
  exchange_reserved: 0,
  route_reserved,
  cost: { plastic: 0, mushroom: 0, plasma: 0, duration: 0 },
  requirement: { buildings: [], technologies: [] },
})

const seed = () => {
  queryClient.setQueryData(cityKeys.all, {
    cities: [
      { id: 'c1', name: 'Alpha', coordinates: { x: 3, y: 4 } },
      { id: 'c2', name: 'Beta', coordinates: { x: 30, y: 40 } },
    ],
    count_limit: 3,
  })
  queryClient.setQueryData(outpostKeys.all, {
    outposts: [
      { id: 'o1', coordinates: { x: 5, y: 6 }, type: OutpostType.PERMANENT, plastic: 0, mushroom: 0, plasma: 0 },
      { id: 'o2', coordinates: { x: 9, y: 9 }, type: OutpostType.TEMPORARY, plastic: 0, mushroom: 0, plasma: 0 },
    ],
    count_limit: 2,
  })
  queryClient.setQueryData(allianceKeys.mine, {
    viewer_player_id: 'me',
    cooldown_until: null,
    route_refused_player_ids: [],
    alliance: {
      id: 'a1',
      name: 'Routiers',
      tag: 'RTE',
      description: '',
      faction_code: FactionCode.THE_CONFEDERATION,
      created_at: 0,
      viewer_role: AllianceRole.CHEF,
      members: [
        { player_id: 'me', name: 'Moi', role: AllianceRole.CHEF, joined_at: 0, cities: [] },
        { player_id: 'p2', name: 'Allié', role: AllianceRole.MEMBRE, joined_at: 0, cities: [ { id: 'c9', name: 'Gamma', coordinates: { x: 20, y: 20 } } ] },
      ],
    },
  })
  queryClient.setQueryData(troopKeys.outpostList('o1'), [
    troop(TroopCode.LIGHT_TRANSPORTER, 5, 2),
    troop(TroopCode.EXPLORER, 3),
  ])
}

const renderForm = (props: Partial<React.ComponentProps<typeof RouteForm>> = {}) => render(
  <QueryClientProvider client={queryClient}>
    <RouteForm defaultOrigin={{ kind: 'outpost', id: 'o1' }} onDone={vi.fn()} onCancel={vi.fn()} {...props} />
  </QueryClientProvider>
)

describe('RouteForm (slice 061)', () => {
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    create.mockReset()
    update.mockReset()
    seed()
  })

  it('offers own cities, own outposts from a city only, and allies\' cities', () => {
    const places = {
      own: [ place('city:c1', 3, 4), place('city:c2', 30, 40), place('outpost:o1', 5, 6) ],
      allies: [ place('city:c9', 20, 20) ],
    }
    expect(destinationsFor(places.own[2], places).map(entry => entry.key)).toEqual([ 'city:c1', 'city:c2', 'city:c9' ])
    expect(destinationsFor(places.own[0], places).map(entry => entry.key)).toEqual([ 'city:c2', 'outpost:o1', 'city:c9' ])
    expect(defaultDestination(places.own[2], places)?.key).toBe('city:c1')
  })

  it('prefills the origin, sends to the nearest own city, and lists free carriers only', () => {
    renderForm()
    const origin = screen.getByRole('combobox', { name: 'Départ' }) as HTMLSelectElement
    expect(origin.value).toBe('outpost:o1')
    // The temporary outpost cannot be a route origin.
    expect(within(origin).queryByText('Avant-poste (9, 9)')).toBeNull()
    const destination = screen.getByRole('combobox', { name: 'Destination' }) as HTMLSelectElement
    expect(destination.value).toBe('city:c1')
    expect(within(destination).getByText('[RTE] Allié · Gamma (20, 20)')).toBeInTheDocument()
    expect(within(destination).queryByText(/Avant-poste/)).toBeNull()
    expect(screen.getByText('/ 3 libres')).toBeInTheDocument()
    // Only carrier-role units can be assigned.
    expect(screen.getAllByRole('spinbutton', { name: /affectés/ })).toHaveLength(1)
  })

  it('previews load, travel time and trips per day, then creates the route', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.clear(screen.getByRole('spinbutton', { name: /affectés/ }))
    await user.type(screen.getByRole('spinbutton', { name: /affectés/ }), '2')
    await user.clear(screen.getByRole('spinbutton', { name: 'Quantité de plastique' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Quantité de plastique' }), '8000')
    await user.clear(screen.getByRole('spinbutton', { name: 'Réserve de plastique' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Réserve de plastique' }), '500')

    const preview = screen.getByRole('region', { name: 'Aperçu' })
    expect(preview).toHaveTextContent(/Chargement : 8\s000 \/ 20\s000/)
    expect(preview).toHaveTextContent('Trajet : 1 h 30 · 4 cases, dont 1 de route')
    expect(preview).toHaveTextContent('Environ 4 convois par jour')

    await user.click(screen.getByRole('button', { name: 'Créer la route' }))
    expect(create).toHaveBeenCalledWith({
      origin: { kind: 'outpost', id: 'o1' },
      destination: { kind: 'city', id: 'c1' },
      carriers: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 2 } ],
      cargo: {
        plastic: { amount: 8_000, reserve: 500 },
        mushroom: { amount: 0, reserve: 0 },
        plasma: { amount: 0, reserve: 0 },
        water: { amount: 0, reserve: 0 },
      },
      rule: { kind: 'interval', every_ms: 6 * 3_600_000 },
    }, expect.anything())
  })

  it('blocks a load over the capacity and hides water toward an outpost', async () => {
    const user = userEvent.setup()
    queryClient.setQueryData(troopKeys.cityList('c1'), {
      troops: [ troop(TroopCode.LIGHT_TRANSPORTER, 4) ],
      recruit_queue: [],
      recruit_queue_limit: 0,
    })
    renderForm({ defaultOrigin: { kind: 'city', id: 'c1' } })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Destination' }), 'outpost:o1')
    expect(screen.queryByRole('spinbutton', { name: 'Quantité de eau pure' })).toBeNull()
    expect(screen.getByText('Un avant-poste ne stocke pas d’eau.')).toBeInTheDocument()

    await user.type(screen.getByRole('spinbutton', { name: /affectés/ }), '1')
    await user.clear(screen.getByRole('spinbutton', { name: 'Quantité de plastique' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Quantité de plastique' }), '25000')
    expect(screen.getByText('Le chargement dépasse la capacité des transporteurs.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Créer la route' })).toBeDisabled()
  })

  it('reads the endpoint of a prefill key', () => {
    expect(parseRouteEndpointKey('city:c1')).toEqual({ kind: 'city', id: 'c1' })
    expect(parseRouteEndpointKey('outpost:o1')).toEqual({ kind: 'outpost', id: 'o1' })
    expect(parseRouteEndpointKey('site:s1')).toBeNull()
    expect(parseRouteEndpointKey('city')).toBeNull()
    expect(parseRouteEndpointKey(undefined)).toBeNull()
  })

  it('asks for an origin, then says when it has no free carrier, and cancels', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    renderForm({ defaultOrigin: null, onCancel })

    expect(screen.getByRole('combobox', { name: 'Destination' })).toBeDisabled()
    expect(screen.getAllByText('Choisissez un départ.')).toHaveLength(2)
    expect(screen.getByText('Choisissez une destination.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Origine → Destination')).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Départ' }), 'city:c2')
    expect(screen.getByText('Aucun transporteur libre à ce départ.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Beta → Alpha')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('refuses an interval out of 15 min … 7 days and switches between the departure rules', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.clear(screen.getByRole('spinbutton', { name: 'Heures' }))
    await user.clear(screen.getByRole('spinbutton', { name: 'Minutes' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Minutes' }), '10')
    expect(screen.getByText('Intervalle entre 15 min et 7 jours.')).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Règle de départ' }), 'origin_fill')
    expect(screen.queryByText('Intervalle entre 15 min et 7 jours.')).toBeNull()
    expect(screen.getByRole('spinbutton', { name: 'Remplissage' })).toHaveValue(80)
    expect(screen.queryByText(/convois par jour/)).toBeNull()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Règle de départ' }), 'destination_below')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ressource du seuil' }), 'water')
    expect(screen.getByRole('spinbutton', { name: 'Seuil' })).toHaveValue(10_000)
  })

  it('refuses a water threshold toward an outpost', async () => {
    const user = userEvent.setup()
    renderForm({ defaultOrigin: { kind: 'city', id: 'c1' } })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Règle de départ' }), 'destination_below')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ressource du seuil' }), 'water')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Destination' }), 'outpost:o1')

    expect(within(screen.getByRole('list')).getByText('Un avant-poste ne stocke pas d’eau.')).toBeInTheDocument()
  })

  it('edits a route: its values prefilled, its own carriers counted as free, saved by id', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const route = {
      id: 'route-1',
      name: 'Plastique du camp',
      origin: { kind: 'outpost', id: 'o1' },
      destination: { kind: 'city', id: 'c2' },
      carriers: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 2 } ],
      cargo: {
        plastic: { amount: 1000, reserve: 0 },
        mushroom: { amount: 0, reserve: 0 },
        plasma: { amount: 0, reserve: 0 },
        water: { amount: 0, reserve: 0 },
      },
      rule: { kind: 'origin_fill', percent: 90 },
      on_trip: false,
    } as unknown as RouteItem
    update.mockImplementation((_: unknown, options: { onSuccess: (data: { route: RouteItem }) => void }) => options.onSuccess({ route }))
    renderForm({ route, onDone })

    expect(screen.getByRole('form', { name: 'Modifier la route' })).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveValue('Plastique du camp')
    expect((screen.getByRole('combobox', { name: 'Destination' }) as HTMLSelectElement).value).toBe('city:c2')
    expect(screen.getByRole('spinbutton', { name: 'Remplissage' })).toHaveValue(90)
    // 5 transporters, 2 reserved by this very route: all 5 can serve it.
    expect(screen.getByText('/ 5 libres')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      route_id: 'route-1',
      name: 'Plastique du camp',
      carriers: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 2 } ],
      rule: { kind: 'origin_fill', percent: 90 },
    }), expect.anything())
    expect(onDone).toHaveBeenCalledWith('route-1')
  })

  it('prefills a « below » rule and an interval rule of a route being edited', () => {
    const base = {
      id: 'route-2',
      name: '',
      origin: { kind: 'outpost', id: 'o1' },
      destination: { kind: 'city', id: 'c1' },
      carriers: [],
      cargo: { plastic: { amount: 0, reserve: 0 }, mushroom: { amount: 0, reserve: 0 }, plasma: { amount: 0, reserve: 0 }, water: { amount: 0, reserve: 0 } },
      on_trip: true,
    }
    const { unmount } = renderForm({ route: { ...base, rule: { kind: 'destination_below', resource: 'mushroom', amount: 500 } } as unknown as RouteItem })
    expect(screen.getByRole('spinbutton', { name: 'Seuil' })).toHaveValue(500)
    expect((screen.getByRole('combobox', { name: 'Ressource du seuil' }) as HTMLSelectElement).value).toBe('mushroom')
    unmount()

    renderForm({ route: { ...base, rule: { kind: 'interval', every_ms: 90 * 60_000 } } as unknown as RouteItem })
    expect(screen.getByRole('spinbutton', { name: 'Heures' })).toHaveValue(1)
    expect(screen.getByRole('spinbutton', { name: 'Minutes' })).toHaveValue(30)
  })
})
