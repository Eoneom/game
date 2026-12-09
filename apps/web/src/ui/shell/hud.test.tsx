import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GuildCode, type WorldEventView } from '@eoneom/api-client'

import { worldEventView } from '#world-event/fixtures'

const NOW = Date.UTC(2026, 10, 28, 11, 4)
const navigate = vi.fn()
const setCity = vi.fn()
const data = vi.hoisted(() => ({
  events: [] as WorldEventView[],
  guild: null as null | { code: string, multiplier: number },
  incoming: [] as unknown[],
  upkeep: undefined as undefined | { status: string, reserves_hours: number | null },
  city_upkeep: undefined as undefined | { mushroom_per_second: number, charged: boolean },
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className, title }: { children: React.ReactNode, to: string, className?: string, title?: string }) => <a href={to} className={className} title={title}>{children}</a>,
  useNavigate: () => navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/city/c1/base/building' } }),
}))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null, setCity, setOutpost: vi.fn() }) }))
vi.mock('#city/hooks', () => ({
  useGetCity: () => ({
    data: {
      id: 'c1',
      name: 'Rouille-Mère',
      coordinates: { x: 98, y: 89 },
      plastic: 500,
      mushroom: 4990,
      plasma: 10,
      water: 0,
      earnings_per_second: { plastic: 1, mushroom: 2, plasma: 0, water: 0 },
      warehouses_capacity: { plastic: 5000, mushroom: 5000 },
      energy: 106,
      energy_consumption: 40,
      upkeep: data.city_upkeep,
    },
    dataUpdatedAt: NOW,
  }),
  useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Rouille-Mère', coordinates: { x: 98, y: 89 } }, { id: 'c2', name: 'Ferraille', coordinates: { x: 10, y: 12 } } ], count_limit: 3 } }),
}))
vi.mock('#troop/upkeep/hooks', () => ({ useUpkeep: () => ({ data: data.upkeep }) }))
vi.mock('#outpost/hooks', () => ({
  useGetOutpost: () => ({ data: undefined, dataUpdatedAt: 0 }),
  useListOutposts: () => ({ data: { outposts: [], count_limit: 2 } }),
}))
vi.mock('#troop/hooks', () => ({ useListIncomingMovements: () => ({ data: data.incoming }) }))
vi.mock('#movement/post/hooks', () => ({ usePosts: () => ({ data: [] }) }))
vi.mock('#movement/post/navigation', () => ({ useStartAdvance: () => () => undefined }))
vi.mock('#occupation/hooks', () => ({ useOccupations: () => ({ data: [] }) }))
vi.mock('#world-event/hooks', async importOriginal => ({
  ...await importOriginal<typeof import('#world-event/hooks')>(),
  useWorldEvents: () => ({ data: { current: data.events, recent: [] } }),
}))
vi.mock('#guild/hooks', () => ({
  useGuildOverview: () => ({
    data: data.guild ? {
      membership: { guild_code: data.guild.code, boost_multiplier: data.guild.multiplier },
      guilds: [ { code: data.guild.code, name: 'Bâtisseurs' } ],
    } : undefined,
  }),
}))
vi.mock('#auth/hooks', () => ({ useLogout: () => ({ mutate: vi.fn() }) }))
vi.mock('#admin/system-player-observability/hooks', () => ({ useObservabilitySession: () => ({ data: { is_admin: false } }) }))
vi.mock('#onboarding/hooks', () => ({
  useOnboarding: () => ({ data: { player: { id: 'me', name: 'Rivet' }, tutorial: { state: 'completed', closed_at: 1, closed_step: 6 }, dock: [] } }),
  useCloseTutorial: () => ({ mutate: vi.fn() }),
}))
vi.mock('#ui/header/resources/panel', () => ({
  RESOURCE_PANEL_ID: 'resource-panel',
  HeaderResourcePanel: () => <div id="resource-panel">détail</div>,
}))

import { Hud } from '#ui/shell/hud'
import { ResourcePanelProvider } from '#ui/header/resources/context'
import { formatHourlyRate, tickedStock } from '#ui/shell/hud-resources'
import { reportDeployedVersion, resetVersionCheck } from '#ui/version/check'

const renderHud = () => render(<ResourcePanelProvider><Hud /></ResourcePanelProvider>)

