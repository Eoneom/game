import { useEffect, useSyncExternalStore } from 'react'

import { wsClient } from '#helpers/websocket'

/**
 * « Nouvelle version disponible » (slice 062 « Deploys »): the open tab compares its build id with the deployed one in
 * `/version.json` (written by the web build, never stored by caches) every 5 minutes, when the tab is shown again and
 * when the game WebSocket reconnects (a deploy restarts the server). Off in development, which has no version.json.
 */
export const BUILD_ID: string = __EONEOM_BUILD_ID__
export const VERSION_POLL_MS = 5 * 60_000
const VERSION_URL = `${import.meta.env.BASE_URL}version.json`

/** The deployed build id, or `null` when it cannot be read (offline, server restarting, no file). */
export const fetchDeployedVersion = async (): Promise<string | null> => {
  try {
    const response = await fetch(VERSION_URL, { cache: 'no-store' })
    if (!response.ok) return null
    const body = await response.json() as { id?: unknown }
    return typeof body.id === 'string' && body.id ? body.id : null
  } catch {
    return null
  }
}

interface VersionState {
  /** The newer deployed id, once seen. */
  available: string | null
  /** The id the player dismissed: a later deploy shows the notice again. */
  dismissed: string | null
}

let state: VersionState = { available: null, dismissed: null }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(listener => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const snapshot = () => state

/** Records the deployed id read from the server; a different one than this build's raises the notice. */
export const reportDeployedVersion = (deployed: string | null, current: string = BUILD_ID): void => {
  if (!deployed || deployed === current || deployed === state.available) return
  state = { ...state, available: deployed }
  emit()
}

export const dismissNewVersion = (): void => {
  if (!state.available) return
  state = { ...state, dismissed: state.available }
  emit()
}

/** The newer version to announce, or `null` (none, or dismissed). */
export const useNewVersion = (): string | null => {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot)
  return current.available && current.available !== current.dismissed ? current.available : null
}

/** Tests: forget what was seen. */
export const resetVersionCheck = (): void => {
  state = { available: null, dismissed: null }
  emit()
}

/** Runs the checks while mounted (the game shell). */
export const useVersionCheck = (enabled: boolean = !import.meta.env.DEV): void => {
  useEffect(() => {
    if (!enabled) return
    let active = true
    const check = () => {
      void fetchDeployedVersion().then(deployed => {
        if (active) reportDeployedVersion(deployed)
      })
    }
    const timer = setInterval(check, VERSION_POLL_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisibility)
    const stopReconnect = wsClient.onReconnect(check)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      stopReconnect()
    }
  }, [ enabled ])
}
