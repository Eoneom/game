import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import { AuthProvider } from '#auth/context'

import { AuthSignupForm } from './signup-form'

const renderSignupForm = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {ui}
      </AuthProvider>
    </QueryClientProvider>
  )
}

describe('AuthSignupForm', () => {
  it('renders name, city, faction, and submit', () => {
    renderSignupForm(<AuthSignupForm onGoToLogin={() => undefined} />)

    expect(screen.getByPlaceholderText('Nom')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Ville')).toBeInTheDocument()
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText('Confirmer le mot de passe')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('radio', { name: 'La confédération' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'La Symbiose' })).not.toBeChecked()
    expect(screen.getByText('Armées nombreuses, +10 % champignons, −10 % plastique')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'L\'Ordre du Bastion' })).not.toBeChecked()
    expect(screen.getByText('Troupes lourdes, +15 % de vie en défense de ses villes')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Singularité technologique' })).not.toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Liturgie des cendres' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'S\'inscrire' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Déjà un commandant ? Se connecter' })).toBeInTheDocument()
  })

  it('shows the chosen faction picture and follows the choice (slices 002, 062)', () => {
    renderSignupForm(<AuthSignupForm onGoToLogin={() => undefined} />)

    const confederation = screen.getByRole('img', { name: 'Illustration : La confédération' })
    expect(confederation).toHaveAttribute('src', '/factions/the_confederation.webp')
    expect(confederation).toHaveAttribute('srcset', '/factions/the_confederation-256.webp 256w, /factions/the_confederation.webp 512w')

    fireEvent.click(screen.getByRole('radio', { name: 'La Symbiose' }))
    expect(screen.getByRole('img', { name: 'Illustration : La Symbiose' })).toHaveAttribute('src', '/factions/the_symbiosis.webp')
    expect(screen.queryByRole('img', { name: 'Illustration : La confédération' })).not.toBeInTheDocument()
  })

  it('leaves out a faction picture that does not load', () => {
    renderSignupForm(<AuthSignupForm onGoToLogin={() => undefined} />)

    fireEvent.error(screen.getByRole('img', { name: 'Illustration : La confédération' }))
    expect(screen.queryByRole('img', { name: /^Illustration/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'L\'Ordre du Bastion' }))
    expect(screen.getByRole('img', { name: 'Illustration : L\'Ordre du Bastion' })).toHaveAttribute('src', '/factions/the_bastion_order.webp')
  })
})
