import React, { useEffect, useRef, useState } from 'react'

import { AuthLanding } from '#auth/landing'
import { AuthLoginForm } from '#auth/login-form'
import { AuthScreen } from '#auth/screen'
import { AuthSignupForm } from '#auth/signup-form'

type AuthView = 'landing' | 'login' | 'signup'

/** `#inscription` and `#connexion` open a form directly (slice 069); any other address shows the landing page. */
const VIEW_HASH: Record<AuthView, string> = { landing: '', signup: '#inscription', login: '#connexion' }

const viewFromHash = (hash: string): AuthView =>
  hash === VIEW_HASH.signup ? 'signup' : hash === VIEW_HASH.login ? 'login' : 'landing'

/** Keeps the address in step with the view, without a history entry and keeping the router's history state. */
const writeHash = (view: AuthView): void => {
  const { pathname, search, hash } = window.location
  if (hash === VIEW_HASH[view]) return
  window.history.replaceState(window.history.state, '', `${pathname}${search}${VIEW_HASH[view]}`)
}

interface Props {
  /** The visitor opened the login or signup form: the game can start loading (slice 072 §5). */
  onLoginIntent?: () => void
}

export const AuthUnauthenticated: React.FC<Props> = ({ onLoginIntent }) => {
  const [ view, setView ] = useState<AuthView>(() => viewFromHash(window.location.hash))
  const scrollRef = useRef<HTMLDivElement>(null)
  /** False until the visitor changes view: the first render keeps the browser's own focus and scroll. */
  const changed = useRef(false)

  useEffect(() => {
    const onHashChange = () => {
      changed.current = true
      setView(viewFromHash(window.location.hash))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (view !== 'landing') onLoginIntent?.()
  }, [ view, onLoginIntent ])

  // A new view starts at its top, with the focus on its heading, so keyboard and screen reader users land on it.
  useEffect(() => {
    if (!changed.current) return
    const screen = scrollRef.current
    if (!screen) return
    screen.scrollTop = 0
    screen.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }, [ view ])

  const go = (next: AuthView) => {
    changed.current = true
    writeHash(next)
    setView(next)
  }

  return (
    <AuthScreen layout={view === 'landing' ? 'page' : 'centred'} scrollRef={scrollRef}>
      {view === 'landing' ? <AuthLanding onSignup={() => go('signup')} onLogin={() => go('login')} /> : null}
      {view === 'login' ? <AuthLoginForm onGoToSignup={() => go('signup')} onBack={() => go('landing')} /> : null}
      {view === 'signup' ? <AuthSignupForm onGoToLogin={() => go('login')} onBack={() => go('landing')} /> : null}
    </AuthScreen>
  )
}
