import { useEffect } from 'react'
import { useMutation } from '@tanstack/react-query'
import { radioError } from '#ui/radio/store'
import { FactionCode } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { wsClient } from '#helpers/websocket'
import { useAuth } from '#auth/context'
import { clearSystemPlayerObservabilityEvents } from '#admin/system-player-observability/event-store'
import { clearSystemPlayerStatsSnapshots } from '#admin/system-player-observability/stats-store'
import { invalidateSession, isInvalidSessionError } from '#auth/session'

/**
 * The realtime listeners and their translations are game code: they load with the session, not with the landing page
 * (slice 072 §5). The socket connects once they are registered, so no event is missed.
 */
let realtimeListeners: Promise<void> | null = null

const loadRealtimeListeners = (): Promise<void> => {
  realtimeListeners ??= import('#auth/realtime')
    .then(module => module.registerRealtimeListeners())
    .catch((error: unknown) => {
      realtimeListeners = null
      throw error
    })
  return realtimeListeners
}

const connectRealtime = (token: string): void => {
  void loadRealtimeListeners()
    // A missing chunk (a tab older than the last deploy): connect anyway, « Nouvelle version disponible » offers a reload.
    .catch(() => undefined)
    .then(() => wsClient.connect(token))
}

const doLogin = async ({
  playerName,
  password,
}: {
  playerName: string
  password: string
}): Promise<string> => {
  const res = await client.player.login({
    player_name: playerName,
    password,
  })
  if (isError(res)) {
    throw new Error(res.error_code)
  }
  if (!res.data?.token) {
    throw new Error('token:not-in-response')
  }
  return res.data.token
}

const doSignup = async ({
  playerName,
  cityName,
  factionCode,
  password,
}: {
  playerName: string
  cityName: string
  factionCode: FactionCode
  password: string
}): Promise<void> => {
  const res = await client.player.signup({
    player_name: playerName,
    city_name: cityName,
    faction_code: factionCode,
    password,
  })
  if (isError(res)) {
    throw new Error(res.error_code)
  }
}

const startSession = async ({
  token,
  setToken,
}: {
  token: string
  setToken: (token: string) => void
}): Promise<void> => {
  setToken(token)
  clearSystemPlayerObservabilityEvents()
  clearSystemPlayerStatsSnapshots()
  connectRealtime(token)
}

export const useLogin = () => {
  const { setToken } = useAuth()

  return useMutation({
    mutationFn: async (credentials: { playerName: string, password: string }) => {
      return doLogin(credentials)
    },
    onSuccess: async (token) => {
      await startSession({
        token,
        setToken 
      })
    },
    onError: (err: Error) => {
      radioError(translateError(err.message))
    },
  })
}

export const useSignup = () => {
  const { setToken } = useAuth()

  return useMutation({
    mutationFn: async ({
      playerName,
      cityName,
      factionCode,
      password,
    }: {
      playerName: string
      cityName: string
      factionCode: FactionCode
      password: string
    }) => {
      await doSignup({
        playerName,
        cityName,
        factionCode,
        password,
      })
      return doLogin({
        playerName,
        password,
      })
    },
    onSuccess: async (token) => {
      await startSession({
        token,
        setToken 
      })
    },
    onError: (err: Error) => {
      radioError(translateError(err.message))
    },
  })
}

export const useLogout = () => {
  const { token } = useAuth()

  return useMutation({
    mutationFn: async () => {
      if (!token) return
      const res = await client.player.logout(token)
      if (isError(res)) {
        throw new Error(res.error_code)
      }
    },
    onSuccess: () => {
      invalidateSession()
    },
    onError: (err: Error) => {
      if (isInvalidSessionError(err.message)) {
        invalidateSession()
        return
      }
      radioError(translateError(err.message))
    },
  })
}

export const useInitStoredToken = () => {
  const { token } = useAuth()

  useEffect(() => {
    if (!token) return
    connectRealtime(token)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once at mount, for a stored session; a login connects the socket itself.
  }, [])
}

export const useClearInvalidSession = (error: Error | null) => {
  useEffect(() => {
    if (!error || !isInvalidSessionError(error.message)) return
    invalidateSession()
  }, [ error ])
}
