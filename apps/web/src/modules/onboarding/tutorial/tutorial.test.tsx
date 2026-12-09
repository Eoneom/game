import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  pathname: '/city/c1/base',
  navigate: vi.fn(),
  tutorial: 'pending' as string,
  city: { id: 'c1' } as unknown,
  guide: { finished: false, current: { code: 'guide_recycling' } as { code: string, targets?: unknown[] } | null },
  close: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => state.navigate,
  useRouterState: ({ select }: { select: (value: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: state.pathname } }),
}))
vi.mock('#location/context', () => ({ useLocation: () => ({ cityId: 'c1', outpostId: null }) }))
vi.mock('#city/hooks', () => ({
  useGetCity: () => ({ data: state.city }),
  useListCities: () => ({ data: { cities: [ { id: 'c1' } ] } }),
}))
vi.mock('#objective/hooks', () => ({
  useObjectiveOverview: () => ({ data: { guide: state.guide } }),
  useClaimObjective: () => ({ mutate: vi.fn() }),
  useSkipObjective: () => ({ mutate: vi.fn() }),
}))
vi.mock('#onboarding/hooks', () => ({
  useOnboarding: () => ({ data: { player: { id: 'me', name: 'Rivet' }, tutorial: { state: state.tutorial, closed_at: null, closed_step: null }, dock: [] } }),
  useCloseTutorial: () => ({ mutate: state.close }),
}))

import { TutorialController, ANCHOR_WAIT_MS, TUTORIAL_START_DELAY_MS } from '#onboarding/tutorial/tutorial'
import { resetTutorial, startTutorial } from '#onboarding/tutorial/store'

type Box = { left: number, top: number, width: number, height: number }

const RECTS: Record<string, Box> = {
  resources: { left: 250, top: 8, width: 520, height: 40 },
  world: { left: 64, top: 56, width: 1216, height: 624 },
  dock: { left: 0, top: 56, width: 64, height: 664 },
  'main-panel': { left: 72, top: 64, width: 640, height: 608 },
  buildings: { left: 8, top: 120, width: 48, height: 48 },
  guide: { left: 88, top: 150, width: 608, height: 120 },
  objectives: { left: 8, top: 400, width: 48, height: 48 },
}

const ANCHORS = [ 'resources', 'world', 'dock', 'main-panel', 'guide' ]

/** The parts of the shell the bubbles point at; `missing` leaves some out. */
const Shell: React.FC<{ missing?: string[] }> = ({ missing = [] }) => (
  <div>
    <button type="button">avant</button>
    {ANCHORS.filter(anchor => !missing.includes(anchor)).map(anchor => <div key={anchor} data-tutorial={anchor}>{anchor}</div>)}
    {missing.includes('buildings') ? null : <a href="/b" data-dock-entry="buildings">Bâtiments</a>}
    {missing.includes('objectives') ? null : <a href="/o" data-dock-entry="objectives">Objectifs</a>}
  </div>
)

const setup = (missing: string[] = []) => render(<><Shell missing={missing} /><TutorialController /></>)

const dialog = () => screen.getByRole('dialog')
const title = () => within(dialog()).getByRole('heading').textContent
const click = (name: string) => fireEvent.click(within(dialog()).getByRole('button', { name }))
const advance = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms)
})

