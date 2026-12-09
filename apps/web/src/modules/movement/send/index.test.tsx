import React, { useState } from 'react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CombatStrategy,
  FactionCode,
  MovementAction,
  TechnologyCode,
  TroopCode,
  TroopMovementEstimateDataResponse,
} from '@eoneom/api-client'

import { MovementSendWizard } from '#movement/send'
import { MovementSendState, parseMovementSendSearch } from '#movement/send/search'
import { troopKeys } from '#troop/hooks'
import { technologyKeys } from '#technology/hooks'
import { cityKeys } from '#city/hooks'
import { outpostKeys } from '#outpost/hooks'
import { allianceKeys } from '#alliance/hooks'
import { destinationKeys, DestinationInfo } from '#movement/api/destination'
import { formatArrivalClock } from '#movement/clock'
import { wreckageKey } from '#map/wreckage'
import { postKeys } from '#movement/post/hooks'

/** Slice 045: the send wizard with the URL store (props) and a local-state store (map drawer host). */

const mutate = vi.fn()
const redirectMutate = vi.fn()
let estimate: TroopMovementEstimateDataResponse | undefined

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: null }) }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
}))
vi.mock('#movement/api/estimate', () => ({
  useMovementEstimate: (input: unknown) => ({ data: input ? estimate : undefined, isFetching: false }),
}))
vi.mock('#movement/control/hooks', () => ({
  useRedirectMovement: () => ({ mutate: redirectMutate, isPending: false }),
}))
vi.mock('#troop/hooks', async (importOriginal) => ({
  ...await importOriginal<typeof import('#troop/hooks')>(),
  useCreateMovement: () => ({ mutate, isPending: false }),
}))

const NOW = new Date('2026-11-27T10:00:00').getTime()
const ENEMY = { x: 14, y: 9 }

const baseEstimate: TroopMovementEstimateDataResponse = {
  distance: 70_000,
  path: [ [ 1, 1 ], [ 5, 5 ], [ 5, 8 ] ],
  route: { steps: 7, road_steps: 2 },
  duration: 90,
  speed: 1.2,
  transport_capacity: 0,
  destination_capacity_exceeded: false,
  crosses_foreign_territory: false,
  modifiers: { propulsion_level: 2, non_combat_speed_multiplier: 1, carrier_capacity_multiplier: 1 },
  site: null,
  interception: null,
  intercept_error: null,
  regroup: 0,
}

const troopEntry = (code: TroopCode, count: number, exchange_reserved = 0) => ({
  id: code,
  code,
  count,
  exchange_reserved,
  cost: { plastic: 0, mushroom: 0, plasma: 0, duration: 0 },
  requirement: { buildings: [], technologies: [] },
})

let queryClient: QueryClient
let store: Record<string, string>

const seed = ({ capacity = { used: 1, limit: 5 }, espionage = 1 } = {}) => {
  queryClient.setQueryData(cityKeys.detail('c1'), {
    id: 'c1',
    name: 'Alpha',
    coordinates: { x: 12, y: 7 },
    plastic: 1000,
    mushroom: 1000,
    plasma: 10,
    water: 100,
  })
  queryClient.setQueryData(troopKeys.cityList('c1'), {
    troops: [
      troopEntry(TroopCode.LEGIONNAIRE, 20),
      troopEntry(TroopCode.EXPLORER, 4),
      troopEntry(TroopCode.LIGHT_TRANSPORTER, 3, 1),
    ],
    recruit_queue: [],
    recruit_queue_limit: 0,
  })
  queryClient.setQueryData(troopKeys.movementCapacity, capacity)
  queryClient.setQueryData(technologyKeys.list(), {
    technologies: [ { code: TechnologyCode.ESPIONAGE, level: espionage } ],
    research_queue: [],
  })
  queryClient.setQueryData(cityKeys.all, { cities: [ { id: 'c1', name: 'Alpha', coordinates: { x: 12, y: 7 } } ], count_limit: 3 })
  queryClient.setQueryData(outpostKeys.all, { outposts: [], count_limit: 1 })
  queryClient.setQueryData(allianceKeys.mine, { viewer_player_id: 'me', cooldown_until: null, alliance: null })
  const enemy: DestinationInfo = {
    kind: 'enemy_city',
    settlement: { name: 'Brasier', alliance_tag: 'ABC', faction_code: FactionCode.THE_ASH_LITURGY, seen_at: null },
  }
  queryClient.setQueryData([ ...destinationKeys.info(ENEMY), null ], enemy)
}

