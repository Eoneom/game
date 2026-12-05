import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({
  pathname: '/city/c1/base/building',
  search: {} as Record<string, unknown>,
  navigate: vi.fn(),
  outlet: null as null | (() => React.ReactNode),
  /** The rendered route's path; differs from `pathname` while the next route is loading. */
  resolvedPathname: null as null | string,
  /** What the shell preloads through (slice 072 §5). */
  instance: { routesById: {} as Record<string, { id: string }>, loadRouteChunk: vi.fn() },
}))

vi.mock('@tanstack/react-router', () => ({
  Link: () => null,
  Outlet: () => <>{router.outlet ? router.outlet() : <p>page</p>}</>,
  useNavigate: () => router.navigate,
  useRouter: () => router.instance,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string, search: Record<string, unknown> }, resolvedLocation?: { pathname: string } }) => unknown }) =>
    select({
      location: { pathname: router.pathname, search: router.search },
      resolvedLocation: router.resolvedPathname ? { pathname: router.resolvedPathname } : undefined,
    }),
}))
vi.mock('#auth/unauthenticated', () => ({ AuthUnauthenticated: () => <p>login</p> }))
vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'token' }) }))
vi.mock('#auth/hooks', () => ({ useInitStoredToken: () => undefined, useClearInvalidSession: () => undefined }))
vi.mock('#auth/session', () => ({ isInvalidSessionError: () => false }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Alpha' } ] }, error: null, isPending: false }) }))
vi.mock('#location/restore', () => ({ useRestoreLocation: () => undefined }))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#onboarding/hooks', () => ({
  useOnboarding: () => ({ data: { player: { id: 'me', name: 'Rivet' }, tutorial: { state: 'completed', closed_at: 1, closed_step: 6 }, dock: [] } }),
  useMarkDockSeen: () => ({ mutate: vi.fn() }),
}))
vi.mock('#onboarding/tutorial/tutorial', () => ({ TutorialController: () => null }))
vi.mock('#ui/shell/hud', () => ({ Hud: () => <header>HUD</header> }))
vi.mock('#ui/shell/dock', () => ({ Dock: ({ active }: { active: string | null }) => <nav aria-label="Navigation principale">dock:{active}</nav> }))
vi.mock('#ui/shell/player-detail', () => ({ PlayerDetail: () => null }))
vi.mock('#map/world', () => ({ World: () => <div data-testid="world">monde</div> }))
vi.mock('#communication/chat/panel', () => ({ ChatPanel: () => <section aria-label="Discussion">chat</section> }))
vi.mock('#ui/fx', () => ({ FxLayer: () => null }))

import App from './App'
import { DetailPanel } from '#ui/shell/detail-panel'

/** The game shell and the world are lazy chunks (slice 072 §5): wait for both. */
const renderShell = async () => {
  const result = render(<App />)
  await screen.findByText('HUD')
  await screen.findByTestId('world')
  return result
}

const lastSearch = () => {
  const call = router.navigate.mock.calls[router.navigate.mock.calls.length - 1][0]
  return { to: call.to, search: call.search?.(router.search) }
}

