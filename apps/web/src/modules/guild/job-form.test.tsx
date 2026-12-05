import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DefenseCode, GuildCode, GuildServiceCode, TechnologyCode, type GuildCatalogueEntry } from '@eoneom/api-client'

const state = vi.hoisted(() => ({ post: vi.fn(), isPending: false }))

vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#relic/discovery', async importOriginal => ({ ...await importOriginal<typeof import('#relic/discovery')>(), useRelicClue: () => false }))
vi.mock('#city/hooks', () => ({
  useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 40, y: 55 } }, { id: 'c2', name: 'Brume', coordinates: { x: 10, y: 12 } } ] } }),
}))
vi.mock('#guild/hooks', () => ({ usePostGuildJob: () => ({ mutate: state.post, isPending: state.isPending }) }))

import { GuildJobForm } from './job-form'

const service = (code: GuildServiceCode, name: string, min_reward: number) => ({ code, name, description: `Description ${name}.`, min_reward, deadline_ms: 1000, direct: false })

const guild = {
  code: GuildCode.MERCHANTS,
  services: [
    service(GuildServiceCode.ORDER, 'Commande', 200),
    service(GuildServiceCode.CONVERSION, 'Conversion', 300),
    service(GuildServiceCode.TRANSPORT, 'Transport', 400),
    service(GuildServiceCode.SCOUTING, 'Repérage', 500),
    service(GuildServiceCode.FORTIFICATION, 'Fortification', 600),
    service(GuildServiceCode.KNOWLEDGE_TRANSFER, 'Transfert', 700),
    service(GuildServiceCode.ASSISTED_BUILD, 'Chantier', 800),
  ],
} as unknown as GuildCatalogueEntry

const setNumber = (label: string | RegExp, value: number) => fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } })
const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Publier une commande' }))
const escrow = () => screen.getByText(/Mis en dépôt/).textContent?.replace(/ /g, ' ')

describe('GuildJobForm (« Publier une commande »)', () => {
  beforeEach(() => {
    state.post.mockClear()
    state.isPending = false
  })

  it('posts an order with the resources asked, the current city and the minimum reward', () => {
    render(<GuildJobForm guild={guild} />)
    expect(screen.getByText('Description Commande.')).toBeInTheDocument()
    setNumber(/Plastique/, 5000)
    setNumber(/Plasma/, 120)
    submit()
    expect(state.post).toHaveBeenCalledWith({
      guild_code: GuildCode.MERCHANTS,
      service_code: GuildServiceCode.ORDER,
      params: { city_id: 'c1', resources: { plastic: 5000, mushroom: 0, plasma: 120 } },
      reward: 200,
      city_id: 'c1',
    })
  })

  it('shows the escrow and the payout after the 5 % fee, rounded up', () => {
    render(<GuildJobForm guild={guild} />)
    setNumber('Récompense (eau pure)', 1001)
    // fee = ceil(50.05) = 51
    expect(escrow()).toContain('le membre reçoit 950')
    expect(escrow()).toContain('minimum 200')
  })

  it('resets the reward to the new service minimum and posts a conversion from the paying city', () => {
    render(<GuildJobForm guild={guild} />)
    setNumber('Récompense (eau pure)', 5000)
    choose('Service', GuildServiceCode.CONVERSION)
    expect(screen.getByLabelText('Récompense (eau pure)')).toHaveValue(300)
    setNumber('Quantité', 2500)
    choose('Donné', 'mushroom')
    choose('Reçu', 'plasma')
    choose('Ville qui paie', 'c2')
    expect(escrow()).toMatch(/et 2 500/)
    submit()
    expect(state.post).toHaveBeenCalledWith(expect.objectContaining({
      service_code: GuildServiceCode.CONVERSION,
      params: { city_id: 'c1', from: 'mushroom', to: 'plasma', amount: 2500 },
      reward: 300,
      city_id: 'c2',
    }))
  })

  it('posts a transport from the chosen origin to the destination coordinates', () => {
    render(<GuildJobForm guild={guild} />)
    choose('Service', GuildServiceCode.TRANSPORT)
    expect(escrow()).toContain('les ressources à transporter (ville de départ)')
    choose('Ville de départ', 'c2')
    setNumber('Ville de destination x', 7)
    setNumber('Ville de destination y', -3)
    setNumber(/Champignon/, 900)
    submit()
    expect(state.post.mock.calls[0][0].params).toEqual({
      origin_city_id: 'c2',
      destination: { x: 7, y: -3 },
      resources: { plastic: 0, mushroom: 900, plasma: 0 },
    })
  })

  it('posts a scouting on a cell with its radius', () => {
    render(<GuildJobForm guild={guild} />)
    choose('Service', GuildServiceCode.SCOUTING)
    setNumber('Case x', 12)
    setNumber('Case y', 30)
    setNumber('Rayon', 5)
    submit()
    expect(state.post.mock.calls[0][0].params).toEqual({ coordinates: { x: 12, y: 30 }, radius: 5 })
  })

  it('posts a fortification with the defense and the count, and holds their cost', () => {
    render(<GuildJobForm guild={guild} />)
    choose('Service', GuildServiceCode.FORTIFICATION)
    expect(escrow()).toContain('le coût des défenses')
    expect(screen.getByRole('option', { name: 'Rempart' })).toBeInTheDocument()
    choose('Défense', DefenseCode.TURRET)
    setNumber('Nombre', 25)
    submit()
    expect(state.post.mock.calls[0][0].params).toEqual({ city_id: 'c1', defense_code: DefenseCode.TURRET, count: 25 })
  })

  it('posts a knowledge transfer with the technology only', () => {
    render(<GuildJobForm guild={guild} />)
    choose('Service', GuildServiceCode.KNOWLEDGE_TRANSFER)
    expect(screen.queryByLabelText('Votre ville')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Technologie')).toHaveValue(TechnologyCode.ARCHITECTURE)
    submit()
    expect(state.post.mock.calls[0][0].params).toEqual({ technology_code: TechnologyCode.ARCHITECTURE })
  })

  it('posts an assisted build with hours and engineers, and holds only the reward', () => {
    render(<GuildJobForm guild={guild} />)
    choose('Service', GuildServiceCode.ASSISTED_BUILD)
    expect(escrow()).not.toMatch(/ et /)
    setNumber('Heures', 12)
    setNumber('Ingénieurs', 4)
    submit()
    expect(state.post.mock.calls[0][0].params).toEqual({ city_id: 'c1', hours: 12, engineers: 4 })
  })

  it('disables the button while the post is pending', () => {
    state.isPending = true
    render(<GuildJobForm guild={guild} />)
    expect(screen.getByRole('button', { name: 'Publier une commande' })).toBeDisabled()
  })
})