const wrap = (ui: React.ReactElement) => <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>

const recapState = (overrides: Record<string, unknown> = {}): MovementSendState => parseMovementSendSearch({
  step: 'recap',
  x: ENEMY.x,
  y: ENEMY.y,
  action: MovementAction.ATTACK,
  troops: `${TroopCode.LEGIONNAIRE}:5`,
  ...overrides,
})

describe('MovementSendWizard (slice 045)', () => {
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    estimate = baseEstimate
    mutate.mockReset()
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('computes the arrival time from the duration in seconds (now + duration × 1000)', async () => {
    vi.useFakeTimers({ now: NOW })
    seed()
    render(wrap(
      <MovementSendWizard origin={{ kind: 'city', id: 'c1' }} state={recapState()} onStateChange={vi.fn()} onSent={vi.fn()} onCancel={vi.fn()} />
    ))

    expect(screen.getByTestId('estimated-arrival')).toHaveTextContent(formatArrivalClock(NOW + 90_000, NOW))
    expect(screen.getByTestId('estimated-arrival')).toHaveTextContent('10:01:30')
    expect(screen.getByText('Propulsion tactique niv. 2')).toBeInTheDocument()
    expect(screen.getByText('Attaquer — Ville ennemie [ABC] Brasier — Liturgie des cendres (14, 9) depuis Alpha (12, 7)')).toBeInTheDocument()

    // Refreshed every second.
    await act(async () => {
      vi.advanceTimersByTime(5_000)
    })
    expect(screen.getByTestId('estimated-arrival')).toHaveTextContent('10:01:35')
  })

  it('notes a crossing of foreign land on an attack, naming no owner (slice 065)', () => {
    seed()
    estimate = { ...baseEstimate, crosses_foreign_territory: true }
    const { unmount } = render(wrap(
      <MovementSendWizard origin={{ kind: 'city', id: 'c1' }} state={recapState()} onStateChange={vi.fn()} onSent={vi.fn()} onCancel={vi.fn()} />
    ))
    const note = screen.getByText('Ce trajet traverse un territoire étranger')
    expect(note.textContent).toBe('Ce trajet traverse un territoire étranger')
    unmount()

    estimate = baseEstimate
    render(wrap(
      <MovementSendWizard origin={{ kind: 'city', id: 'c1' }} state={recapState()} onStateChange={vi.fn()} onSent={vi.fn()} onCancel={vi.fn()} />
    ))
    expect(screen.queryByText('Ce trajet traverse un territoire étranger')).not.toBeInTheDocument()
  })

  it('disables « Envoyer » with the blocking warning when the movement cap is reached', () => {
    seed({ capacity: { used: 5, limit: 5 } })
    render(wrap(
      <MovementSendWizard origin={{ kind: 'city', id: 'c1' }} state={recapState()} onStateChange={vi.fn()} onSent={vi.fn()} onCancel={vi.fn()} />
    ))

    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
    expect(screen.getByText(/Limite de mouvements simultanés atteinte/)).toHaveAttribute('data-blocking', 'true')
    // Page layout, step 3: the summary carries the movement cap; the side « Récapitulatif » is gone.
    expect(screen.getByRole('meter', { name: 'Mouvements simultanés' })).toHaveTextContent('5 / 5')
    expect(screen.queryByRole('region', { name: 'Récapitulatif' })).not.toBeInTheDocument()
  })

  it('sends the URL state, remembers the target and hands the new movement to onSent', async () => {
    seed()
    mutate.mockImplementation((_params, options: { onSuccess: (data: { movement_id: string }) => void }) => {
      options.onSuccess({ movement_id: 'new-movement' })
    })
    const onSent = vi.fn()
    render(wrap(
      <MovementSendWizard
        origin={{ kind: 'city', id: 'c1' }}
        state={recapState({ strategy: CombatStrategy.HOLD_THE_LINE, troops: `${TroopCode.LEGIONNAIRE}:50,${TroopCode.EXPLORER}:2` })}
        onStateChange={vi.fn()}
        onSent={onSent}
        onCancel={vi.fn()}
      />
    ))

    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }))

    // Counts clamped to the 20 available legionnaires; scouts are dropped from an attack.
    expect(mutate).toHaveBeenCalledWith({
      action: MovementAction.ATTACK,
      origin: { x: 12, y: 7 },
      destination: ENEMY,
      troops: [ { code: TroopCode.LEGIONNAIRE, count: 20 } ],
      resources: undefined,
      combat_strategy: CombatStrategy.HOLD_THE_LINE,
    }, expect.anything())
    expect(onSent).toHaveBeenCalledWith('new-movement')
    expect(JSON.parse(store['eoneom:movement:recent-targets:me'])[0]).toMatchObject({ coordinates: ENEMY, action: MovementAction.ATTACK })
  })

  it('falls back from « recap » to « ordre » without troops, replacing the URL', () => {
    seed()
    const onStateChange = vi.fn()
    render(wrap(
      <MovementSendWizard
        origin={{ kind: 'city', id: 'c1' }}
        state={recapState({ troops: undefined })}
        onStateChange={onStateChange}
        onSent={vi.fn()}
        onCancel={vi.fn()}
      />
    ))

    expect(onStateChange).toHaveBeenCalledWith(expect.objectContaining({ step: 'ordre' }), { push: false })
  })

  it('works with a local-state store (map drawer): prefill, action, troops, steps', async () => {
    seed({ espionage: 0 })
    const onSent = vi.fn()
    const Drawer: React.FC = () => {
      // The 044 drawer prefill `{ origin, destination, action? }`.
      const [ state, setState ] = useState<MovementSendState>(parseMovementSendSearch({ step: 'ordre', x: ENEMY.x, y: ENEMY.y }))
      return (
        <MovementSendWizard
          origin={{ kind: 'city', id: 'c1' }}
          state={state}
          onStateChange={next => setState(next)}
          onSent={onSent}
          onCancel={vi.fn()}
          layout="drawer"
        />
      )
    }
    render(wrap(<Drawer />))

    // Espionnage 0: « Espionner » is shown but disabled, so « Attaquer » is the only choice and is preselected.
    expect(screen.getByRole('radio', { name: /Espionner/ })).toBeDisabled()
    expect(screen.getByText('Recherchez l\'Espionnage pour envoyer des espions.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Attaquer/ })).toBeChecked()

    // Scouts cannot attack.
    expect(screen.getByRole('spinbutton', { name: 'Explorateur' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Légionnaire : maximum' }))
    expect(screen.getByRole('spinbutton', { name: 'Légionnaire' })).toHaveValue(20)
    // Reserved carriers stay home: 3 − 1.
    expect(screen.getByRole('button', { name: 'Tout' })).toBeInTheDocument()

    // Drawer layout: the recap sits below the steps 1 and 2.
    expect(screen.getByRole('region', { name: 'Récapitulatif' })).toHaveTextContent('20 unités')
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }))
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeInTheDocument()
    // Step 3 is the summary: no side recap, but nothing it showed is lost (troops, order line, movement cap).
    expect(screen.queryByRole('region', { name: 'Récapitulatif' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Troupes envoyées' })).toHaveTextContent('20 unités')
    expect(screen.getByText(/^Attaquer — .* depuis Alpha \(12, 7\)$/)).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Mouvements simultanés' })).toHaveTextContent('1 / 5')

    await userEvent.click(within(screen.getByRole('list', { name: 'Étapes' })).getByRole('button', { name: '1 Destination' }))
    expect(screen.getByRole('spinbutton', { name: 'X' })).toHaveValue(ENEMY.x)
    expect(screen.getByRole('spinbutton', { name: 'Y' })).toHaveValue(ENEMY.y)
  })

  it('zeroes the troops the new action forbids and says so', async () => {
    seed({ espionage: 1 })
    const Host: React.FC = () => {
      const [ state, setState ] = useState<MovementSendState>(parseMovementSendSearch({
        step: 'ordre',
        x: ENEMY.x,
        y: ENEMY.y,
        action: MovementAction.SPY,
        troops: `${TroopCode.EXPLORER}:3`,
      }))
      return (
        <MovementSendWizard origin={{ kind: 'city', id: 'c1' }} state={state} onStateChange={setState} onSent={vi.fn()} onCancel={vi.fn()} />
      )
    }
    render(wrap(<Host />))

    expect(screen.getByRole('spinbutton', { name: 'Explorateur' })).toHaveValue(3)
    await userEvent.click(screen.getByRole('radio', { name: /Attaquer/ }))
    expect(screen.getByText('Les troupes non autorisées pour cet ordre ont été retirées.')).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Explorateur' })).toHaveValue(0)
  })

  describe('« Récupérer » (slice 048)', () => {
    const HOME = { x: 12, y: 7 }
    const seedWreckage = (cells: { x: number; y: number; plastic: number; seen_at: number | null; visible?: boolean }[]) =>
      queryClient.setQueryData(wreckageKey, {
        cells: cells.map(cell => ({
          x: cell.x,
          y: cell.y,
          wreckage: { plastic: cell.plastic, mushroom: 0, plasma: 0 },
          seen_at: cell.seen_at,
          source: cell.visible ? null : 'spy',
          visible: Boolean(cell.visible),
          world_event_id: cell.visible ? 'event-1' : null,
        })),
      })

    it('offers the card on an enemy city with a record, keeps collectors only and compares capacity to the wreckage', async () => {
      seed()
      seedWreckage([ { ...ENEMY, plastic: 25_000, seen_at: Date.now() - 3 * 3_600_000 } ])
      estimate = { ...baseEstimate, transport_capacity: 20_000 }
      const Host: React.FC = () => {
        const [ state, setState ] = useState<MovementSendState>(parseMovementSendSearch({ step: 'ordre', x: ENEMY.x, y: ENEMY.y }))
        return <MovementSendWizard origin={{ kind: 'city', id: 'c1' }} state={state} onStateChange={setState} onSent={vi.fn()} onCancel={vi.fn()} />
      }
      render(wrap(<Host />))

      await userEvent.click(screen.getByRole('radio', { name: /Récupérer/ }))
      expect(screen.getByRole('spinbutton', { name: 'Légionnaire' })).toBeDisabled()
      expect(screen.getByRole('spinbutton', { name: 'Explorateur' })).toBeDisabled()
      expect(screen.getByRole('spinbutton', { name: 'Transporteur léger' })).toBeEnabled()

      await userEvent.click(screen.getByRole('button', { name: 'Transporteur léger : maximum' }))
      const capacity = screen.getByRole('region', { name: 'Capacité de récupération' })
      expect(capacity).toHaveTextContent('Capacité 20 000 / épaves connues 25 000')
      expect(within(capacity).getByRole('status')).toHaveTextContent('Capacité insuffisante pour tout ramasser')
    })

    it('hints a blind pickup when the link asks for « Récupérer » without a record', () => {
      seed()
      render(wrap(
        <MovementSendWizard
          origin={{ kind: 'city', id: 'c1' }}
          state={parseMovementSendSearch({ step: 'ordre', x: ENEMY.x, y: ENEMY.y, action: MovementAction.COLLECT })}
          onStateChange={vi.fn()}
          onSent={vi.fn()}
          onCancel={vi.fn()}
        />
      ))

      expect(screen.getByRole('radio', { name: /Récupérer/ })).toBeChecked()
      expect(screen.getByText('Aucune épave connue ici : vous irez à l\'aveugle.')).toBeInTheDocument()
    })

    it('allows the origin cell for a local pickup only, with the age of the record in the summary', () => {
      seed()
      seedWreckage([ { ...HOME, plastic: 900, seen_at: Date.now() - 2 * 3_600_000 } ])
      queryClient.setQueryData([ ...destinationKeys.info(HOME), null ], { kind: 'own_city', settlement: { name: 'Alpha', alliance_tag: null, faction_code: FactionCode.THE_CONFEDERATION } })
      estimate = { ...baseEstimate, duration: 300, transport_capacity: 10_000 }
      const onStateChange = vi.fn()
      render(wrap(
        <MovementSendWizard
          origin={{ kind: 'city', id: 'c1' }}
          state={parseMovementSendSearch({ step: 'recap', ...HOME, action: MovementAction.COLLECT, troops: `${TroopCode.LIGHT_TRANSPORTER}:1` })}
          onStateChange={onStateChange}
          onSent={vi.fn()}
          onCancel={vi.fn()}
        />
      ))

      // No fallback to « destination »: the origin cell is allowed for « Récupérer ».
      expect(onStateChange).not.toHaveBeenCalledWith(expect.objectContaining({ step: 'destination' }), expect.anything())
      expect(screen.getByText('Épaves vues il y a 2 h : la quantité a pu changer.')).toBeInTheDocument()
      expect(screen.getByText('5 min 00 s')).toBeInTheDocument()
    })
  })
})

describe('MovementSendWizard: halt and interception (slice 068)', () => {
  const FIELD = { x: 20, y: 20 }

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    estimate = baseEstimate
    mutate.mockReset()
    redirectMutate.mockReset()
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value },
    })
    seed({ capacity: { used: 5, limit: 5 } })
    queryClient.setQueryData([ ...destinationKeys.info(FIELD), null ], { kind: 'empty' } satisfies DestinationInfo)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('redirects a movement from its current cell with its troops and cargo locked, slot kept', async () => {
    queryClient.setQueryData(troopKeys.movement('m1'), {
      action: MovementAction.TRANSPORT,
      kind: 'outgoing',
      combat_strategy: null,
      battle_id: null,
      route_id: null,
      origin: { x: 12, y: 7 },
      destination: { x: 30, y: 30 },
      departure_at: 0,
      arrive_at: 10_000,
      resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
      troops: [ { code: TroopCode.LEGIONNAIRE, count: 8 } ],
      site: null,
      site_event: null,
      current: { coordinates: { x: 13, y: 8 }, index: 1 },
      leg_departure_at: 0,
      leg_start_index: 0,
      paused_until: null,
      target_movement_id: null,
      controls: { can_halt: true, can_redirect: true, reason: null },
    })
    estimate = { ...baseEstimate, regroup: 30 }
    render(wrap(
      <MovementSendWizard
        origin={{ kind: 'city', id: 'c1' }}
        state={parseMovementSendSearch({ step: 'recap', ...ENEMY, action: MovementAction.ATTACK, redirect: 'm1' })}
        onStateChange={vi.fn()}
        onSent={vi.fn()}
        onCancel={vi.fn()}
      />
    ))

    expect(screen.getByRole('heading', { name: 'Modifier l\'ordre' })).toBeInTheDocument()
    expect(screen.getByText(/^Nouvel ordre : Attaquer .* depuis Position actuelle \(13, 8\)$/)).toBeInTheDocument()
    expect(screen.getByText('30 s')).toBeInTheDocument()
    // The movement cap does not apply: a redirection keeps its slot.
    expect(screen.queryByText(/Limite de mouvements simultanés atteinte/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Modifier l\'ordre' }))
    expect(redirectMutate).toHaveBeenCalledWith(expect.objectContaining({
      movement_id: 'm1',
      destination: ENEMY,
      action: MovementAction.ATTACK,
    }), expect.anything())
    expect(mutate).not.toHaveBeenCalled()
  })

  it('says the movement has ended instead of turning « Modifier » into a new send', async () => {
    queryClient.setQueryData(troopKeys.movement('m1'), null)
    const onCancel = vi.fn()
    render(wrap(
      <MovementSendWizard
        origin={{ kind: 'city', id: 'c1' }}
        state={parseMovementSendSearch({ step: 'recap', ...ENEMY, action: MovementAction.ATTACK, redirect: 'm1' })}
        onStateChange={vi.fn()}
        onSent={vi.fn()}
        onCancel={onCancel}
      />
    ))

    expect(screen.getByText('Ce mouvement est terminé : il ne peut plus être modifié.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Envoyer des troupes' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Envoyer' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
    expect(mutate).not.toHaveBeenCalled()
  })

  it('intercepts without a destination step, showing the meeting', async () => {
    seed()
    estimate = {
      ...baseEstimate,
      interception: { coordinates: { x: 16, y: 9 }, meet_at: NOW + 600_000, arrive_at: NOW + 300_000, wait_ms: 300_000 },
    }
    render(wrap(
      <MovementSendWizard
        origin={{ kind: 'city', id: 'c1' }}
        state={parseMovementSendSearch({ step: 'recap', action: MovementAction.INTERCEPT, target: 'm-9', troops: `${TroopCode.LEGIONNAIRE}:5` })}
        onStateChange={vi.fn()}
        onSent={vi.fn()}
        onCancel={vi.fn()}
      />
    ))

    expect(screen.getByRole('heading', { name: 'Intercepter' })).toBeInTheDocument()
    expect(screen.getByTestId('interception-line')).toHaveTextContent(/^Rencontre en \(16, 9\) à .* \(attente 5 min\)$/)
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({
      action: MovementAction.INTERCEPT,
      origin: { x: 12, y: 7 },
      target_movement_id: 'm-9',
      troops: [ { code: TroopCode.LEGIONNAIRE, count: 5 } ],
    }), expect.anything())
    expect(mutate.mock.calls[0][0]).not.toHaveProperty('destination')
  })

  it('refuses an interception too slow to arrive in time', () => {
    seed()
    estimate = { ...baseEstimate, intercept_error: 'too_slow' }
    render(wrap(
      <MovementSendWizard
        origin={{ kind: 'city', id: 'c1' }}
        state={parseMovementSendSearch({ step: 'recap', action: MovementAction.INTERCEPT, target: 'm-9', troops: `${TroopCode.LEGIONNAIRE}:5` })}
        onStateChange={vi.fn()}
        onSent={vi.fn()}
        onCancel={vi.fn()}
      />
    ))

    expect(screen.getByText('Interception impossible : trop lent')).toHaveAttribute('role', 'status')
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
  })

  it('summarises an ambush on an empty cell', () => {
    seed()
    render(wrap(
      <MovementSendWizard
        origin={{ kind: 'city', id: 'c1' }}
        state={parseMovementSendSearch({ step: 'recap', ...FIELD, action: MovementAction.AMBUSH, troops: `${TroopCode.LEGIONNAIRE}:5` })}
        onStateChange={vi.fn()}
        onSent={vi.fn()}
        onCancel={vi.fn()}
      />
    ))

    expect(screen.getByText(/Vos troupes attaqueront toute troupe ennemie qui traversera cette case/)).toBeInTheDocument()
  })
})

