import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import {
  CombatStrategy,
  FactionCode,
  OutpostType,
  TroopCode,
  type OccupationView,
} from '@eoneom/api-client'

const NOW = new Date('2026-12-03T12:00:00').getTime()
const HOUR = 3_600_000

const revolt = vi.fn()
const setPolicy = vi.fn()
const setStrategy = vi.fn()
const haul = vi.fn()
const withdraw = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search, className }: { children: React.ReactNode, to: string, search?: Record<string, string | number>, className?: string }) => {
    const query = search ? `?${new URLSearchParams(Object.entries(search).map(([ key, value ]) => [ key, String(value) ])).toString()}` : ''
    return <a href={`${to}${query}`} className={className}>{children}</a>
  },
  useRouterState: () => '/city/c1/world/movement',
}))
vi.mock('#hook/now', () => ({ useNow: () => NOW }))
vi.mock('#ui/shell/detail-panel', () => ({ useShell: () => null }))
vi.mock('#location/context', () => ({ useOptionalLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#city/hooks', () => ({
  useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Rivebrune', coordinates: { x: 3, y: 4 } } ], count_limit: 3 } }),
}))
vi.mock('#outpost/hooks', () => ({
  useListOutposts: () => ({ data: { outposts: [ { id: 'o1', type: OutpostType.PERMANENT, coordinates: { x: 9, y: 9 } } ], count_limit: 3 } }),
}))
vi.mock('#occupation/hooks', () => ({
  useLaunchRevolt: () => ({ mutate: revolt, isPending: false }),
  useSetOccupationPolicy: () => ({ mutate: setPolicy, isPending: false }),
  useSetOccupationStrategy: () => ({ mutate: setStrategy, isPending: false }),
  useHaulTribute: () => ({ mutate: haul, isPending: false }),
  useWithdrawOccupation: () => ({ mutate: withdraw, isPending: false }),
}))

import { MilitiaCard } from '#occupation/militia-card'
import { OccupiedBanner, PlaceOccupationStatus } from '#occupation/owner-banner'
import { OccupationCard, garrisonCarriers } from '#occupation/occupation-card'
import { hoursToRevolt } from '#occupation/format'
import { MovementSendAttackMode, OCCUPATION_REFUSAL_LABEL } from '#movement/send/attack-mode'
import { MOVEMENT_TABS, MovementTabLabels } from '#movement/list/sort'
import { OccupationReportDetails, battleOccupationLines, militiaLossLine } from '#communication/report/occupation-details'

const view = (overrides: Partial<OccupationView> = {}): OccupationView => ({
  id: 'occ1',
  role: 'owner',
  location: { kind: 'city', id: 'c9', name: 'Cendrelune' },
  coordinates: { x: 10, y: 12 },
  owner: { id: 'p-owner', name: 'Owner', faction_code: FactionCode.THE_CONFEDERATION },
  occupier: { id: 'p-occ', name: 'Occupier', faction_code: FactionCode.THE_BASTION_ORDER },
  started_at: NOW - 5 * HOUR,
  resistance: 40,
  growth_per_hour: 2,
  coverage: 1.2,
  garrison_power: 600,
  required_power: 500,
  sabotage_per_hour: 0.4,
  sabotage_rate_per_hour: 0.001,
  policy: 'normal',
  combat_strategy: CombatStrategy.BALANCED,
  tribute: { plastic: 120, mushroom: 0, plasma: 0, water: 30 },
  tribute_cap: { plastic: 2400, mushroom: 1200, plasma: 0, water: 600 },
  tribute_hauled: 0,
  revolt_cooldown_until: null,
  militia: { current: 10, full: 50, full_at: NOW + 4 * HOUR },
  garrison: [ { code: TroopCode.LEGIONNAIRE, count: 40, player_id: 'p-occ' } ],
  hidden: [ { code: TroopCode.LEGIONNAIRE, count: 12 } ],
  insurgent_power: 720,
  insurgent_militia: 75,
  ...overrides,
})

beforeEach(() => {
  revolt.mockReset()
  setPolicy.mockReset()
  haul.mockReset()
  withdraw.mockReset()
})
afterEach(cleanup)

describe('MilitiaCard (slice 070 §1)', () => {
  it('shows current / full and when it is full again', () => {
    render(<MilitiaCard militia={{ current: 20, full: 50, full_at: NOW + 3 * HOUR }} loading={false} />)
    expect(screen.getByRole('heading', { name: /Milice/ })).toBeInTheDocument()
    expect(screen.getByText('20 / 50')).toBeInTheDocument()
    expect(screen.getByText(/Complète dans 3 h/)).toBeInTheDocument()
  })

  it('says it is full when nothing is missing', () => {
    render(<MilitiaCard militia={{ current: 50, full: 50, full_at: null }} loading={false} />)
    expect(screen.getByText(/^Complète\./)).toBeInTheDocument()
  })
})

