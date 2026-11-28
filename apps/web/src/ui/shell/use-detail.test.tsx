import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({ search: {} as Record<string, unknown>, navigate: vi.fn() }))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => router.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string, search: Record<string, unknown> } }) => unknown }) =>
    select({ location: { pathname: '/inbox/report', search: router.search } }),
}))

import { useDetail } from '#ui/shell/detail'

describe('useDetail (slice 057)', () => {
  beforeEach(() => {
    router.navigate.mockReset()
  })

  it('adds a history entry when the detail panel opens, so Back closes it', () => {
    router.search = { x: 4, y: 5 }
    const { result } = renderHook(() => useDetail())
    expect(result.current.detail).toBeNull()
    result.current.open('report', 'r1')
    const call = router.navigate.mock.calls[0][0]
    expect(call).toMatchObject({ to: '/inbox/report', replace: false })
    expect(call.search(router.search)).toEqual({ x: 4, y: 5, detail: 'report:r1' })
  })

  it('replaces the entry when another item replaces the open one, and removes the param on close', () => {
    router.search = { detail: 'report:r1' }
    const { result } = renderHook(() => useDetail())
    expect(result.current.detail).toEqual({ kind: 'report', id: 'r1' })
    result.current.open('report', 'r2')
    expect(router.navigate.mock.calls[0][0]).toMatchObject({ replace: true })
    result.current.close()
    expect(router.navigate.mock.calls[1][0].search(router.search)).toEqual({ detail: undefined })
  })
})
