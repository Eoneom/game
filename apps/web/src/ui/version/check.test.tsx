import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ws = vi.hoisted(() => ({ reconnect: null as null | (() => void) }))
vi.mock('#helpers/websocket', () => ({
  wsClient: {
    onReconnect: (listener: () => void) => {
      ws.reconnect = listener
      return () => {
        ws.reconnect = null
      }
    },
  },
}))

import {
  BUILD_ID,
  VERSION_POLL_MS,
  fetchDeployedVersion,
  reportDeployedVersion,
  resetVersionCheck,
  useVersionCheck,
} from '#ui/version/check'
import { VersionNotice } from '#ui/version/notice'

const Shell: React.FC<{ onReload: () => void }> = ({ onReload }) => {
  useVersionCheck(true)
  return <VersionNotice onReload={onReload} />
}

const answer = (id: string) => vi.fn(async () => ({ ok: true, json: async () => ({ id }) }) as unknown as Response)

describe('« Nouvelle version disponible » (slice 062)', () => {
  beforeEach(() => {
    resetVersionCheck()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('reads the deployed id from /version.json without the cache', async () => {
    const fetcher = answer('abc')
    vi.stubGlobal('fetch', fetcher)
    expect(await fetchDeployedVersion()).toBe('abc')
    expect(fetcher).toHaveBeenCalledWith('/version.json', { cache: 'no-store' })

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false }) as Response))
    expect(await fetchDeployedVersion()).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await fetchDeployedVersion()).toBeNull()
  })

  it('stays quiet while the deployed id is this build', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', answer(BUILD_ID))
    render(<Shell onReload={vi.fn()} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VERSION_POLL_MS)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('announces a new deploy every 5 minutes, on a visible tab and on a WebSocket reconnect; reloads or dismisses', async () => {
    vi.useFakeTimers()
    const fetcher = answer('next-build')
    vi.stubGlobal('fetch', fetcher)
    const onReload = vi.fn()
    render(<Shell onReload={onReload} />)
    expect(fetcher).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(VERSION_POLL_MS)
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Nouvelle version disponible')

    fireEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(onReload).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Ignorer la nouvelle version' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
    // The same version stays dismissed…
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // … a later deploy, seen on reconnect, shows the notice again.
    vi.stubGlobal('fetch', answer('later-build'))
    await act(async () => {
      ws.reconnect?.()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('ignores an unreadable answer', () => {
    reportDeployedVersion(null, 'current')
    reportDeployedVersion('current', 'current')
    render(<VersionNotice />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
