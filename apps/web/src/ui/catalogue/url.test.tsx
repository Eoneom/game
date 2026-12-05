import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BuildingCode, DefenseCode, TechnologyCode, TroopCode } from '@eoneom/api-client'

/** Slices 043, 057: catalogue selection in `detail=<kind>:<code>`; older `?code=` links redirect to it. */

const openDetail = vi.fn()
let search: Record<string, unknown> = {}

interface FakeRoute {
  options: {
    validateSearch: (search: Record<string, unknown>) => { code?: string }
    beforeLoad: (context: { params: Record<string, string>, search: Record<string, unknown> }) => void
    component: React.FC
  }
}

/** The search and redirect live in the route file, the screen in its `.lazy.tsx` (slice 072 §5). */
const fakeRoute = () => (options: FakeRoute['options']) => ({
  options,
  useParams: () => ({ cityId: 'c1', outpostId: 'o1' }),
  useSearch: () => search,
})

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: fakeRoute,
  createLazyFileRoute: fakeRoute,
  redirect: (options: unknown) => ({ redirect: options }),
}))

vi.mock('#ui/shell/detail', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/shell/detail')>(),
  useDetail: () => ({ detail: null, open: openDetail, close: vi.fn() }),
}))

interface PageProps {
  selectedCode: string | null
  onSelect: (code: string) => void
}

const fakePage = (next: string) => (props: PageProps) => (
  <button type="button" onClick={() => props.onSelect(next)}>
    {`selected:${props.selectedCode ?? 'none'}`}
  </button>
)

vi.mock('#building/page', () => ({ BuildingPage: fakePage('mushroom_farm') }))
vi.mock('#technology/page', () => ({ TechnologyPage: fakePage('architecture') }))
vi.mock('#troop/page', () => ({ TroopPage: fakePage('legionnaire'), OutpostTroopPage: fakePage('explorer') }))
vi.mock('#defense/page', () => ({ DefensePage: fakePage('city_wall') }))

const routes = async () => ({
  building: (await import('../../routes/city/$cityId/base/building')).Route as unknown as FakeRoute,
  technology: (await import('../../routes/city/$cityId/base/technology')).Route as unknown as FakeRoute,
  troop: (await import('../../routes/city/$cityId/base/troop')).Route as unknown as FakeRoute,
  defense: (await import('../../routes/city/$cityId/base/defense')).Route as unknown as FakeRoute,
  outpostTroop: (await import('../../routes/outpost/$outpostId/troop')).Route as unknown as FakeRoute,
})

const screens = async () => ({
  building: (await import('../../routes/city/$cityId/base/building.lazy')).Route as unknown as FakeRoute,
  technology: (await import('../../routes/city/$cityId/base/technology.lazy')).Route as unknown as FakeRoute,
  troop: (await import('../../routes/city/$cityId/base/troop.lazy')).Route as unknown as FakeRoute,
  defense: (await import('../../routes/city/$cityId/base/defense.lazy')).Route as unknown as FakeRoute,
  outpostTroop: (await import('../../routes/outpost/$outpostId/troop.lazy')).Route as unknown as FakeRoute,
})

describe('catalogue routes detail= (043, 057)', () => {
  beforeEach(() => {
    openDetail.mockReset()
    search = {}
  })

  it('keeps known codes and drops unknown ones', async () => {
    const { building, technology, troop, defense, outpostTroop } = await routes()

    expect(building.options.validateSearch({ code: BuildingCode.RESEARCH_LAB })).toEqual({ code: BuildingCode.RESEARCH_LAB })
    expect(building.options.validateSearch({ code: 'nope' })).toEqual({ code: undefined })
    // The Enceinte is selected from the Défense tab.
    expect(building.options.validateSearch({ code: BuildingCode.CITY_WALL })).toEqual({ code: undefined })
    expect(technology.options.validateSearch({ code: TechnologyCode.ESPIONAGE })).toEqual({ code: TechnologyCode.ESPIONAGE })
    expect(technology.options.validateSearch({ code: 42 })).toEqual({ code: undefined })
    expect(troop.options.validateSearch({ code: TroopCode.SETTLER })).toEqual({ code: TroopCode.SETTLER })
    expect(defense.options.validateSearch({ code: 'city_wall' })).toEqual({ code: 'city_wall' })
    expect(defense.options.validateSearch({ code: DefenseCode.RAILGUN })).toEqual({ code: DefenseCode.RAILGUN })
    expect(defense.options.validateSearch({ code: BuildingCode.RESEARCH_LAB })).toEqual({ code: undefined })
    expect(outpostTroop.options.validateSearch({ code: TroopCode.EXPLORER })).toEqual({ code: TroopCode.EXPLORER })
  })

  it('redirects an older ?code= link to the detail panel', async () => {
    const { building, defense, outpostTroop } = await routes()
    const redirectOf = (route: FakeRoute, params: Record<string, string>, code: string) => {
      try {
        route.options.beforeLoad({ params, search: { code } })
      } catch (thrown) {
        return thrown
      }
      return null
    }
    expect(redirectOf(building, { cityId: 'c1' }, BuildingCode.RESEARCH_LAB)).toEqual({ redirect: {
      to: '/city/$cityId/base/building', params: { cityId: 'c1' }, search: { detail: 'building:research_lab' }, replace: true,
    } })
    expect(redirectOf(defense, { cityId: 'c1' }, 'city_wall')).toMatchObject({ redirect: { search: { detail: 'defense:city_wall' } } })
    expect(redirectOf(outpostTroop, { outpostId: 'o1' }, TroopCode.EXPLORER)).toMatchObject({ redirect: { to: '/outpost/$outpostId/troop', search: { detail: 'troop:explorer' } } })
    expect(() => building.options.beforeLoad({ params: { cityId: 'c1' }, search: {} })).not.toThrow()
  })

  it('selects from the URL on load', async () => {
    const { building } = await screens()
    search = { detail: 'building:research_lab' }
    const Component = building.options.component
    render(<Component />)
    expect(screen.getByRole('button')).toHaveTextContent('selected:research_lab')
  })

  it('shows no selection without a detail, or with another kind', async () => {
    const { technology } = await screens()
    search = { detail: 'building:research_lab' }
    const Component = technology.options.component
    render(<Component />)
    expect(screen.getByRole('button')).toHaveTextContent('selected:none')
  })

  it.each([
    [ 'building', 'mushroom_farm' ],
    [ 'technology', 'architecture' ],
    [ 'troop', 'legionnaire' ],
    [ 'defense', 'city_wall' ],
    [ 'outpostTroop', 'explorer' ],
  ] as const)('opens the detail panel when a %s card is selected', async (name, code) => {
    const Component = (await screens())[name].options.component
    render(<Component />)
    await userEvent.click(screen.getByRole('button'))
    const kind = name === 'outpostTroop' ? 'troop' : name
    expect(openDetail).toHaveBeenCalledWith(kind, code)
  })
})
