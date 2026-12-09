import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '#auth/context'
import { radioError } from '#ui/radio/store'
import { client } from '#helpers/api'
import { wsClient } from '#helpers/websocket'

import { AuthLoginForm } from './login-form'
import { AuthSignupForm } from './signup-form'

vi.mock('#ui/radio/store', () => ({ radioError: vi.fn() }))

const renderWithProviders = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {ui}
      </AuthProvider>
    </QueryClientProvider>
  )
}

/** Slice 062: name + password forms. */
describe('auth forms submit', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(radioError).mockClear()
    window.localStorage.clear()
  })

  it('logs in with name and password and stores the token', async () => {
    const login = vi.spyOn(client.player, 'login').mockResolvedValue({ status: 'ok', data: { token: 'tok-1' } })
    vi.spyOn(wsClient, 'connect').mockImplementation(() => undefined)
    const user = userEvent.setup()
    renderWithProviders(<AuthLoginForm onGoToSignup={() => undefined} />)

    await user.type(screen.getByPlaceholderText('Nom'), 'Joueur')
    await user.type(screen.getByLabelText('Mot de passe'), 'a strong password')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))

    await waitFor(() => expect(window.localStorage.getItem('token')).toBe('tok-1'))
    expect(login).toHaveBeenCalledWith({ player_name: 'Joueur', password: 'a strong password' })
    // The socket connects once the realtime listeners (a lazy chunk, slice 072 §5) are registered.
    // The chunk can take more than the default second to load under coverage instrumentation.
    await waitFor(() => expect(wsClient.connect).toHaveBeenCalledWith('tok-1'), { timeout: 5000 })
  })

  it('shows the translated error on wrong credentials', async () => {
    vi.spyOn(client.player, 'login').mockResolvedValue({ status: 'nok', error_code: 'auth:invalid-credentials' })
    const user = userEvent.setup()
    renderWithProviders(<AuthLoginForm onGoToSignup={() => undefined} />)

    await user.type(screen.getByPlaceholderText('Nom'), 'Joueur')
    await user.type(screen.getByLabelText('Mot de passe'), 'wrong password')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))

    await waitFor(() => expect(radioError).toHaveBeenCalledWith('Nom ou mot de passe incorrect'))
    expect(window.localStorage.getItem('token')).toBeNull()
  })

  it('refuses to log in without a password', async () => {
    const login = vi.spyOn(client.player, 'login')
    const user = userEvent.setup()
    renderWithProviders(<AuthLoginForm onGoToSignup={() => undefined} />)

    await user.type(screen.getByPlaceholderText('Nom'), 'Joueur')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))

    expect(radioError).toHaveBeenCalledWith('Le mot de passe est requis pour se connecter')
    expect(login).not.toHaveBeenCalled()
  })

  it('checks the password length and confirmation before signing up', async () => {
    const signup = vi.spyOn(client.player, 'signup')
    const user = userEvent.setup()
    renderWithProviders(<AuthSignupForm onGoToLogin={() => undefined} />)

    await user.type(screen.getByPlaceholderText('Nom'), 'Joueur')
    await user.type(screen.getByPlaceholderText('Ville'), 'Kroville')
    await user.type(screen.getByLabelText('Mot de passe'), 'short')
    await user.click(screen.getByRole('button', { name: 'S\'inscrire' }))
    expect(radioError).toHaveBeenLastCalledWith('Le mot de passe doit contenir au moins 8 caractères')

    await user.type(screen.getByLabelText('Mot de passe'), ' but longer')
    await user.type(screen.getByLabelText('Confirmer le mot de passe'), 'something else')
    await user.click(screen.getByRole('button', { name: 'S\'inscrire' }))
    expect(radioError).toHaveBeenLastCalledWith('Les deux mots de passe ne correspondent pas')

    expect(signup).not.toHaveBeenCalled()
  })

  it('signs up with the password, then logs in with it', async () => {
    const signup = vi.spyOn(client.player, 'signup').mockResolvedValue({ status: 'ok', data: { player_id: 'p', city_id: 'c' } })
    const login = vi.spyOn(client.player, 'login').mockResolvedValue({ status: 'ok', data: { token: 'tok-2' } })
    vi.spyOn(wsClient, 'connect').mockImplementation(() => undefined)
    const user = userEvent.setup()
    renderWithProviders(<AuthSignupForm onGoToLogin={() => undefined} />)

    await user.type(screen.getByPlaceholderText('Nom'), 'Joueur')
    await user.type(screen.getByPlaceholderText('Ville'), 'Kroville')
    await user.type(screen.getByLabelText('Mot de passe'), 'a strong password')
    await user.type(screen.getByLabelText('Confirmer le mot de passe'), 'a strong password')
    await user.click(screen.getByRole('button', { name: 'S\'inscrire' }))

    await waitFor(() => expect(window.localStorage.getItem('token')).toBe('tok-2'))
    expect(signup).toHaveBeenCalledWith(expect.objectContaining({ player_name: 'Joueur', password: 'a strong password' }))
    expect(login).toHaveBeenCalledWith({ player_name: 'Joueur', password: 'a strong password' })
  })
})
