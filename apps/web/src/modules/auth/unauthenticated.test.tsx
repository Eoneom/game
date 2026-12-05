import React from 'react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '#auth/context'

import { AuthUnauthenticated } from './unauthenticated'

const renderUnauthenticated = (onLoginIntent?: () => void) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthUnauthenticated onLoginIntent={onLoginIntent} />
      </AuthProvider>
    </QueryClientProvider>
  )
}

const setHash = (hash: string) => window.history.replaceState(null, '', `${window.location.pathname}${hash}`)

describe('AuthUnauthenticated (slice 069)', () => {
  afterEach(() => setHash(''))

  it('starts on the landing page: one h1, landmarks, the three factions and the calls to action', () => {
    renderUnauthenticated()

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Eoneom' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()

    const factions = screen.getByRole('region', { name: 'Trois factions jouables' })
    for (const name of [ 'La Confédération', 'La Symbiose', 'L\'Ordre du Bastion' ]) {
      expect(within(factions).getByRole('heading', { level: 3, name })).toBeInTheDocument()
    }
    expect(within(factions).getByRole('img', { name: /Symbiose/ })).toHaveAttribute('srcset', '/factions/the_symbiosis-256.webp 256w, /factions/the_symbiosis.webp 512w')

    expect(screen.getAllByRole('button', { name: 'Rejoindre l\'alpha' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Se connecter' }).length).toBeGreaterThan(0)
    expect(screen.queryByPlaceholderText('Nom')).not.toBeInTheDocument()
  })

  it('loads the hero picture first and the others lazily, each with an alt text', () => {
    renderUnauthenticated()

    const images = screen.getAllByRole('img')
    expect(images[0]).toHaveAttribute('loading', 'eager')
    expect(images.slice(1).every(image => image.getAttribute('loading') === 'lazy')).toBe(true)
    expect(images.every(image => image.hasAttribute('alt'))).toBe(true)
  })

  it('« Rejoindre l\'alpha » opens the signup form, « Découvrir le jeu » comes back to the landing page', async () => {
    const user = userEvent.setup()
    renderUnauthenticated()

    await user.click(screen.getAllByRole('button', { name: 'Rejoindre l\'alpha' })[0])

    expect(screen.getByRole('button', { name: 'S\'inscrire' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Ville')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'EONEOM' })).toHaveFocus()
    expect(window.location.hash).toBe('#inscription')

    await user.click(screen.getByRole('button', { name: 'Découvrir le jeu' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Eoneom' })).toHaveFocus()
    expect(screen.queryByPlaceholderText('Ville')).not.toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it('« Se connecter » opens the login form, which still leads to signup and back to the landing page', async () => {
    const user = userEvent.setup()
    renderUnauthenticated()

    await user.click(screen.getAllByRole('button', { name: 'Se connecter' })[0])

    expect(screen.getByRole('button', { name: 'Se connecter' })).toHaveAttribute('type', 'submit')
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('autocomplete', 'current-password')
    expect(window.location.hash).toBe('#connexion')

    await user.click(screen.getByRole('button', { name: 'Créer un compte' }))
    expect(screen.getByPlaceholderText('Ville')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Découvrir le jeu' }))
    expect(screen.getByRole('region', { name: 'Trois factions jouables' })).toBeInTheDocument()
  })

  it('#inscription and #connexion open a form directly', () => {
    setHash('#inscription')
    const { unmount } = renderUnauthenticated()
    expect(screen.getByPlaceholderText('Ville')).toBeInTheDocument()
    unmount()

    setHash('#connexion')
    renderUnauthenticated()
    expect(screen.getByRole('button', { name: 'Créer un compte' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Ville')).not.toBeInTheDocument()
  })

  it('follows a hash change while open', () => {
    renderUnauthenticated()

    act(() => {
      setHash('#inscription')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

    expect(screen.getByPlaceholderText('Ville')).toBeInTheDocument()
  })

  it('starts loading the game when the visitor opens the login or signup form, not on the landing page (slice 072 §5)', async () => {
    const onLoginIntent = vi.fn()
    const user = userEvent.setup()
    renderUnauthenticated(onLoginIntent)
    expect(onLoginIntent).not.toHaveBeenCalled()

    await user.click(screen.getAllByRole('button', { name: 'Se connecter' })[0])
    expect(onLoginIntent).toHaveBeenCalled()
  })

  it('starts loading the game at once on a direct #connexion link', () => {
    setHash('#connexion')
    const onLoginIntent = vi.fn()
    renderUnauthenticated(onLoginIntent)
    expect(onLoginIntent).toHaveBeenCalled()
  })
})
