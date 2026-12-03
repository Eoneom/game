import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { describe, expect, it, vi } from 'vitest'

import { CoordinatesLink, coordinatesSearch } from '#ui/coordinates-link'
import { ShellContext } from '#ui/shell/detail-panel'
import { validateShellSearch } from '#ui/shell/search'

const shell = { detailSlot: null, occludedLeft: 0, registerDetail: () => () => undefined }

const renderInShell = (node: React.ReactNode, url: string) => {
  const root = createRootRoute({
    validateSearch: validateShellSearch,
    component: () => <ShellContext.Provider value={shell}><Outlet /></ShellContext.Provider>,
  })
  const page = createRoute({ getParentRoute: () => root, path: '/inbox/report', component: () => <>{node}</> })
  const history = createMemoryHistory({ initialEntries: [ url ] })
  const router = createRouter({ routeTree: root.addChildren([ page ]), history })
  render(<RouterProvider router={router} />)
  return router
}

const search = (router: ReturnType<typeof renderInShell>) => router.state.location.search as Record<string, unknown>

describe('CoordinatesLink (slice 067)', () => {
  it('renders « (x, y) » as plain text outside the shell', () => {
    render(<CoordinatesLink coordinates={{ x: 12, y: 34 }} />)
    const text = screen.getByText('(12, 34)')
    expect(text.tagName).toBe('SPAN')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('pushes x, y and the cell detail on the current path, keeping zoom and layers; Back restores the detail', async () => {
    const router = renderInShell(<CoordinatesLink coordinates={{ x: 12, y: 34 }} />, '/inbox/report?detail=report%3Ar1&zoom=2&layers=targets')
    const link = await screen.findByRole('link', { name: 'Voir (12, 34) sur la carte' })
    expect(link).toHaveTextContent('(12, 34)')
    expect(link).toHaveAttribute('title', 'Voir (12, 34) sur la carte')
    fireEvent.click(link)
    await waitFor(() => expect(search(router)).toMatchObject({ x: 12, y: 34, detail: 'cell:12:34', zoom: 2, layers: 'targets' }))
    expect(router.state.location.pathname).toBe('/inbox/report')
    act(() => router.history.back())
    await waitFor(() => expect(search(router).detail).toBe('report:r1'))
  })

  it('only centres with centreOnly or when the open detail is a form', () => {
    const c = { x: 5, y: 6 }
    expect(coordinatesSearch(c, { centreOnly: true })({ detail: 'report:r1' })).toEqual({ detail: 'report:r1', x: 5, y: 6 })
    expect(coordinatesSearch(c)({ detail: 'send:1:2' })).toEqual({ detail: 'send:1:2', x: 5, y: 6 })
    expect(coordinatesSearch(c)({ detail: 'route:new' })).toEqual({ detail: 'route:new', x: 5, y: 6 })
    expect(coordinatesSearch(c)({ detail: 'route:edit:r1' })).toEqual({ detail: 'route:edit:r1', x: 5, y: 6 })
    expect(coordinatesSearch(c)({ detail: 'route:r1' })).toEqual({ detail: 'cell:5:6', x: 5, y: 6 })
  })

  it('keeps a custom text as the accessible name', async () => {
    renderInShell(<CoordinatesLink coordinates={{ x: 1, y: 2 }}>Voir sur la carte</CoordinatesLink>, '/inbox/report')
    const link = await screen.findByRole('link', { name: 'Voir sur la carte' })
    expect(link).toHaveAttribute('title', 'Voir (1, 2) sur la carte')
  })

  it('does not let the click or Enter reach a clickable row', async () => {
    const onRow = vi.fn()
    renderInShell(
      <div onClick={onRow} onKeyDown={event => event.key === 'Enter' && onRow()}>
        <CoordinatesLink coordinates={{ x: 3, y: 4 }} />
      </div>,
      '/inbox/report'
    )
    const link = await screen.findByRole('link', { name: 'Voir (3, 4) sur la carte' })
    fireEvent.keyDown(link, { key: 'Enter' })
    fireEvent.click(link)
    expect(onRow).not.toHaveBeenCalled()
  })
})
