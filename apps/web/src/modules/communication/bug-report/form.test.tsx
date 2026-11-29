import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RequestError, type BugReportCreateRequest } from '@eoneom/api-client'

import { AuthProvider } from '#auth/context'
import { client } from '#helpers/api'
import { radioInfo } from '#ui/radio/store'
import { BugReportButton } from './button'
import { clearBugReportDraft } from './draft'
import { recordClientError, resetClientErrorBuffer } from './error-buffer'

vi.mock('#ui/radio/store', () => ({ radioInfo: vi.fn(), radioError: vi.fn() }))

const renderButton = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BugReportButton />
      </AuthProvider>
    </QueryClientProvider>
  )
}

const DESCRIPTION = 'Le bouton Améliorer ne fait rien'

/** Slice 063 §1: the HUD button and the report form. */
describe('bug report form', () => {
  beforeEach(() => {
    window.localStorage.setItem('token', 'tok-1')
    window.history.replaceState(null, '', '/city/c1/base/building?detail=building:solar_panel&token=nope')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(radioInfo).mockClear()
    clearBugReportDraft()
    resetClientErrorBuffer()
    window.localStorage.clear()
  })

  it('opens from the HUD button', async () => {
    const user = userEvent.setup()
    renderButton()
    await user.click(screen.getByRole('button', { name: 'Signaler un bug' }))
    expect(screen.getByRole('dialog', { name: 'Signaler un bug' })).toBeInTheDocument()
    expect(screen.getByText('Page, version du jeu, navigateur et erreurs récentes sont joints.')).toBeInTheDocument()
  })

  it('sends exactly the context shown by « Voir », then closes with the radio message', async () => {
    recordClientError('api', 'PUT /building/upgrade → building:not-enough-resources', 42)
    const create = vi.spyOn(client.bugReport, 'create').mockResolvedValue({ status: 'ok', data: { id: 'r1' } })
    const user = userEvent.setup()
    renderButton()
    await user.click(screen.getByRole('button', { name: 'Signaler un bug' }))
    await user.click(screen.getByRole('button', { name: 'Voir' }))
    const preview = JSON.parse(screen.getByLabelText('Contexte joint au rapport').textContent ?? '{}')

    expect(preview.page).toBe('/city/c1/base/building?detail=building%3Asolar_panel')
    expect(preview.client_errors).toEqual([ { at: 42, kind: 'api', message: 'PUT /building/upgrade → building:not-enough-resources' } ])
    expect(preview.viewport).toEqual(expect.objectContaining({ width: window.innerWidth, height: window.innerHeight }))

    await user.type(screen.getByPlaceholderText(/Ce que vous faisiez/), DESCRIPTION)
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    const [ token, body ] = create.mock.calls[0] as [ string, BugReportCreateRequest ]
    expect(token).toBe('tok-1')
    expect(body.description).toBe(DESCRIPTION)
    expect(body.context).toEqual(preview)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(radioInfo).toHaveBeenCalledWith('Merci, rapport envoyé.')

    // Sent: the next report starts empty.
    await user.click(screen.getByRole('button', { name: 'Signaler un bug' }))
    expect(screen.getByPlaceholderText(/Ce que vous faisiez/)).toHaveValue('')
  })

  it('keeps the draft when the form is closed and reopened', async () => {
    const user = userEvent.setup()
    renderButton()
    await user.click(screen.getByRole('button', { name: 'Signaler un bug' }))
    await user.type(screen.getByPlaceholderText(/Ce que vous faisiez/), 'Brouillon en cours')
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Signaler un bug' }))
    expect(screen.getByPlaceholderText(/Ce que vous faisiez/)).toHaveValue('Brouillon en cours')
  })

  it('shows a translated error and keeps the text on failure', async () => {
    vi.spyOn(client.bugReport, 'create').mockResolvedValue({ status: 'nok', error_code: RequestError.RATE_LIMITED })
    const user = userEvent.setup()
    renderButton()
    await user.click(screen.getByRole('button', { name: 'Signaler un bug' }))
    await user.type(screen.getByPlaceholderText(/Ce que vous faisiez/), DESCRIPTION)
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Trop de requêtes : patientez quelques minutes avant de réessayer')
    expect(screen.getByPlaceholderText(/Ce que vous faisiez/)).toHaveValue(DESCRIPTION)
    expect(radioInfo).not.toHaveBeenCalled()
  })

  it('needs 10 characters before sending', async () => {
    const user = userEvent.setup()
    renderButton()
    await user.click(screen.getByRole('button', { name: 'Signaler un bug' }))
    await user.type(screen.getByPlaceholderText(/Ce que vous faisiez/), 'court')
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
  })
})