describe('MovementSendWizard: occupation, posts, transports and steps', () => {
  const OWN = { x: 15, y: 15 }

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    estimate = baseEstimate
    mutate.mockReset()
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value },
    })
    seed()
  })

  afterEach(() => vi.unstubAllGlobals())

  const renderWizard = (state: MovementSendState, props: Partial<React.ComponentProps<typeof MovementSendWizard>> = {}) => render(wrap(
    <MovementSendWizard origin={{ kind: 'city', id: 'c1' }} state={state} onStateChange={vi.fn()} onSent={vi.fn()} onCancel={vi.fn()} {...props} />
  ))

  it('sends « Occuper » toward a settlement that allows it (slice 070)', async () => {
    estimate = { ...baseEstimate, attack_target: { settlement: true, occupation_allowed: true, occupation_refusal: null, occupied: false, liberation: false } }
    renderWizard(recapState({ mode: 'occupy' }))

    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }))

    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ action: MovementAction.ATTACK, attack_mode: 'occupy' }), expect.anything())
  })

  it('falls back to « Piller » when the occupation is refused, and sends no mode to liberate', async () => {
    estimate = { ...baseEstimate, attack_target: { settlement: true, occupation_allowed: false, occupation_refusal: null, occupied: false, liberation: false } }
    const { unmount } = renderWizard(recapState({ mode: 'occupy' }))
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(mutate.mock.calls[0][0]).toMatchObject({ attack_mode: 'raid' })
    unmount()

    estimate = { ...baseEstimate, attack_target: { settlement: true, occupation_allowed: false, occupation_refusal: null, occupied: true, liberation: true } }
    renderWizard(recapState())
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(mutate.mock.calls[1][0]).not.toHaveProperty('attack_mode')
  })

  it('sends the troops of a field post from its cell, with its cargo as stock', async () => {
    queryClient.setQueryData(postKeys.list, [ {
      id: 'post-1',
      kind: 'halt',
      stance: 'hold',
      coordinates: { x: 13, y: 8 },
      troops: [ { code: TroopCode.LEGIONNAIRE, count: 6 }, { code: TroopCode.EXPLORER, count: 0 } ],
      cargo: { plastic: 50, mushroom: 0, plasma: 0, water: 0 },
    } ])
    renderWizard(recapState({ post: 'post-1', troops: `${TroopCode.LEGIONNAIRE}:10` }))

    expect(screen.getByText(/depuis Troupes sur le terrain \(13, 8\)$/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({
      origin: { x: 13, y: 8 },
      troops: [ { code: TroopCode.LEGIONNAIRE, count: 6 } ],
    }), expect.anything())
  })

  it('carries the cargo of a transport to an own city, within the transport capacity', async () => {
    queryClient.setQueryData([ ...destinationKeys.info(OWN), null ], { kind: 'own_city', settlement: { name: 'Beta', alliance_tag: null, faction_code: FactionCode.THE_CONFEDERATION, seen_at: null } })
    estimate = { ...baseEstimate, transport_capacity: 500 }
    renderWizard(parseMovementSendSearch({
      step: 'recap',
      ...OWN,
      action: MovementAction.TRANSPORT,
      troops: `${TroopCode.LIGHT_TRANSPORTER}:2`,
      plastic: 300,
      water: 50,
    }))

    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }))

    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({
      action: MovementAction.TRANSPORT,
      troops: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 2 } ],
      resources: { plastic: 300, mushroom: 0, plasma: 0, water: 50 },
      combat_strategy: undefined,
    }), expect.anything())
  })

  it('goes back a step with « Retour » or a done step, and cancels', async () => {
    const onStateChange = vi.fn()
    const onCancel = vi.fn()
    renderWizard(recapState(), { onStateChange, onCancel })

    await userEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect(onStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ step: 'ordre', action: MovementAction.ATTACK }), { push: true })
    await userEvent.click(screen.getByRole('button', { name: /^1 / }))
    expect(onStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ step: 'destination' }), { push: true })
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })
})
