import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BuildingCode, FactionCode, GuildCode, type GuildOverviewDataResponse } from '@eoneom/api-client'

const state = vi.hoisted(() => ({
  cityId: 'c1' as string | null,
  cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 40, y: 55 } }, { id: 'c2', name: 'Brume', coordinates: { x: 10, y: 12 } } ],
  convert: vi.fn(),
  raise: vi.fn(),
  road: vi.fn(),
  reveal: vi.fn(),
  boost: vi.fn(),
  leave: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a> }))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: state.cityId, outpostId: null }) }))
vi.mock('#relic/discovery', async importOriginal => ({ ...await importOriginal<typeof import('#relic/discovery')>(), useRelicClue: () => false }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: state.cities } }) }))
vi.mock('#guild/hooks', () => {
  const mutation = (mutate: (...args: unknown[]) => unknown) => () => ({ mutate, isPending: false })
  return {
    useBuyGuildBoost: mutation((...args) => state.boost(...args)),
    useConvertInHouse: mutation((...args) => state.convert(...args)),
    useLayRoad: mutation((...args) => state.road(...args)),
    useLeaveGuild: mutation((...args) => state.leave(...args)),
    useMapperReveal: mutation((...args) => state.reveal(...args)),
    useRaiseBuilding: mutation((...args) => state.raise(...args)),
  }
})

import { MyGuild } from './my-guild'

const NOW = Date.now()

const entry = (code: GuildCode, name: string): GuildOverviewDataResponse['guilds'][number] => ({
  code,
  name,
  neutral_name: code,
  description: 'Une description.',
  domain: 'Domaine',
  passive: 'Bonus permanent du métier.',
  boost: 'Élan du métier.',
  boost_step: 0.1,
  exclusives: [ { kind: 'building', code: `${code}.x`, name: `Exclusivité ${name}`, description: 'Texte', effect: 'Effet de l’exclusivité' } ],
  services: [],
  members: 2,
} as GuildOverviewDataResponse['guilds'][number])

const overview = (code: GuildCode, membership: Partial<GuildOverviewDataResponse['membership']> = {}): GuildOverviewDataResponse => ({
  faction_code: FactionCode.THE_CONFEDERATION,
  guilds: [ entry(code, 'La guilde') ],
  membership: {
    guild_code: code,
    joined_at: NOW - 1000,
    boost_steps: 0,
    boost_multiplier: 1,
    boost_max_steps: 10,
    boost_step_costs: [ 1000, 4000, 9000, 16000, 25000, 36000, 49000, 64000, 81000, 100000 ],
    next_fade_at: NOW + 3_600_000,
    change_count: 0,
    cooldown_ends_at: null,
    leave_cooldown_ms: 3 * 24 * 3_600_000,
    strikes: 0,
    ban_until: null,
    delivered: 0,
    failed: 0,
    requested_delivered: 0,
    requested_failed: 0,
    research_agreement: null,
    transfer_available_at: null,
    raise_available_at: null,
    road_available_at: null,
    mapper_available_at: null,
    house_used: 0,
    house_limit: 0,
    house_rate: 0,
    ...membership,
  },
  taken_jobs: 0,
  open_jobs_posted: 0,
} as GuildOverviewDataResponse)

