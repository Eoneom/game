import React, { FormEvent, useState } from 'react'
import { radioError } from '#ui/radio/store'

import { useLogin } from '#auth/hooks'
import { AuthBackLink } from '#auth/screen'
import { Button } from '#ui/button'

interface Props {
  onGoToSignup: () => void
  /** Back to the landing page (slice 069); no link when absent. */
  onBack?: () => void
}

export const AuthLoginForm: React.FC<Props> = ({ onGoToSignup, onBack }) => {
  const [ playerName, setPlayerName ] = useState('')
  const [ password, setPassword ] = useState('')
  const { mutate: login } = useLogin()

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.stopPropagation()
    event.preventDefault()

    if (!playerName) {
      radioError('Le nom est requis pour se connecter')
      return
    }

    if (!password) {
      radioError('Le mot de passe est requis pour se connecter')
      return
    }

    login({ playerName, password })
  }

  return (
    <form
      className="surface-panel relative z-10 w-full max-w-md animate-boot-sweep motion-reduce:animate-none space-y-4 border-amber/40 p-6 neon-amber motion-safe-neon"
      onSubmit={onSubmit}
    >
      {onBack ? <AuthBackLink onClick={onBack} /> : null}
      <h1 tabIndex={-1} className="m-0 text-center text-display tracking-[0.2em] text-amber">EONEOM</h1>
      <p className="m-0 text-center text-body text-amber-dim">
        Entrez votre nom de commandant et votre mot de passe pour rejoindre la colonie.
      </p>
      <label className="flex flex-col gap-1 text-meta text-label">
        Nom
        <input
          type="text"
          placeholder="Nom"
          value={playerName}
          onChange={event => setPlayerName(event.target.value)}
          autoComplete="username"
          className="field-input text-body normal-case tracking-normal"
        />
      </label>
      <label className="flex flex-col gap-1 text-meta text-label">
        Mot de passe
        <input
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={event => setPassword(event.target.value)}
          autoComplete="current-password"
          className="field-input text-body normal-case tracking-normal"
        />
      </label>
      <Button type="submit" className="w-full">
        Se connecter
      </Button>
      <p className="m-0 text-center text-body text-amber-dim">
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-amber underline-offset-4 hover:underline"
          onClick={onGoToSignup}
        >
          Créer un compte
        </button>
      </p>
    </form>
  )
}
