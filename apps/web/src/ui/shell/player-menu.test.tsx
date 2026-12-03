import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  admin: false,
  pathname: '/city/c1/base/building',
  location: { cityId: 'c1' as string | null, outpostId: null as string | null },
  navigate: vi.fn(),
  logout: vi.fn(),
  close: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className, onClick, ...rest }: { children: React.ReactNode, to: string, className?: string, onClick?: () => void, [key: string]: unknown }) => (
    <a href={to} className={className} role={rest.role as string} tabIndex={rest.tabIndex as number} aria-current={rest['aria-current'] as 'page' | undefined} onClick={event => { event.preventDefault(); onClick?.() }}>{children}</a>
  ),
  useNavigate: () => state.navigate,
  useRouterState: ({ select }: { select: (value: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: state.pathname } }),
}))
vi.mock('#auth/hooks', () => ({ useLogout: () => ({ mutate: state.logout }) }))
vi.mock('#admin/system-player-observability/hooks', () => ({ useObservabilitySession: () => ({ data: { is_admin: state.admin } }) }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [ { id: 'c9' } ] } }) }))
vi.mock('#location/context', () => ({ useLocation: () => state.location }))
vi.mock('#onboarding/hooks', () => ({
  useOnboarding: () => ({ data: { player: { id: 'me', name: 'Rivet' }, tutorial: { state: 'preexisting', closed_at: null, closed_step: null }, dock: [] } }),
  useCloseTutorial: () => ({ mutate: state.close }),
}))

import { PlayerMenu } from '#ui/shell/player-menu'
import { resetTutorial, useTutorialRun } from '#onboarding/tutorial/store'

const RunProbe: React.FC = () => {
  const run = useTutorialRun()
  return <output data-testid="run">{run ? run.mode : 'none'}</output>
}

const setup = () => render(<><button type="button">ailleurs</button><PlayerMenu /><RunProbe /></>)
const button = () => screen.getByRole('button', { name: 'Menu du joueur : Rivet' })
const items = () => screen.getAllByRole('menuitem').map(item => item.textContent)

describe('player menu (slice 066)', () => {
  beforeEach(() => {
    state.admin = false
    state.pathname = '/city/c1/base/building'
    state.location = { cityId: 'c1', outpostId: null }
    state.navigate = vi.fn()
    state.logout = vi.fn()
    state.close = vi.fn()
    resetTutorial()
  })

  afterEach(() => {
    act(() => resetTutorial())
  })

  it('is a menu button named after the player, closed at first', () => {
    setup()
    expect(button()).toHaveAttribute('aria-haspopup', 'menu')
    expect(button()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('opens on a click with Profil, Revoir le tutoriel and Se déconnecter; a click outside closes', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(button())
    expect(button()).toHaveAttribute('aria-expanded', 'true')
    expect(button()).toHaveAttribute('aria-controls', screen.getByRole('menu').id)
    expect(items()).toEqual([ 'Profil', 'Revoir le tutoriel', 'Se déconnecter' ])
    expect(screen.getByRole('menuitem', { name: 'Profil' })).toHaveAttribute('href', '/player/me')
    expect(screen.getByRole('separator')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ailleurs' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('shows Console opérateur to admins only', async () => {
    state.admin = true
    const user = userEvent.setup()
    setup()
    await user.click(button())
    expect(items()).toEqual([ 'Profil', 'Revoir le tutoriel', 'Console opérateur', 'Se déconnecter' ])
    expect(screen.getByRole('menuitem', { name: 'Console opérateur' })).toHaveAttribute('href', '/admin')
  })

  it('opens from the keyboard on the first or last item, cycles with the arrows, Home and End', () => {
    setup()
    fireEvent.keyDown(button(), { key: 'Enter' })
    expect(screen.getByRole('menuitem', { name: 'Profil' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Revoir le tutoriel' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'End' })
    expect(screen.getByRole('menuitem', { name: 'Se déconnecter' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Profil' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowUp' })
    expect(screen.getByRole('menuitem', { name: 'Se déconnecter' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' })
    expect(screen.getByRole('menuitem', { name: 'Profil' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button()).toHaveFocus()

    fireEvent.keyDown(button(), { key: 'ArrowUp' })
    expect(screen.getByRole('menuitem', { name: 'Se déconnecter' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button()).toHaveFocus()
  })

  it('marks Profil current on the own profile', async () => {
    state.pathname = '/player/me'
    const user = userEvent.setup()
    setup()
    await user.click(button())
    expect(screen.getByRole('menuitem', { name: 'Profil' })).toHaveAttribute('aria-current', 'page')
  })

  it('logs out', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(button())
    await user.click(screen.getByRole('menuitem', { name: 'Se déconnecter' }))
    expect(state.logout).toHaveBeenCalled()
  })

  it('« Revoir le tutoriel » goes to the city dashboard and starts a replay, without a server call', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(button())
    await user.click(screen.getByRole('menuitem', { name: 'Revoir le tutoriel' }))
    expect(state.navigate).toHaveBeenCalledWith({ to: '/city/c1/base' })
    expect(screen.getByTestId('run')).toHaveTextContent('replay')
    expect(state.close).not.toHaveBeenCalled()
  })

  it('from an outpost, the replay goes to the first city', async () => {
    state.location = { cityId: null, outpostId: 'o1' }
    const user = userEvent.setup()
    setup()
    await user.click(button())
    await user.click(screen.getByRole('menuitem', { name: 'Revoir le tutoriel' }))
    expect(state.navigate).toHaveBeenCalledWith({ to: '/city/c9/base' })
  })

  it('passes axe, open', async () => {
    const user = userEvent.setup()
    const { container } = setup()
    await user.click(button())
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
    expect(results.violations.map(violation => violation.id)).toEqual([])
  })
})
