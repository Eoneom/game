import { useEffect } from 'react'
import { useMutation } from '@tanstack/react-query'
import { radioError } from '#ui/radio/store'
import { FactionCode } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { wsClient } from '#helpers/websocket'
import { useAuth } from '#auth/context'
import { registerCityWsListeners } from '#city/ws-listener'
import { registerBuildingWsListeners } from '#building/ws-listener'
import { registerTechnologyWsListeners } from '#technology/ws-listener'
import { registerTroopWsListeners } from '#troop/ws-listener'
import { registerDefenseWsListeners } from '#defense/ws-listener'
import { registerOutpostWsListeners } from '#outpost/ws-listener'
import { registerCommunicationWsListeners } from '#communication/ws-listener'
import { registerAllianceWsListeners } from '#alliance/ws-listener'
import { registerExchangeWsListeners } from '#exchange/ws-listener'
import { registerObjectiveWsListeners } from '#objective/ws-listener'
import { registerExpeditionWsListeners } from '#expedition/ws-listener'
import { registerRelicWsListeners } from '#relic/ws-listener'
import { registerWorldEventWsListeners } from '#world-event/ws-listener'
import { registerMapWsListeners } from '#map/ws-listener'
import { registerGuildWsListeners } from '#guild/ws-listener'
import { registerRouteWsListeners } from '#route/ws-listener'
import { registerTerraformWsListeners } from '#terraform/ws-listener'
import { registerOnboardingWsListeners } from '#onboarding/ws-listener'
import { registerTerritoryWsListeners } from '#territory/ws-listener'
import { registerOccupationWsListeners } from '#occupation/ws-listener'
import { clearSystemPlayerObservabilityEvents } from '#admin/system-player-observability/event-store'
import { clearSystemPlayerStatsSnapshots } from '#admin/system-player-observability/stats-store'
import { invalidateSession, isInvalidSessionError } from '#auth/session'

/** Realtime listeners are module-wide: register them once, however many times a session starts (StrictMode mounts effects twice). */
let realtimeListenersRegistered = false

const connectRealtime = (token: string): void => {
  if (!realtimeListenersRegistered) {
    realtimeListenersRegistered = true
    registerCityWsListeners()
    registerBuildingWsListeners()
    registerTechnologyWsListeners()
    registerTroopWsListeners()
    registerDefenseWsListeners()
    registerOutpostWsListeners()
    registerCommunicationWsListeners()
    registerAllianceWsListeners()
    registerExchangeWsListeners()
    registerObjectiveWsListeners()
    registerExpeditionWsListeners()
    registerRelicWsListeners()
    registerWorldEventWsListeners()
    registerMapWsListeners()
    registerGuildWsListeners()
    registerRouteWsListeners()
    registerTerraformWsListeners()
    registerOnboardingWsListeners()
    registerTerritoryWsListeners()
    registerOccupationWsListeners()
  }
  wsClient.connect(token)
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
  }, [])
}

export const useClearInvalidSession = (error: Error | null) => {
  useEffect(() => {
    if (!error || !isInvalidSessionError(error.message)) return
    invalidateSession()
  }, [error])
}