describe('HUD (slice 057)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    data.events = []
    data.guild = null
    data.incoming = []
    data.upkeep = undefined
    data.city_upkeep = undefined
  })

  afterEach(() => {
    vi.useRealTimers()
    navigate.mockReset()
  })

  it('sits above the dock (z-40) so the location list and the resource panel are not covered', () => {
    renderHud()
    expect(screen.getByRole('banner')).toHaveClass('z-50')
  })

  it('shows « Nouvelle version disponible » once a newer build is deployed (slice 062)', () => {
    renderHud()
    expect(screen.queryByText('Nouvelle version disponible')).not.toBeInTheDocument()
    act(() => reportDeployedVersion('a-newer-build', 'this-build'))
    expect(screen.getByRole('banner')).toHaveTextContent('Nouvelle version disponible')
    expect(screen.getByRole('button', { name: 'Recharger' })).toBeInTheDocument()
    act(() => resetVersionCheck())
  })

  it('ticks the stock from the rate and caps it at the warehouse', () => {
    expect(tickedStock({ value: 1000, perSecond: 2, elapsedMs: 5000, capacity: 5000 })).toBe(1010)
    expect(tickedStock({ value: 4990, perSecond: 2, elapsedMs: 60_000, capacity: 5000 })).toBe(5000)
    expect(tickedStock({ value: 6000, perSecond: 2, elapsedMs: 60_000, capacity: 5000 })).toBe(6000)
    // Slice 077: a negative net rate (troop upkeep) lowers a full store.
    expect(tickedStock({ value: 5000, perSecond: -1, elapsedMs: 10_000, capacity: 5000 })).toBe(4990)
    expect(tickedStock({ value: 6000, perSecond: -2, elapsedMs: 1000, capacity: 5000 })).toBe(5998)
    expect(tickedStock({ value: 10, perSecond: 1, elapsedMs: 1000 })).toBe(11)
    expect(formatHourlyRate(2)).toBe('+7,2\u202fk/h')
    expect(formatHourlyRate(-0.01)).toBe('−36/h')
  })

  it('shows five live counters with hourly rates; a full store turns red and blinks', () => {
    renderHud()
    const counters = screen.getByRole('group', { name: 'Ressources' })
    expect(within(counters).getAllByRole('button')).toHaveLength(5)
    const plastic = within(counters).getByRole('button', { name: /^Plastique/ })
    expect(plastic).toHaveTextContent('500')
    expect(plastic).toHaveTextContent('+3,6 k/h')

    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(plastic).toHaveTextContent('505')
    const mushroom = within(counters).getByRole('button', { name: /^Champignon/ })
    expect(mushroom).toHaveAttribute('data-full', 'true')
    expect(mushroom).toHaveClass('full-blink')
    expect(mushroom).toHaveAttribute('title', expect.stringContaining('Plein'))
  })

  it('shows the compact warehouse capacity and a fill gauge for stored resources only', () => {
    renderHud()
    const counters = screen.getByRole('group', { name: 'Ressources' })
    const plastic = within(counters).getByRole('button', { name: /^Plastique/ })
    expect(plastic.querySelector('[data-capacity]')).toHaveTextContent('/ 5 k')
    const plasticGauge = plastic.querySelector('[data-gauge]')
    expect(plasticGauge).toHaveAttribute('aria-hidden')
    const plasticFill = plasticGauge?.firstElementChild as HTMLElement
    expect(plasticFill.style.width).toBe('10%')
    expect(plasticFill).toHaveClass('bg-amber')

    // 4 990 / 5 000: past the warning ratio, the gauge turns red.
    const mushroom = within(counters).getByRole('button', { name: /^Champignon/ })
    expect(mushroom.querySelector('[data-gauge] > span')).toHaveClass('bg-danger')

    // Unlimited storage: neither capacity nor gauge.
    const plasma = within(counters).getByRole('button', { name: /^Plasma/ })
    expect(plasma.querySelector('[data-capacity]')).toBeNull()
    expect(plasma.querySelector('[data-gauge]')).toBeNull()
  })

  it('opens the production breakdown from any counter', () => {
    renderHud()
    const plastic = screen.getByRole('button', { name: /^Plastique/ })
    expect(plastic).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(plastic)
    expect(plastic).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('détail')).toBeInTheDocument()
  })

  it('switches location and recentres the map on it', () => {
    renderHud()
    fireEvent.click(screen.getByRole('button', { name: /Emplacement : Rouille-Mère/ }))
    fireEvent.click(screen.getByRole('button', { name: /Ferraille/ }))
    expect(setCity).toHaveBeenCalledWith('c2')
    const call = navigate.mock.calls[0][0]
    expect(call.to).toBe('/city/c2/base/building')
    expect(call.search({ zoom: 4, detail: 'building:x' })).toEqual({ zoom: 4, x: 10, y: 12, detail: undefined })
  })

  it('shows world event and guild boost badges only when they exist', () => {
    const { unmount } = renderHud()
    expect(screen.queryByRole('group', { name: 'Événements en cours' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Élan/)).not.toBeInTheDocument()
    unmount()

    data.events = [ worldEventView({ status: 'active', starts_at: NOW - 1000, ends_at: NOW + (3 * 60 + 12) * 60_000 }) ]
    data.guild = { code: GuildCode.BUILDERS, multiplier: 1.5 }
    renderHud()
    expect(screen.getByRole('group', { name: 'Événements en cours' })).toHaveTextContent('Tempête radioactive · 3 h 12')
    expect(screen.getByRole('link', { name: /Élan \+50 %/ })).toHaveAttribute('href', '/guilds')
  })

  it('takes the city\'s upkeep share off the mushroom rate once charged, with the breakdown in the tooltip (slice 077)', () => {
    data.city_upkeep = { mushroom_per_second: 3, charged: true }
    renderHud()
    const counters = screen.getByRole('group', { name: 'Ressources' })
    const mushroom = within(counters).getByRole('button', { name: /^Champignon/ })
    expect(mushroom).toHaveTextContent('−3,6 k/h')
    expect(mushroom.getAttribute('title')).toMatch(/−3,6\sk\/h \(production \+7,2\sk\/h, entretien −10,8\sk\/h\)/u)
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(mushroom).toHaveTextContent('4,9 k')
    expect(mushroom).not.toHaveAttribute('data-full')
  })

  it('leaves the mushroom rate gross during the grace period (slice 077)', () => {
    data.city_upkeep = { mushroom_per_second: 3, charged: false }
    renderHud()
    const mushroom = within(screen.getByRole('group', { name: 'Ressources' })).getByRole('button', { name: /^Champignon/ })
    expect(mushroom).toHaveTextContent('+7,2 k/h')
    expect(mushroom.getAttribute('title')).not.toContain('entretien')
  })

  it('shows the upkeep badge in deficit, shortage and desertion only (slice 077)', () => {
    data.upkeep = { status: 'fed', reserves_hours: null }
    const { unmount } = renderHud()
    expect(screen.queryByTitle('Entretien de l\'armée')).not.toBeInTheDocument()
    unmount()

    data.upkeep = { status: 'deficit', reserves_hours: 9.6 }
    const second = renderHud()
    expect(screen.getByTitle('Entretien de l\'armée')).toHaveTextContent('Réserves 9 h')
    expect(screen.getByTitle('Entretien de l\'armée')).toHaveAttribute('href', '/city/c1/base/troop')
    second.unmount()

    data.upkeep = { status: 'desertion', reserves_hours: null }
    renderHud()
    expect(screen.getByTitle('Entretien de l\'armée')).toHaveTextContent('Désertions')
  })

  it('shows an Embellie badge in the quiet tone, without the warning sign (slice 076)', () => {
    data.events = [
      worldEventView({ status: 'active', starts_at: NOW - 1000, ends_at: NOW + 60 * 60_000 }),
      worldEventView({ id: 'rain', code: 'fertile_rain', status: 'active', starts_at: NOW - 1000, ends_at: NOW + 2 * 60 * 60_000 }),
    ]
    renderHud()
    const group = screen.getByRole('group', { name: 'Événements en cours' })
    const rain = within(group).getByRole('link', { name: /Pluie fertile/ })
    const storm = within(group).getByRole('link', { name: /Tempête radioactive/ })
    expect(rain).toHaveClass('text-label')
    expect(rain.querySelector('svg')).toBeNull()
    expect(storm).toHaveClass('text-amber-dim')
    expect(storm.querySelector('svg')).not.toBeNull()
  })

  it('shows the incoming attacks with the earliest arrival', () => {
    data.incoming = [
      { id: 'i1', target: { kind: 'city', id: 'c1' }, arrive_at: NOW + 90_000 },
      { id: 'i2', target: { kind: 'city', id: 'c1' }, arrive_at: NOW + 30_000 },
    ]
    renderHud()
    const indicator = screen.getByTitle('Attaques entrantes')
    expect(indicator).toHaveTextContent('2 attaques entrantes')
    expect(indicator).toHaveTextContent('00:30')
    expect(indicator).toHaveClass('terminal-flicker')
  })

  it('shows the server time and the countdown to the 04:00 reset', () => {
    renderHud()
    const clock = screen.getByLabelText('Horloge du serveur')
    expect(clock).toHaveTextContent('12:04')
    expect(clock).toHaveTextContent('reset 15 h 56')
  })

  it('ends with the player menu after the clock, the bug report and the version notice still in the bar (slice 066)', () => {
    renderHud()
    act(() => reportDeployedVersion('a-newer-build', 'this-build'))
    const banner = screen.getByRole('banner')
    const clock = within(banner).getByLabelText('Horloge du serveur')
    const menu = within(banner).getByRole('button', { name: 'Menu du joueur : Rivet' })
    expect(clock.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(menu).toHaveAttribute('aria-haspopup', 'menu')
    expect(within(banner).getByRole('button', { name: 'Signaler un bug' })).toBeInTheDocument()
    expect(banner).toHaveTextContent('Nouvelle version disponible')
    act(() => resetVersionCheck())
  })
})
