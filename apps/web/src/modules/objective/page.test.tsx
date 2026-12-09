import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  ACHIEVEMENT_CODES,
  BuildingCode,
  type ObjectiveOverviewDataResponse,
  type ObjectiveView,
  type OwnAchievementListDataResponse,
} from '@eoneom/api-client'

let overview: ObjectiveOverviewDataResponse | undefined
let achievements: OwnAchievementListDataResponse | undefined
const claim = vi.fn()
const claimAll = vi.fn()
const skip = vi.fn()
const reroll = vi.fn()
const setTitle = vi.fn()

let currentCityId: string | null = 'c2'
let citiesLoaded = true

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, search, className }: {
    children: React.ReactNode
    to: string
    params?: Record<string, string>
    search?: Record<string, string>
    className?: string
  }) => {
    const path = Object.entries(params ?? {}).reduce((href, [ key, value ]) => href.replace(`$${key}`, value), to)
    return <a className={className} href={search ? `${path}?${new URLSearchParams(search)}` : path}>{children}</a>
  },
}))
vi.mock('#location/context', () => ({
  useLocation: () => ({ cityId: currentCityId, outpostId: null }),
  useOptionalLocation: () => ({ cityId: currentCityId, outpostId: null }),
}))
vi.mock('#city/hooks', () => ({
  cityKeys: { all: [ 'city' ] },
  useListCities: () => ({ data: citiesLoaded ? { cities: [ { id: 'c1', name: 'Nouvelle-Rouille' }, { id: 'c2', name: 'Cendre' } ], count_limit: 3 } : undefined }),
}))
vi.mock('#objective/hooks', async importOriginal => ({
  useObjectiveCity: (await importOriginal<typeof import('#objective/hooks')>()).useObjectiveCity,
  useObjectiveOverview: () => ({ data: overview, isError: false, refetch: vi.fn() }),
  useOwnAchievements: () => ({ data: achievements, isError: false }),
  useClaimObjective: () => ({ mutate: claim, isPending: false }),
  useClaimAllObjectives: () => ({ mutate: claimAll, isPending: false }),
  useSkipObjective: () => ({ mutate: skip, isPending: false }),
  useRerollTask: () => ({ mutate: reroll, isPending: false }),
  useSetTitle: () => ({ mutate: setTitle, isPending: false }),
}))

import { ObjectivesPage } from './page'

const objective = (overrides: Partial<ObjectiveView> = {}): ObjectiveView => ({
  id: 'o1',
  kind: 'guide',
  code: 'guide_lab',
  status: 'active',
  progress: { current: 0, target: 1 },
  reward: { plastic: 500, mushroom: 500 },
  skippable_at: null,
  expires_at: null,
  position: { index: 5, total: 23 },
  chain_code: null,
  assigned_at: 0,
  completed_at: null,
  claimed_at: null,
  world_event_id: null,
  story: null,
  targets: [],
  ...overrides,
})

const panel = (overrides: Partial<ObjectiveOverviewDataResponse> = {}): ObjectiveOverviewDataResponse => ({
  guide: {
    current: objective(),
    done: 4,
    total: 23,
    finished: false,
    closed: [
      { code: 'guide_recycling', status: 'claimed' },
      { code: 'guide_farm', status: 'claimed' },
      { code: 'guide_energy', status: 'claimed' },
      { code: 'guide_storage', status: 'claimed' },
    ],
  },
  daily: { period_end: Date.now() + 2 * 3_600_000, reroll_available: true, tasks: [] },
  weekly: { period_end: Date.now() + 5 * 86_400_000, tasks: [] },
  story: [],
  rewards: [],
  claimable_count: 0,
  ...overrides,
})

const renderPage = (tab: 'guide' | 'tasks' | 'story' | 'achievements' = 'guide') => {
  const onTabChange = vi.fn()
  render(<ObjectivesPage tab={tab} onTabChange={onTabChange} />)
  return onTabChange
}

