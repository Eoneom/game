import { useLocationDirectory, type LocationDirectory } from '#movement/location-label'
import { useActingOrigin, type MovementOrigin } from '#movement/navigation'
import { useOnboarding } from '#onboarding/hooks'

/**
 * What a report builder may read besides the report (slice 075 §3.1): the places the player can name, the viewer's id
 * (occupation roles) and the location the next-step links act from. Builders stay pure: tests pass a context by hand.
 */
export interface ReportContext {
  directory: LocationDirectory
  /** `null` while the onboarding answer is unknown: occupation headlines then stay neutral. */
  viewerId: string | null
  /** `null`: no send-wizard link is drawn. */
  origin: MovementOrigin | null
  now: number
}

export const EMPTY_DIRECTORY: LocationDirectory = { cities: [], outposts: [], allied_cities: [] }

export const useReportContext = (): ReportContext => {
  const directory = useLocationDirectory()
  const origin = useActingOrigin()
  const { data: onboarding } = useOnboarding()
  return {
    directory,
    viewerId: onboarding?.player.id ?? null,
    origin,
    now: Date.now(),
  }
}
