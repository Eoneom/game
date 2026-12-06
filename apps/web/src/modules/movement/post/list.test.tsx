import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { CombatStrategy, MovementAction, TroopCode, type TroopPost } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  back: vi.fn(),
  extend: vi.fn(),
  resume: vi.fn(),
  ambush: vi.fn(),
  pending: false,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode, to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => mocks.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/city/c1/world/map' } }),
}))
vi.mock('#map/hooks', () => ({ useWorldTerrain: () => ({ data: undefined }) }))
vi.mock('#movement/post/hooks', () => ({
  useReturnPost: () => ({ mutate: mocks.back, isPending: mocks.pending }),
  useExtendPost: () => ({ mutate: mocks.extend, isPending: false }),
  useResumePost: () => ({ mutate: mocks.resume, isPending: false }),
  useSetPostAmbush: () => ({ mutate: mocks.ambush, isPending: false }),
}))

import { PostList } from '#movement/post/list'
import { writeStoredLocation } from '#location/storage'

const post = (overrides: Partial<TroopPost> = {}): TroopPost => ({
  id: 'post-1',
  kind: 'reconnaissance',
  stance: 'hold',
  coordinates: { x: 12, y: 40 },
  troops: [ { code: TroopCode.EXPLORER, count: 3 } ],
  cargo: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  resume: null,
  combat_strategy: null,
  intercept: null,
  arrived_at: 0,
  expires_at: 3_600_000,
  site: null,
  vision_radius: 1,
  ...overrides,
})

const halt = post({
  id: 'post-2',
  kind: 'halt',
  coordinates: { x: 30, y: 30 },
  troops: [ { code: TroopCode.LEGIONNAIRE, count: 20 } ],
  resume: {
    action: MovementAction.ATTACK,
    destination: { x: 40, y: 12 },
    combat_strategy: CombatStrategy.BALANCED,
    site_id: null,
    site_stance: null,
    origin: { x: 5, y: 5 },
  },
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.pending = false
  window.localStorage.clear()
})

describe('« Sur le terrain » list (slice 068 §15)', () => {
  it('groups the reconnaissances apart from the halts and ambushes', () => {
    render(<PostList posts={[ post(), halt ]} now={0} />)

    const reconnaissances = screen.getByRole('region', { name: 'Reconnaissances' })
    const others = screen.getByRole('region', { name: 'Haltes et embuscades' })
    expect(within(reconnaissances).getAllByRole('listitem')).toHaveLength(1)
    expect(within(others).getAllByRole('listitem')).toHaveLength(1)
    expect(within(reconnaissances).getByRole('button', { name: 'Avancer vers…' })).toBeInTheDocument()
    expect(within(others).queryByRole('button', { name: 'Avancer vers…' })).toBeNull()
  })

  it('hides an empty group', () => {
    render(<PostList posts={[ halt ]} now={0} />)

    expect(screen.queryByRole('region', { name: 'Reconnaissances' })).toBeNull()
  })

  it('sends each order with the post id', () => {
    render(<PostList posts={[ halt ]} now={0} />)
    const row = screen.getByRole('listitem')

    fireEvent.click(within(row).getByRole('button', { name: /^Reprendre/ }))
    fireEvent.click(within(row).getByRole('button', { name: 'Prolonger' }))
    fireEvent.click(within(row).getByRole('button', { name: 'Rentrer' }))
    fireEvent.click(within(row).getByRole('button', { name: /Confirmer/ }))
    fireEvent.change(within(row).getByRole('combobox'), { target: { value: CombatStrategy.HOLD_THE_LINE } })
    fireEvent.click(within(row).getByRole('button', { name: 'Embuscade' }))

    expect(mocks.resume).toHaveBeenCalledWith({ post_id: 'post-2' })
    expect(mocks.extend).toHaveBeenCalledWith({ post_id: 'post-2' })
    expect(mocks.back).toHaveBeenCalledWith({ post_id: 'post-2' })
    expect(mocks.ambush).toHaveBeenCalledWith({ post_id: 'post-2', enabled: true, combat_strategy: CombatStrategy.HOLD_THE_LINE })
  })

  it('lifts an ambush without a strategy', () => {
    render(<PostList posts={[ { ...halt, stance: 'ambush', combat_strategy: CombatStrategy.BALANCED } ]} now={0} />)

    fireEvent.click(screen.getByRole('button', { name: 'Lever l\'embuscade' }))

    expect(mocks.ambush).toHaveBeenCalledWith({ post_id: 'post-2', enabled: false, combat_strategy: undefined })
  })

  it('puts the map in « Avancer vers… » mode on the reconnaissance', () => {
    render(<PostList posts={[ post() ]} now={0} />)

    fireEvent.click(screen.getByRole('button', { name: 'Avancer vers…' }))

    const [ { to, search } ] = mocks.navigate.mock.calls[0]
    expect(to).toBe('/city/c1/world/map')
    expect(search({ zoom: 4, detail: 'cell:1:1' })).toEqual({ zoom: 4, x: 12, y: 40, from: 'post-1', detail: undefined })
  })

  it('links « Envoyer… » to the wizard of the location the player acts from', () => {
    render(<PostList posts={[ post() ]} now={0} />)
    expect(screen.queryByRole('link', { name: 'Envoyer…' })).toBeNull()
    cleanup()

    writeStoredLocation({ kind: 'outpost', id: 'o1' })
    render(<PostList posts={[ post() ]} now={0} />)
    expect(screen.getByRole('link', { name: 'Envoyer…' })).toHaveAttribute('href', '/outpost/o1/world/movement/send')
  })

  it('disables the orders while one is running', () => {
    mocks.pending = true
    render(<PostList posts={[ post() ]} now={0} />)

    expect(screen.getByRole('button', { name: 'Prolonger' })).toBeDisabled()
  })
})