describe('ObjectivesPage (slice 052)', () => {
  beforeEach(() => {
    overview = panel()
    currentCityId = 'c2'
    citiesLoaded = true
    achievements = undefined
    claim.mockReset()
    claimAll.mockReset()
    skip.mockReset()
    reroll.mockReset()
    setTitle.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders WAI-ARIA tabs and reports the chosen tab for the URL', async () => {
    const onTabChange = renderPage('guide')
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map(tab => tab.textContent)).toEqual([ 'Guide', 'Tâches', 'Quêtes', 'Succès' ])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[0].id)
    await userEvent.click(tabs[1])
    expect(onTabChange).toHaveBeenCalledWith('tasks')
    tabs[0].focus()
    await userEvent.keyboard('[ArrowLeft]')
    expect(onTabChange).toHaveBeenLastCalledWith('achievements')
  })

  it('shows the current step, its hint link, the finished steps and claims into the chosen city', async () => {
    overview = panel({
      guide: { ...panel().guide, current: objective({ status: 'completed', progress: { current: 1, target: 1 }, completed_at: 10, assigned_at: 10 }) },
    })
    renderPage('guide')
    expect(screen.getByText('Étape 5 / 23')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Rouvrir le laboratoire' })).toBeInTheDocument()
    expect(screen.getByText('Déjà accompli !')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Y aller/ })).toHaveAttribute('href', '/city/c2/base/building')
    expect(screen.getByText('Étapes terminées (4)')).toBeInTheDocument()

    // The current city is selected by default.
    const select = screen.getByLabelText('Ville')
    expect(select).toHaveValue('c2')
    await userEvent.selectOptions(select, 'c1')
    await userEvent.click(screen.getByRole('button', { name: 'Récupérer' }))
    expect(claim).toHaveBeenCalledWith({ objective_id: 'o1', city_id: 'c1' })
  })

  describe('objective targets (slice 078)', () => {
    const recycling = () => panel({
      guide: {
        ...panel().guide,
        current: objective({
          code: 'guide_recycling',
          targets: [ { kind: 'building', code: BuildingCode.RECYCLING_PLANT, level: 2, reached: false } ],
        }),
      },
    })

    it('links each target to its detail in the current city, and « Y aller » opens it', () => {
      currentCityId = 'c1'
      overview = recycling()
      renderPage('guide')
      const list = screen.getByRole('list', { name: 'À atteindre' })
      expect(within(list).getByRole('link', { name: 'Centre de recyclage niv. 2' }))
        .toHaveAttribute('href', '/city/c1/base/building?detail=building%3Arecycling_plant')
      expect(screen.getByRole('link', { name: 'Y aller (Centre de recyclage)' }))
        .toHaveAttribute('href', '/city/c1/base/building?detail=building%3Arecycling_plant')
      expect(within(list).queryByText('(atteint)')).not.toBeInTheDocument()
    })

    it('marks a reached target with « ✓ » and a hidden « (atteint) », and « Y aller » opens the next one', () => {
      overview = panel({
        guide: {
          ...panel().guide,
          current: objective({
            code: 'guide_storage',
            targets: [
              { kind: 'building', code: BuildingCode.PLASTIC_WAREHOUSE, level: 1, reached: true },
              { kind: 'building', code: BuildingCode.MUSHROOM_WAREHOUSE, level: 1, reached: false },
            ],
          }),
        },
      })
      renderPage('guide')
      const [ reached, open ] = within(screen.getByRole('list', { name: 'À atteindre' })).getAllByRole('listitem')
      expect(within(reached).getByText('✓')).toHaveAttribute('aria-hidden')
      expect(within(reached).getByText('(atteint)')).toHaveClass('sr-only')
      expect(within(open).queryByText('✓')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /^Y aller/ }))
        .toHaveAttribute('href', '/city/c2/base/building?detail=building%3Amushroom_warehouse')
    })

    it('opens the oldest city when the player is not in a city', () => {
      currentCityId = null
      overview = recycling()
      renderPage('guide')
      expect(screen.getByRole('link', { name: 'Centre de recyclage niv. 2' }))
        .toHaveAttribute('href', '/city/c1/base/building?detail=building%3Arecycling_plant')
    })

    it('keeps the names as plain text while no city is known', () => {
      currentCityId = null
      citiesLoaded = false
      overview = recycling()
      renderPage('guide')
      const list = screen.getByRole('list', { name: 'À atteindre' })
      expect(within(list).getByText('Centre de recyclage niv. 2')).toBeInTheDocument()
      expect(within(list).queryByRole('link')).not.toBeInTheDocument()
    })
  })

  it('offers « Passer cette étape » on a skippable step once its delay has passed', async () => {
    overview = panel({ guide: { ...panel().guide, current: objective({ code: 'guide_trade', skippable_at: Date.now() - 1000 }) } })
    renderPage('guide')
    await userEvent.click(screen.getByRole('button', { name: 'Passer cette étape' }))
    expect(skip).toHaveBeenCalledWith('o1')
  })

  it('announces the finished Guide', () => {
    overview = panel({ guide: { current: null, done: 21, total: 23, finished: true, closed: [] } })
    renderPage('guide')
    expect(screen.getByRole('heading', { name: 'Guide terminé' })).toBeInTheDocument()
    expect(screen.getByText(/Diplômé des ruines/)).toBeInTheDocument()
  })

  it('lists today\'s and this week\'s tasks with reroll, claim all and the expiry warning', async () => {
    overview = panel({
      daily: {
        period_end: Date.now() + 2 * 3_600_000,
        reroll_available: true,
        tasks: [
          objective({ id: 't1', kind: 'daily', code: 'task_build', position: null, progress: { current: 1, target: 3 } }),
          objective({ id: 't2', kind: 'daily', code: 'task_trade', position: null, status: 'completed', expires_at: Date.now() + 2 * 3_600_000 }),
        ],
      },
      weekly: {
        period_end: Date.now() + 5 * 86_400_000,
        tasks: [ objective({ id: 't3', kind: 'weekly', code: 'task_build', position: null, status: 'completed', expires_at: Date.now() + 5 * 86_400_000 }) ],
      },
    })
    renderPage('tasks')
    const today = screen.getByRole('region', { name: 'Aujourd\'hui' })
    expect(today).toHaveTextContent('Terminez 3 niveaux de bâtiments')
    expect(today).toHaveTextContent('Expire dans 2 h')
    await userEvent.click(within(today).getByRole('button', { name: 'Changer cette tâche : Chantiers' }))
    expect(reroll).toHaveBeenCalledWith('t1')
    const week = screen.getByRole('region', { name: 'Cette semaine' })
    expect(within(week).queryByRole('button', { name: /Changer cette tâche/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Tout récupérer (2)' }))
    expect(claimAll).toHaveBeenCalledWith({ city_id: 'c2' })
  })

  it('invites to explore when no story quest is known', () => {
    renderPage('story')
    expect(screen.getByText('Explorez les sites d\'intérêt pour découvrir des histoires.')).toBeInTheDocument()
  })

  it('groups story quests per chain and hides the steps not reached', () => {
    overview = panel({
      story: [
        objective({ id: 's1', kind: 'story', code: 'q1', status: 'claimed', chain_code: 'lore_before', position: { index: 1, total: 3 }, story: { title: 'Premier écho', text: '', chain_title: 'Avant la chute' } }),
        objective({ id: 's2', kind: 'story', code: 'q2', chain_code: 'lore_before', position: { index: 2, total: 3 }, story: { title: 'Second écho', text: 'Une voix dans les ruines.', chain_title: 'Avant la chute' } }),
      ],
    })
    renderPage('story')
    const chain = screen.getByRole('region', { name: 'Avant la chute' })
    expect(chain).toHaveTextContent('✓ Premier écho')
    expect(chain).toHaveTextContent('Une voix dans les ruines.')
    expect(within(chain).getByText('???')).toBeInTheDocument()
  })

  it('shows lore quests with the found count, without target or bar; chain quests keep their bar (slice 059)', () => {
    overview = panel({
      story: [
        objective({ id: 's1', kind: 'story', code: 'lore_before_02', chain_code: 'lore_before', progress: { current: 5, target: 8 }, position: { index: 2, total: 2 }, story: { title: 'Tout ce qu\'ils avaient', text: '', chain_title: 'Le monde d\'avant' } }),
        objective({ id: 's2', kind: 'story', code: 'chain_mother_compass_01', chain_code: 'chain_mother_compass', progress: { current: 0, target: 1 }, position: { index: 1, total: 4 }, story: { title: 'Le convoi perdu', text: '', chain_title: 'La Boussole-Mère' } }),
      ],
    })
    renderPage('story')
    const lore = screen.getByRole('region', { name: 'Le monde d\'avant' })
    expect(within(lore).getByText('5 fragments trouvés')).toBeInTheDocument()
    expect(within(lore).queryByRole('progressbar')).not.toBeInTheDocument()
    expect(lore).not.toHaveTextContent('/ 8')
    const chain = screen.getByRole('region', { name: 'La Boussole-Mère' })
    expect(within(chain).getByRole('progressbar')).toBeInTheDocument()
  })

  it('shows every achievement with private ones labelled, and the unlocked titles', async () => {
    achievements = {
      title_code: null,
      achievements: ACHIEVEMENT_CODES.map(code => ({
        code,
        tiers: code === 'builder' ? [
          { tier: 'bronze', earned_at: 1, backfilled: true },
          { tier: 'silver', earned_at: 2, backfilled: false },
          { tier: 'gold', earned_at: 3, backfilled: false },
        ] : [],
        current: code === 'builder' ? 2600 : 0,
        next: code === 'builder' ? null : { tier: 'bronze', threshold: 5 },
      })),
    }
    renderPage('achievements')
    const cards = screen.getAllByRole('listitem')
    expect(cards).toHaveLength(30)
    const archivist = cards.find(card => card.textContent?.startsWith('Archiviste'))
    expect(archivist).toHaveTextContent('Visible par vous seul')
    expect(archivist).toHaveTextContent('Pas encore obtenu')
    const builder = cards.find(card => card.textContent?.startsWith('Bâtisseur'))
    expect(builder).toHaveTextContent('Or')
    expect(builder).toHaveTextContent('Palier maximal atteint')
    // Slice 065: public, on the territory peak.
    const landholder = cards.find(card => card.textContent?.startsWith('Seigneur des terres'))
    expect(landholder).toBeDefined()
    expect(landholder).not.toHaveTextContent('Visible par vous seul')
    // Slice 070: « Libérateur », public.
    expect(cards.find(card => card.textContent?.startsWith('Libérateur'))).toBeDefined()

    const select = screen.getByLabelText(/Titre affiché/)
    expect(within(select).getAllByRole('option').map(option => option.textContent)).toEqual([ 'aucun', 'Bâtisseur' ])
    await userEvent.selectOptions(select, 'builder')
    expect(setTitle).toHaveBeenCalledWith('builder')
  })
})
