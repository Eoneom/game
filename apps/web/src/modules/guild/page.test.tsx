import { beforeEach, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import {
  FactionCode,
  GuildCode,
  GuildServiceCode,
  type GuildBoardDataResponse,
  type GuildJobView,
  type GuildOverviewDataResponse,
} from '@eoneom/api-client'

const { join, leave, boost, take, post, mutation } = vi.hoisted(() => ({
  join: vi.fn(),
  leave: vi.fn(),
  boost: vi.fn(),
  take: vi.fn(),
  post: vi.fn(),
  mutation: (mutate: (...args: unknown[]) => unknown) => () => ({ mutate, isPending: false }),
}))
let overview: GuildOverviewDataResponse
let board: GuildBoardDataResponse | undefined


vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#relic/discovery', async importOriginal => ({ ...await importOriginal<typeof import('#relic/discovery')>(), useRelicClue: () => false }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Aube', coordinates: { x: 40, y: 55 } } ] } }) }))
vi.mock('#guild/hooks', () => ({
  useGuildOverview: () => ({ data: overview, isError: false, refetch: vi.fn() }),
  useGuildBoard: () => ({ data: board, isError: false, refetch: vi.fn() }),
  useJoinGuild: mutation(join),
  useLeaveGuild: mutation(leave),
  useBuyGuildBoost: mutation(boost),
  useTakeGuildJob: mutation(take),
  usePostGuildJob: mutation(post),
  useAbandonGuildJob: mutation(vi.fn()),
  useCancelGuildJob: mutation(vi.fn()),
  useDeliverGuildJob: mutation(vi.fn()),
  useConvertInHouse: mutation(vi.fn()),
  useRaiseBuilding: mutation(vi.fn()),
  useLayRoad: mutation(vi.fn()),
  useMapperReveal: mutation(vi.fn()),
}))

import { GuildsPage } from '#guild/page'
import { CatalogueCard } from '#ui/catalogue/card'

const catalogueEntry = (code: GuildCode, name: string): GuildOverviewDataResponse['guilds'][number] => ({
  code,
  name,
  neutral_name: code,
  description: 'Une description assez longue pour la carte.',
  domain: 'Domaine',
  passive: 'Bonus permanent du métier.',
  boost: 'Élan du métier.',
  boost_step: 0.1,
  exclusives: [ { kind: 'building', code: `${code}.x`, name: `Exclusivité ${name}`, description: 'Texte', effect: 'Effet' } ],
  services: [ { code: GuildServiceCode.ORDER, name: 'Commande', description: 'Le membre livre les ressources.', min_reward: 200, deadline_ms: 1000, direct: false } ],
  members: 2,
})

const membership = (overrides: Partial<GuildOverviewDataResponse['membership']> = {}): GuildOverviewDataResponse['membership'] => ({
  guild_code: null,
  joined_at: null,
  boost_steps: 0,
  boost_multiplier: 1,
  boost_max_steps: 10,
  boost_step_costs: [ 1000, 4000, 9000, 16000, 25000, 36000, 49000, 64000, 81000, 100000 ],
  next_fade_at: Date.now() + 3_600_000,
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
  ...overrides,
})

const job = (overrides: Partial<GuildJobView> = {}): GuildJobView => ({
  id: 'job-1',
  guild_code: GuildCode.MERCHANTS,
  service_code: GuildServiceCode.ORDER,
  service_name: 'Commande',
  status: 'open',
  requester: { id: 'r', name: 'Iris', alliance_tag: 'ABC', delivered: 3, failed: 1 },
  taker: null,
  params: { city: { name: 'Brume', owner_name: 'Iris', coordinates: { x: 3, y: 4 } }, resources: { plastic: 5000, mushroom: 0, plasma: 0 } },
  reward_water: 2000,
  payout_water: 1900,
  held: { plastic: 0, mushroom: 0, plasma: 0 },
  posted_at: Date.now() - 60_000,
  taken_at: null,
  deadline_at: null,
  deadline_ms: 48 * 3_600_000,
  resolved_at: null,
  progress: null,
  mine: false,
  taken_by_me: false,
  ...overrides,
})

describe('guilds page (slice 056)', () => {
  beforeEach(() => {
    join.mockClear()
    leave.mockClear()
    boost.mockClear()
    take.mockClear()
    post.mockClear()
    board = undefined
    overview = {
      faction_code: FactionCode.THE_CONFEDERATION,
      guilds: [
        catalogueEntry(GuildCode.BUILDERS, 'Corps des Bâtisseurs'),
        catalogueEntry(GuildCode.MERCHANTS, 'Ligue des Marchands'),
      ],
      membership: membership(),
      taken_jobs: 0,
      open_jobs_posted: 0,
    }
  })

  it('shows the guild cards in the faction names with « Rejoindre », and the join cooldown', () => {
    const { unmount } = render(<GuildsPage />)
    expect(screen.getByRole('heading', { name: 'Ligue des Marchands' })).toBeInTheDocument()
    expect(screen.getByText('Exclusivité Corps des Bâtisseurs')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Rejoindre' })[1])
    expect(join).toHaveBeenCalledWith(GuildCode.MERCHANTS)
    unmount()

    overview = { ...overview, membership: membership({ change_count: 1, cooldown_ends_at: Date.now() + 2 * 24 * 3_600_000 }) }
    render(<GuildsPage />)
    expect(screen.queryByRole('button', { name: 'Rejoindre' })).not.toBeInTheDocument()
    expect(screen.getByText(/Vous pourrez rejoindre une guilde dans 2 j/)).toBeInTheDocument()
  })

  it('shows the member\'s guild with its boost gauge, buys steps and asks before leaving', () => {
    overview = { ...overview, membership: membership({ guild_code: GuildCode.MERCHANTS, boost_steps: 3, boost_multiplier: 1.3, boost_step_costs: [ 16000, 25000, 36000, 49000, 64000, 81000, 100000 ] }) }
    render(<GuildsPage />)
    expect(screen.getByRole('heading', { name: 'Élan +30 %' })).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Crans d’élan' })).toHaveAttribute('aria-valuenow', '3')
    fireEvent.change(screen.getByRole('combobox', { name: 'Crans à acheter' }), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: /Renforcer l’élan · 41\s000 eau/ }))
    expect(boost).toHaveBeenCalledWith({ steps: 2, city_id: 'c1' })
    fireEvent.click(screen.getByRole('button', { name: 'Quitter la guilde' }))
    expect(screen.getByText(/vous fera attendre 3 j/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }))
    expect(leave).toHaveBeenCalled()
  })

  it('lists the board with « Prendre » for members and posts a job', () => {
    overview = { ...overview, membership: membership({ guild_code: GuildCode.MERCHANTS }) }
    board = { guild_code: GuildCode.MERCHANTS, open: [ job() ], posted: [], taken: [] }
    render(<GuildsPage />)
    fireEvent.click(screen.getByRole('tab', { name: 'Tableau' }))
    const card = screen.getByText('[ABC] Iris', { exact: false }).closest('li') as HTMLElement
    expect(within(card).getByText('Ville : Brume (Iris) · 3, 4')).toBeInTheDocument()
    expect(within(card).getByText(/1 900 eau après la taxe/)).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Prendre' }))
    expect(take).toHaveBeenCalledWith({ job_id: 'job-1', city_id: 'c1' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Publier une commande' })[0])
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ guild_code: GuildCode.MERCHANTS, service_code: GuildServiceCode.ORDER, reward: 200, city_id: 'c1' }))
  })
})

describe('catalogue cards of guild exclusives (slice 056)', () => {
  it('greys out a dormant exclusive with « En sommeil — rejoignez la guilde X »', () => {
    const { container } = render(
      <CatalogueCard
        code="army.barracks"
        name="Caserne d’élite"
        image="/x.webp"
        amount={{ kind: 'level', value: 2 }}
        state={{ kind: 'none' }}
        guild={{ guild_code: GuildCode.ARMY, guild_name: 'Légion Franche', name: 'Caserne d’élite', description: '', dormant: true }}
        selected={false}
        onSelect={() => undefined}
      />
    )
    expect(screen.getByText('En sommeil — rejoignez la guilde Légion Franche')).toBeInTheDocument()
    expect(container.querySelector('img')).toHaveClass('opacity-60')
  })
})
