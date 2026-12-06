import { render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ token: 'tok' as string | null }))

vi.mock('#auth/context', () => ({ useAuth: () => ({ token: mocks.token }) }))
vi.mock('@tanstack/react-router', () => ({ Navigate: ({ to }: { to: string }) => <p>Redirection vers {to}</p> }))

import { client } from '#helpers/api'
import { AdminRouteGate, useAdminSession } from '#admin/session'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'

const renderGate = (loading?: React.ReactNode) => render(
  <AdminRouteGate loading={loading}>{session => <p>Console ({session.system_players?.length ?? 0} joueur(s) système)</p>}</AdminRouteGate>,
  { wrapper: createQueryWrapper().wrapper },
)

describe('admin session', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    mocks.token = 'tok'
  })

  it('opens the admin pages to an admin', async () => {
    const read = vi.spyOn(client.admin, 'getSystemPlayerObservability').mockResolvedValue(ok({ is_admin: true, system_players: [ { id: 's1', name: 'Joueur système' } ] }) as never)

    renderGate()

    expect(screen.getByText('Chargement…')).toBeInTheDocument()
    expect(await screen.findByText('Console (1 joueur(s) système)')).toBeInTheDocument()
    expect(read).toHaveBeenCalledWith('tok')
  })

  it('shows the given loading state while the session is read', () => {
    vi.spyOn(client.admin, 'getSystemPlayerObservability').mockReturnValue(new Promise(() => undefined))

    renderGate(<p>Patience</p>)

    expect(screen.getByText('Patience')).toBeInTheDocument()
  })

  it.each([
    [ 'a player who is not admin', ok({ is_admin: false }) ],
    [ 'a refused read', nok('admin:forbidden') ],
  ])('sends %s back to the reports', async (_, answer) => {
    vi.spyOn(client.admin, 'getSystemPlayerObservability').mockResolvedValue(answer as never)

    renderGate()

    expect(await screen.findByText('Redirection vers /inbox/report')).toBeInTheDocument()
  })

  it('does not read the admin session without a token', async () => {
    mocks.token = null
    const read = vi.spyOn(client.admin, 'getSystemPlayerObservability')

    const { result } = renderHook(() => useAdminSession(), { wrapper: createQueryWrapper().wrapper })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(read).not.toHaveBeenCalled()
  })
})
