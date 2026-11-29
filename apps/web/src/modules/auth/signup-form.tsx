import React, { FormEvent, useState } from 'react'
import { radioError } from '#ui/radio/store'
import classNames from 'classnames'
import {
  FactionCode,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  playableFactionCodes,
} from '@eoneom/api-client'

import { useSignup } from '#auth/hooks'
import { FactionTranslations } from '#faction/translations'
import { Button } from '#ui/button'

interface Props {
  onGoToLogin: () => void
}

export const AuthSignupForm: React.FC<Props> = ({ onGoToLogin }) => {
  const [playerName, setPlayerName] = useState('')
  const [cityName, setCityName] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [factionCode, setFactionCode] = useState<FactionCode>(FactionCode.THE_CONFEDERATION)
  const { mutate: signup } = useSignup()

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.stopPropagation()
    event.preventDefault()

    if (!playerName) {
      radioError('Le nom est requis pour s\'inscrire')
      return
    }

    const passwordLength = [...password].length
    if (passwordLength < PASSWORD_MIN_LENGTH) {
      radioError(`Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`)
      return
    }

    if (passwordLength > PASSWORD_MAX_LENGTH) {
      radioError(`Le mot de passe ne peut pas dépasser ${PASSWORD_MAX_LENGTH} caractères`)
      return
    }

    if (password !== passwordConfirmation) {
      radioError('Les deux mots de passe ne correspondent pas')
      return
    }

    if (!cityName) {
      radioError('Le nom de la ville est requis pour s\'inscrire')
      return
    }

    if (!factionCode) {
      radioError('La faction est requise pour s\'inscrire')
      return
    }

    signup({
      playerName,
      cityName,
      factionCode,
      password,
    })
  }

  return (
    <form
      className="surface-panel relative z-10 w-full max-w-md animate-boot-sweep motion-reduce:animate-none space-y-4 border-amber/40 p-6 neon-amber motion-safe-neon"
      onSubmit={onSubmit}
    >
      <h1 className="m-0 text-center text-display tracking-[0.2em] text-amber">EONEOM</h1>
      <p className="m-0 text-center text-body text-amber-dim">
        Choisissez votre faction et fondez votre première ville.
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
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          className="field-input text-body normal-case tracking-normal"
        />
      </label>
      <label className="flex flex-col gap-1 text-meta text-label">
        Confirmer le mot de passe
        <input
          type="password"
          placeholder="Confirmer le mot de passe"
          value={passwordConfirmation}
          onChange={event => setPasswordConfirmation(event.target.value)}
          autoComplete="new-password"
          className="field-input text-body normal-case tracking-normal"
        />
      </label>
      <p className="m-0 text-meta text-amber-dim">
        {`${PASSWORD_MIN_LENGTH} caractères minimum. Aucun e-mail n'est demandé : notez-le bien, il ne pourra pas être récupéré automatiquement.`}
      </p>
      <label className="flex flex-col gap-1 text-meta text-label">
        Ville
        <input
          type="text"
          placeholder="Ville"
          value={cityName}
          onChange={event => setCityName(event.target.value)}
          autoComplete="off"
          className="field-input text-body normal-case tracking-normal"
        />
      </label>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="px-0 text-meta text-label">Faction</legend>
        {playableFactionCodes().map(code => {
          const translation = FactionTranslations[code]
          return (
            <label
              key={code}
              className={classNames(
                'flex cursor-pointer gap-2 rounded-sm border p-3 text-body normal-case tracking-normal text-amber',
                factionCode === code ? 'border-amber bg-chrome/60' : 'border-rust/50'
              )}
            >
              <input
                type="radio"
                name="faction"
                value={code}
                checked={factionCode === code}
                onChange={() => setFactionCode(code)}
                aria-labelledby={`faction-${code}-name`}
                aria-describedby={`faction-${code}-details`}
                className="mt-1 self-start"
              />
              <span className="flex flex-col gap-1">
                <span id={`faction-${code}-name`}>{translation.name}</span>
                <span id={`faction-${code}-details`} className="flex flex-col gap-1 text-meta text-amber-dim">
                  {translation.lore ? <span>{translation.lore}</span> : null}
                  {translation.playstyle ? <span className="text-terminal">{translation.playstyle}</span> : null}
                </span>
              </span>
            </label>
          )
        })}
      </fieldset>
      <Button type="submit" className="w-full">
        S'inscrire
      </Button>
      <p className="m-0 text-center text-body text-amber-dim">
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-amber underline-offset-4 hover:underline"
          onClick={onGoToLogin}
        >
          Déjà un commandant ? Se connecter
        </button>
      </p>
    </form>
  )
}
