import React, { useState } from 'react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CombatStrategy,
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
import { FactionCode } from '@eoneom/api-client'
import { wreckageKey } from '#map/wreckage'

/** Slice 045: the send wizard with the URL store (props) and a local-state store (map drawer host). */

const mutate = vi.fn()
let estimate: TroopMovementEstimateDataResponse | undefined

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: null }) }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
}))
vi.mock('#movement/api/estimate', () => ({
  useMovementEstimate: (input: unknown) => ({ data: input ? estimate : undefined, isFetching: false }),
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
      expect(screen.getByText('5min 0s')).toBeInTheDocument()
    })
  })
})