describe('the member\'s guild', () => {
  beforeEach(() => {
    state.cityId = 'c1'
    state.cities = [ { id: 'c1', name: 'Aube', coordinates: { x: 40, y: 55 } }, { id: 'c2', name: 'Brume', coordinates: { x: 10, y: 12 } } ]
    for (const fn of [ state.convert, state.raise, state.road, state.reveal, state.boost, state.leave ]) fn.mockClear()
  })

  it('renders nothing for a guild missing from the catalogue', () => {
    const data = overview(GuildCode.MERCHANTS)
    const { container } = render(<MyGuild overview={{ ...data, guilds: [] }} now={NOW} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows the record with a running suspension and the exclusives as links', () => {
    render(<MyGuild overview={overview(GuildCode.SCHOLARS, { delivered: 4, failed: 1, strikes: 2, ban_until: NOW + 2 * 3_600_000 })} now={NOW} />)

    expect(screen.getByText(/livrée\(s\)/)).toHaveTextContent(/^4 livrée\(s\) · 1 manquée\(s\) · 2 pénalité\(s\) sur 30 jours · suspendu encore 2 h/)
    expect(screen.getByRole('link', { name: 'Exclusivité La guilde' })).toBeInTheDocument()
    expect(screen.getByText('Effet de l’exclusivité')).toBeInTheDocument()
  })

  it('shows the exclusives as text when the player has no city, and blocks buying the boost', () => {
    state.cityId = null
    state.cities = []
    render(<MyGuild overview={overview(GuildCode.SCHOLARS)} now={NOW} />)

    expect(screen.queryByRole('link', { name: 'Exclusivité La guilde' })).toBeNull()
    expect(screen.getByText('Exclusivité La guilde')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Renforcer l’élan/ })).toBeDisabled()
  })

  it('says when the boost is at its maximum', () => {
    render(<MyGuild overview={overview(GuildCode.SCHOLARS, { boost_steps: 10, boost_multiplier: 2, boost_step_costs: [] })} now={NOW} />)

    expect(screen.getByText('Élan au maximum.')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Crans à acheter' })).toBeNull()
    expect(screen.getByText(/^Cran suivant :/)).toHaveTextContent('Cran suivant : —')
  })

  it('pays the boost from another city when chosen', () => {
    render(<MyGuild overview={overview(GuildCode.SCHOLARS)} now={NOW} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Ville qui paie' }), { target: { value: 'c2' } })
    fireEvent.click(screen.getByRole('button', { name: /Renforcer l’élan/ }))

    expect(state.boost).toHaveBeenCalledWith({ steps: 1, city_id: 'c2' })
  })

  describe('merchants: trading house', () => {
    it('asks for a trading house first', () => {
      render(<MyGuild overview={overview(GuildCode.MERCHANTS)} now={NOW} />)

      expect(screen.getByText('Construisez une Maison de négoce pour convertir vos ressources.')).toBeInTheDocument()
    })

    it('shows the rate and the daily use, and converts at the plasma value', () => {
      render(<MyGuild overview={overview(GuildCode.MERCHANTS, { house_limit: 20_000, house_used: 1500, house_rate: 0.8 })} now={NOW} />)

      expect(screen.getByText(/^Taux 80 %/)).toHaveTextContent(/1\s500 \/ 20\s000 unités aujourd’hui/)
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Quantité' }), { target: { value: '500' } })
      fireEvent.change(screen.getByRole('combobox', { name: 'Ressource donnée' }), { target: { value: 'plasma' } })
      fireEvent.change(screen.getByRole('combobox', { name: 'Ressource reçue' }), { target: { value: 'plastic' } })
      const convert = screen.getByRole('button', { name: /^Convertir/ })
      expect(convert).toHaveTextContent(/1\s600/)
      fireEvent.click(convert)

      expect(state.convert).toHaveBeenCalledWith({ city_id: 'c1', from: 'plasma', to: 'plastic', amount: 500 })
    })

    it('rounds the received amount down, keeps a quantity of at least one and refuses a same-resource conversion', () => {
      render(<MyGuild overview={overview(GuildCode.MERCHANTS, { house_limit: 20_000, house_rate: 0.8 })} now={NOW} />)

      fireEvent.change(screen.getByRole('spinbutton', { name: 'Quantité' }), { target: { value: '7' } })
      fireEvent.change(screen.getByRole('combobox', { name: 'Ressource reçue' }), { target: { value: 'plasma' } })
      expect(screen.getByRole('button', { name: /^Convertir/ })).toHaveTextContent('1')

      fireEvent.change(screen.getByRole('spinbutton', { name: 'Quantité' }), { target: { value: '-3' } })
      expect(screen.getByRole('spinbutton', { name: 'Quantité' })).toHaveValue(1)

      fireEvent.change(screen.getByRole('combobox', { name: 'Ressource donnée' }), { target: { value: 'plasma' } })
      expect(screen.getByRole('button', { name: /^Convertir/ })).toBeDisabled()
    })
  })

  describe('builders: raising', () => {
    it('raises the chosen building of the chosen city, without the hidden Reliquaire', () => {
      render(<MyGuild overview={overview(GuildCode.BUILDERS)} now={NOW} />)

      const select = screen.getByRole('combobox', { name: 'Bâtiment' })
      expect(Array.from((select as HTMLSelectElement).options).map(option => option.value)).not.toContain(BuildingCode.RELIQUARY)
      fireEvent.change(select, { target: { value: BuildingCode.MUSHROOM_FARM } })
      fireEvent.change(screen.getByRole('combobox', { name: 'Ville' }), { target: { value: 'c2' } })
      fireEvent.click(screen.getByRole('button', { name: 'Surélever' }))

      expect(state.raise).toHaveBeenCalledWith({ city_id: 'c2', building_code: BuildingCode.MUSHROOM_FARM })
    })

    it('says when the workshop is busy', () => {
      render(<MyGuild overview={overview(GuildCode.BUILDERS, { raise_available_at: NOW + 3 * 3_600_000 })} now={NOW} />)

      expect(screen.getByText(/^Atelier occupé encore 3 h/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Surélever' })).toBeNull()
    })
  })

  describe('haulers: roads', () => {
    it('lays a road toward the typed cell', () => {
      render(<MyGuild overview={overview(GuildCode.HAULERS)} now={NOW} />)

      fireEvent.change(screen.getByRole('spinbutton', { name: 'x' }), { target: { value: '45' } })
      fireEvent.change(screen.getByRole('spinbutton', { name: 'y' }), { target: { value: '58' } })
      fireEvent.click(screen.getByRole('button', { name: 'Tracer une route' }))

      expect(state.road).toHaveBeenCalledWith({ city_id: 'c1', destination: { x: 45, y: 58 } })
    })

    it('says when the next road is possible', () => {
      render(<MyGuild overview={overview(GuildCode.HAULERS, { road_available_at: NOW + 2 * 24 * 3_600_000 })} now={NOW} />)

      expect(screen.getByText(/^Prochaine route dans 2 j/)).toBeInTheDocument()
    })
  })

  describe('diggers: map room', () => {
    it('reveals sites from the city', () => {
      render(<MyGuild overview={overview(GuildCode.DIGGERS)} now={NOW} />)

      fireEvent.click(screen.getByRole('button', { name: 'Révéler des sites' }))

      expect(state.reveal).toHaveBeenCalledWith({ city_id: 'c1' })
    })

    it('says when the next survey is possible', () => {
      render(<MyGuild overview={overview(GuildCode.DIGGERS, { mapper_available_at: NOW + 3_600_000 })} now={NOW} />)

      expect(screen.getByText(/^Prochain relevé dans 1 h/)).toBeInTheDocument()
    })
  })
})