describe('game shell (slice 057)', () => {
  beforeEach(() => {
    router.pathname = '/city/c1/base/building'
    router.search = { x: 98, y: 89 }
    router.outlet = null
    router.resolvedPathname = null
    router.navigate.mockReset()
    const store: Record<string, string> = {}
    vi.stubGlobal('localStorage', { getItem: (key: string) => store[key] ?? null, setItem: (key: string, value: string) => { store[key] = value } })
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia
  })

  it('renders the skip link, the HUD, the dock, the world and the main panel of the route', async () => {
    const { container } = await renderShell()
    const skip = screen.getByRole('link', { name: 'Aller au contenu' })
    expect(container.querySelector('a, button')).toBe(skip)
    expect(screen.getByText('HUD').tagName).toBe('HEADER')
    expect(screen.getByRole('navigation', { name: 'Navigation principale' })).toHaveTextContent('dock:buildings')
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('id', 'workspace')
    expect(within(main).getByTestId('world')).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: 'Bâtiments' })
    expect(panel).toHaveTextContent('page')
    expect(panel).toHaveStyle({ width: '640px' })
    expect(screen.getByRole('region', { name: 'Discussion' })).toBeInTheDocument()
  })

  it('starts loading the city dashboard with the session (slice 072 §5)', async () => {
    const dashboard = { id: '/city/$cityId/base/' }
    router.instance.routesById = { '/city/$cityId/base/': dashboard }
    await renderShell()
    expect(router.instance.loadRouteChunk).toHaveBeenCalledWith(dashboard)
    router.instance.routesById = {}
  })

  it('shows the bare world on a map route', async () => {
    router.pathname = '/city/c1/world/map'
    await renderShell()
    expect(screen.getByTestId('world')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Bâtiments|Tableau/ })).not.toBeInTheDocument()
  })

  it('remembers « Élargir » per screen', async () => {
    const { unmount } = await renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Élargir' }))
    expect(screen.getByRole('region', { name: 'Bâtiments' })).toHaveStyle({ width: '960px' })
    unmount()

    await renderShell()
    expect(screen.getByRole('region', { name: 'Bâtiments' })).toHaveStyle({ width: '960px' })
  })

  it('portals the detail panel next to the main panel and closes it on « × »', async () => {
    router.search = { x: 98, y: 89, detail: 'building:solar_panel' }
    router.outlet = () => <DetailPanel title="Bâtiment" onClose={() => router.navigate({ closed: true })}>fiche</DetailPanel>
    const { container } = await renderShell()
    const slot = container.querySelector('.detail-slot') as HTMLElement
    expect(within(slot).getByRole('complementary', { name: 'Bâtiment' })).toHaveTextContent('fiche')
    expect(within(screen.getByRole('region', { name: 'Bâtiments' })).queryByText('fiche')).not.toBeInTheDocument()
    // Below 1440 px the detail panel overlays the main panel.
    expect(slot.className).toContain('max-[1439.98px]:absolute')
    fireEvent.click(within(slot).getByRole('button', { name: 'Fermer le panneau' }))
    expect(router.navigate).toHaveBeenCalledWith({ closed: true })
  })

  it('closes the detail panel first, then the main panel, with Escape', async () => {
    router.search = { x: 98, y: 89, detail: 'building:solar_panel' }
    const { unmount } = await renderShell()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(lastSearch()).toEqual({ to: '/city/c1/base/building', search: { x: 98, y: 89, detail: undefined } })
    unmount()

    router.search = { x: 98, y: 89 }
    await renderShell()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(lastSearch()).toEqual({ to: '/city/c1/world/map', search: { x: 98, y: 89, detail: undefined } })
  })

  it('closes the main panel on « × » to the bare world, keeping the map position', async () => {
    await renderShell()
    fireEvent.click(within(screen.getByRole('region', { name: 'Bâtiments' })).getByRole('button', { name: 'Fermer le panneau' }))
    expect(lastSearch()).toEqual({ to: '/city/c1/world/map', search: { x: 98, y: 89, detail: undefined } })
  })

  it('keeps the operator console as full pages without the world', () => {
    router.pathname = '/admin/relics'
    router.outlet = () => <p>console</p>
    render(<App />)
    expect(screen.getByText('console')).toBeInTheDocument()
    expect(screen.queryByTestId('world')).not.toBeInTheDocument()
    expect(screen.queryByText('HUD')).not.toBeInTheDocument()
  })

  it('keeps the world while an admin page is still loading (the outlet still draws the previous screen)', async () => {
    router.pathname = '/admin/relics'
    router.resolvedPathname = '/city/c1'
    router.outlet = () => <p>tableau de bord</p>
    await renderShell()
    expect(screen.getByTestId('world')).toBeInTheDocument()
    expect(screen.getByText('tableau de bord')).toBeInTheDocument()
  })
})