describe('OccupiedBanner (slice 070 §11)', () => {
  it('shows the occupier, the resistance gauge, both powers and the hidden units to the owner', () => {
    render(<OccupiedBanner occupation={view()} kind="city" />)
    const banner = screen.getByRole('region', { name: 'Ville occupée' })
    expect(banner).toHaveTextContent('Ville occupée par Occupier')
    expect(within(banner).getByRole('meter', { name: 'Résistance' })).toHaveAttribute('aria-valuenow', '40')
    expect(banner).toHaveTextContent('Puissance de la garnison600')
    expect(banner).toHaveTextContent('Puissance des insurgés720 (×1,2)')
    expect(banner).toHaveTextContent('Unités cachées : 12 Légionnaire')
  })

  it('asks for a confirmation before « Se révolter » and sends the chosen strategy', () => {
    render(<OccupiedBanner occupation={view()} kind="city" />)
    fireEvent.click(screen.getByRole('radio', { name: /Frappe d'ouverture/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Se révolter' }))
    expect(revolt).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer ?' }))
    expect(revolt).toHaveBeenCalledWith({ occupation_id: 'occ1', combat_strategy: CombatStrategy.OPENING_STRIKE })
  })

  it('locks the revolt during its cooldown and shows when it ends', () => {
    render(<OccupiedBanner occupation={view({ revolt_cooldown_until: NOW + 2 * HOUR })} kind="city" />)
    expect(screen.getByRole('button', { name: 'Se révolter' })).toBeDisabled()
    expect(screen.getByText(/Prochaine révolte possible dans 2 h/)).toBeInTheDocument()
  })

  it('shows an ally the banner without the revolt', () => {
    render(<OccupiedBanner occupation={view({ role: 'ally', hidden: null, insurgent_power: null, insurgent_militia: null })} kind="outpost" />)
    expect(screen.getByRole('region', { name: 'Avant-poste occupé' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Se révolter' })).toBeNull()
  })

  it('shows « En répit jusqu\'à HH:MM » after an occupation ended', () => {
    render(<PlaceOccupationStatus kind="city" occupation={null} immune_until={new Date('2026-12-04T09:05:00').getTime()} />)
    expect(screen.getByRole('status')).toHaveTextContent('En répit jusqu\'à 09:05')
  })

  it('forecasts the automatic revolt from the trend', () => {
    expect(hoursToRevolt({ resistance: 40, growth_per_hour: 2 })).toBe(30)
    expect(hoursToRevolt({ resistance: 40, growth_per_hour: -1 })).toBeNull()
  })
})

describe('OccupationCard (occupier, slice 070 §11)', () => {
  const occupier = (overrides: Partial<OccupationView> = {}) => view({ role: 'occupier', hidden: null, insurgent_power: null, insurgent_militia: null, ...overrides })

  it('shows coverage, sabotage, tribute against its cap and changes the policy', () => {
    render(<OccupationCard occupation={occupier()} />)
    const card = screen.getByRole('article', { name: /Occupation de Cendrelune/ })
    expect(card).toHaveTextContent('Couverture120 %')
    expect(card).toHaveTextContent('Sabotage prévu0,4 unité(s)/h')
    expect(card).toHaveTextContent(/Tribut.*120/)
    fireEvent.click(screen.getByRole('radio', { name: /Lourde/ }))
    expect(setPolicy).toHaveBeenCalledWith({ occupation_id: 'occ1', policy: 'heavy' })
    fireEvent.click(screen.getByRole('radio', { name: /Tenir la ligne/ }))
    expect(setStrategy).toHaveBeenCalledWith({ occupation_id: 'occ1', combat_strategy: CombatStrategy.HOLD_THE_LINE })
  })

  it('links « Renforcer » to the send wizard with a reinforcement toward the place', () => {
    render(<OccupationCard occupation={occupier()} />)
    expect(screen.getByRole('link', { name: 'Renforcer' })).toHaveAttribute('href', '/city/c1/world/movement/send?x=10&y=12&action=reinforce')
  })

  it('hauls the tribute with the garrison carriers only, toward the chosen home', () => {
    const occupation = occupier({
      garrison: [
        { code: TroopCode.LEGIONNAIRE, count: 40, player_id: 'p-occ' },
        { code: TroopCode.LIGHT_TRANSPORTER, count: 5, player_id: 'p-occ' },
        { code: TroopCode.LIGHT_TRANSPORTER, count: 3, player_id: 'p-ally' },
      ],
    })
    expect(garrisonCarriers(occupation)).toEqual([ { code: TroopCode.LIGHT_TRANSPORTER, count: 5, player_id: 'p-occ' } ])
    render(<OccupationCard occupation={occupation} />)
    fireEvent.change(screen.getByLabelText('Destination du tribut'), { target: { value: '9:9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rapatrier le tribut' }))
    expect(haul).toHaveBeenCalledWith({
      occupation_id: 'occ1',
      troops: [ { code: TroopCode.LIGHT_TRANSPORTER, count: 5 } ],
      destination: { x: 9, y: 9 },
    })
  })

  it('cannot haul without a carrier, and lifts the occupation after a confirmation', () => {
    render(<OccupationCard occupation={occupier()} />)
    expect(screen.getByRole('button', { name: 'Rapatrier le tribut' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Lever l\'occupation' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer ?' }))
    expect(withdraw).toHaveBeenCalledWith({ occupation_id: 'occ1' })
  })

  it('is listed under its own « Occupations » tab of the movements page', () => {
    expect(MOVEMENT_TABS).toContain('occupations')
    expect(MovementTabLabels.occupations).toBe('Occupations')
  })
})

describe('Send wizard attack mode (slice 070 §2.1)', () => {
  const target = { settlement: true, occupation_allowed: true, occupation_refusal: null, occupied: false, liberation: false }

  it('offers « Piller » and « Occuper » with one line each', () => {
    const onChange = vi.fn()
    render(<MovementSendAttackMode target={target} mode="raid" onChange={onChange} />)
    expect(screen.getByRole('radio', { name: /Piller/ })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: /Occuper/ }))
    expect(onChange).toHaveBeenCalledWith('occupy')
  })

  it('refuses « Occuper » during the répit with its reason', () => {
    render(<MovementSendAttackMode target={{ ...target, occupation_allowed: false, occupation_refusal: 'immune' }} mode="raid" onChange={vi.fn()} />)
    expect(screen.getByRole('radio', { name: /Occuper/ })).toBeDisabled()
    expect(screen.getByText(OCCUPATION_REFUSAL_LABEL)).toBeInTheDocument()
  })

  it('shows « Libérer » as the order toward an occupied place of the sender\'s camp', () => {
    render(<MovementSendAttackMode target={{ ...target, occupied: true, liberation: true }} mode="raid" onChange={vi.fn()} />)
    expect(screen.getByText('Ordre : Libérer')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
  })
})

describe('Occupation reports (slice 070 §9)', () => {
  it('shows an end with its reason, duration and the répit', () => {
    render(
      <OccupationReportDetails
        occupation={{
          event: 'ended',
          occupation_id: 'occ1',
          location: { kind: 'city', id: 'c9', name: 'Cendrelune' },
          coordinates: { x: 10, y: 12 },
          owner_player_id: 'p-owner',
          occupier_player_id: 'p-occ',
          started_at: NOW - 30 * HOUR,
          battle_id: null,
          end_reason: 'revolt',
          duration_ms: 30 * HOUR,
          tribute_hauled: 4200,
          tribute_returned: { plastic: 80, mushroom: 0, plasma: 0, water: 0 },
          policy: null,
          previous_policy: null,
          owner_name: 'Owner',
          occupier_name: 'Occupier',
        }}
      />
    )
    expect(screen.getByRole('heading', { name: 'Fin d\'occupation' })).toBeInTheDocument()
    expect(screen.getByText(/Raison : Révolte victorieuse/)).toBeInTheDocument()
    expect(screen.getByText(/Tribut rapatrié au total/)).toHaveTextContent('4 200')
    expect(screen.getByText(/aucune occupation pendant 24 h/)).toBeInTheDocument()
  })

  it('adds the militia and the occupation lines to a battle report', () => {
    expect(militiaLossLine([ { kind: 'militia', count: 12 }, { code: TroopCode.LEGIONNAIRE, count: 3 } ])).toBe('Milice : 12 défenseurs civils tombés')
    expect(battleOccupationLines({ mode: 'occupy', started: true }, NOW)).toEqual([
      'Ordre : Occuper',
      'Occupation commencée : la garnison tient le lieu.',
    ])
    expect(battleOccupationLines({ mode: 'occupy', raid_reason: 'immune', survivors_home: true }, NOW)).toEqual([
      'Ordre : Occuper',
      'Lieu en répit : l\'attaque s\'est faite en pillage.',
      'Tous les survivants rentrent avec le butin.',
    ])
  })
})