describe('tutorial « Premiers pas » (slice 066)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetTutorial()
    state.pathname = '/city/c1/base'
    state.navigate = vi.fn()
    state.tutorial = 'pending'
    state.city = { id: 'c1' }
    state.guide = { finished: false, current: { code: 'guide_recycling' } }
    state.close = vi.fn()
    window.innerWidth = 1280
    window.innerHeight = 720
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const key = this.getAttribute('data-tutorial') ?? this.getAttribute('data-dock-entry') ?? ''
      const box = RECTS[key] ?? { left: 0, top: 0, width: 0, height: 0 }
      return { ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => box } as DOMRect
    })
  })

  afterEach(() => {
    act(() => resetTutorial())
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('starts once for a pending tutorial, 600 ms after the dashboard has its city', () => {
    setup()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    advance(TUTORIAL_START_DELAY_MS)
    expect(dialog()).toHaveAttribute('aria-modal', 'true')
    expect(title()).toBe('Vos ressources')
    expect(dialog()).toHaveTextContent('Étape 1 sur 6')
  })

  it('first goes to the city dashboard from another route', () => {
    state.pathname = '/ranking'
    setup()
    expect(state.navigate).toHaveBeenCalledWith({ to: '/city/c1/base', replace: true })
    advance(TUTORIAL_START_DELAY_MS)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each([ 'completed', 'skipped', 'preexisting' ])('never starts by itself when the state is %s', tutorialState => {
    state.tutorial = tutorialState
    setup()
    advance(5000)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('waits for the bug report form (a modal dialog) to close', () => {
    const form = document.createElement('div')
    form.setAttribute('role', 'dialog')
    form.setAttribute('aria-modal', 'true')
    document.body.appendChild(form)
    setup()
    advance(TUTORIAL_START_DELAY_MS + 2000)
    expect(screen.queryByRole('heading', { name: 'Vos ressources' })).not.toBeInTheDocument()
    form.remove()
    advance(500)
    expect(title()).toBe('Vos ressources')
  })

  it('walks the six steps in order, then « Commencer » closes as completed and follows the Guide link', () => {
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    const titles = [ title() ]
    for (let step = 2; step <= 6; step++) {
      click('Suivant')
      expect(dialog()).toHaveTextContent(`Étape ${step} sur 6`)
      titles.push(title())
    }
    expect(titles).toEqual([ 'Vos ressources', 'Le monde', 'Le dock', 'Votre ville', 'Bâtiments', 'Le guide prend le relais' ])
    expect(dialog()).toHaveTextContent('Première étape : « Relancer le recyclage ».')
    expect(within(dialog()).queryByRole('button', { name: 'Suivant' })).not.toBeInTheDocument()
    click('Commencer')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(state.close).toHaveBeenCalledWith({ outcome: 'completed', step: 6 })
    expect(state.navigate).toHaveBeenLastCalledWith({ to: '/city/$cityId/base/building', params: { cityId: 'c1' } })
  })

  it('« Commencer » lands on the detail of the step\'s first target not reached (slice 078)', () => {
    state.guide = {
      finished: false,
      current: { code: 'guide_recycling', targets: [ { kind: 'building', code: 'recycling_plant', level: 2, reached: false } ] },
    }
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    for (let step = 2; step <= 6; step++) click('Suivant')
    click('Commencer')
    expect(state.navigate).toHaveBeenLastCalledWith({
      to: '/city/$cityId/base/building',
      params: { cityId: 'c1' },
      search: { detail: 'building:recycling_plant' },
    })
  })

  it('without a current Guide step, the last bubble points at Objectifs and « Commencer » opens it', () => {
    state.guide = { finished: true, current: null }
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    for (let step = 2; step <= 6; step++) click('Suivant')
    expect(dialog()).toHaveTextContent('Ses étapes vous attendent dans Objectifs.')
    click('Commencer')
    expect(state.navigate).toHaveBeenLastCalledWith({ to: '/objectives' })
  })

  it('« Passer » posts skipped with the step shown', () => {
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    click('Suivant')
    click('Suivant')
    click('Passer')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(state.close).toHaveBeenCalledWith({ outcome: 'skipped', step: 3 })
  })

  it('Escape counts as « Passer » and never reaches the shell (the main panel stays open)', () => {
    const shellEscape = vi.fn()
    document.addEventListener('keydown', shellEscape)
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    document.removeEventListener('keydown', shellEscape)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(state.close).toHaveBeenCalledWith({ outcome: 'skipped', step: 1 })
    expect(shellEscape).not.toHaveBeenCalled()
  })

  it('moves with the arrows, puts the focus on the title, traps Tab in the bubble and gives the focus back on close', () => {
    setup()
    const before = screen.getByRole('button', { name: 'avant' })
    before.focus()
    advance(TUTORIAL_START_DELAY_MS)
    expect(within(dialog()).getByRole('heading')).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' })
    expect(title()).toBe('Le monde')
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' })
    expect(title()).toBe('Vos ressources')
    click('Suivant')
    const buttons = within(dialog()).getAllByRole('button')
    expect(buttons.map(button => button.textContent)).toEqual([ 'Passer', 'Précédent', 'Suivant' ])
    buttons[2].focus()
    fireEvent.keyDown(buttons[2], { key: 'Tab' })
    expect(buttons[0]).toHaveFocus()
    fireEvent.keyDown(buttons[0], { key: 'Tab', shiftKey: true })
    expect(buttons[2]).toHaveFocus()
    click('Passer')
    expect(before).toHaveFocus()
  })

  it('skips a missing anchor forward after 1.5 s, and backward on « Précédent »', () => {
    setup([ 'world' ])
    advance(TUTORIAL_START_DELAY_MS)
    click('Suivant')
    advance(ANCHOR_WAIT_MS)
    expect(title()).toBe('Le dock')
    expect(dialog()).toHaveTextContent('Étape 3 sur 6')
    click('Précédent')
    advance(ANCHOR_WAIT_MS)
    expect(title()).toBe('Vos ressources')
  })

  it('falls back to the « Objectifs » entry without the Guide strip', () => {
    setup([ 'guide' ])
    advance(TUTORIAL_START_DELAY_MS)
    for (let step = 2; step <= 6; step++) click('Suivant')
    expect(title()).toBe('Le guide prend le relais')
    const hole = document.querySelector<HTMLElement>('.tutorial-hole')
    expect(hole?.style.top).toBe(`${RECTS.objectives.top - 6}px`)
  })

  it('closes silently as completed, step 0, when no anchor can be shown', () => {
    setup([ ...ANCHORS, 'buildings', 'objectives' ])
    advance(TUTORIAL_START_DELAY_MS)
    for (let step = 1; step <= 6; step++) advance(ANCHOR_WAIT_MS)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(state.close).toHaveBeenCalledWith({ outcome: 'completed', step: 0 })
  })

  it('still closes when the POST fails (the state stays pending on the server)', () => {
    state.close = vi.fn(() => {
      // useMutation reports failures asynchronously; nothing comes back here.
    })
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    click('Passer')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    advance(10_000)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a replay starts at step 1 and never writes to the server', () => {
    state.tutorial = 'preexisting'
    setup()
    act(() => startTutorial('replay'))
    expect(title()).toBe('Vos ressources')
    click('Passer')
    act(() => startTutorial('replay'))
    for (let step = 2; step <= 6; step++) click('Suivant')
    click('Commencer')
    expect(state.close).not.toHaveBeenCalled()
  })

  it('drops the transitions under reduced motion', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    expect(document.querySelector('.tutorial-overlay')).toHaveAttribute('data-motion', 'reduce')
  })

  it('passes axe on the open bubble', async () => {
    setup()
    advance(TUTORIAL_START_DELAY_MS)
    vi.useRealTimers()
    const results = await axe.run(document.querySelector('.tutorial-overlay') as Element, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
    expect(results.violations.map(violation => violation.id)).toEqual([])
  })
})
