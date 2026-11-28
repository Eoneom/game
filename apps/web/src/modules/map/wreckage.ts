import { useQuery } from '@tanstack/react-query'
import { Coordinates, WorldWreckageKnowledge } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { useAuth } from '#auth/context'
import { formatReportAge } from '#map/overlays'

/** Battle wreckage the viewer knows of (slice 048), keyed `x:y`. Invalidated by `troop/ws-listener.ts`. */
export const wreckageKey = [ 'world', 'wreckage' ] as const

const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS

export type Wreckage = WorldWreckageKnowledge['wreckage']

const keyOf = ({ x, y }: Coordinates): string => `${x}:${y}`

export const useWorldWreckage = () => {
  const { token } = useAuth()
  return useQuery({
    queryKey: wreckageKey,
    queryFn: async () => {
      if (!token) throw new Error('no token')
      const res = await client.world.getWreckage(token)
      if (isError(res)) throw new Error(res.error_code)
      if (!res.data) throw new Error('no data')
      return res.data
    },
    select: (data): Map<string, WorldWreckageKnowledge> => new Map(data.cells.map(cell => [ keyOf(cell), cell ])),
    enabled: !!token,
    staleTime: MINUTE_MS,
  })
}

export const wreckageAt = (
  wreckage: Map<string, WorldWreckageKnowledge> | undefined,
  coordinates: Coordinates | null | undefined
): WorldWreckageKnowledge | undefined => coordinates ? wreckage?.get(keyOf(coordinates)) : undefined

/** Solid marker: seen less than 24 h ago, or visible event wreckage (live); faded otherwise. */
export const isWreckageFresh = (entry: WorldWreckageKnowledge, now: number): boolean =>
  entry.visible || entry.seen_at === null || now - entry.seen_at < DAY_MS

const WRECKAGE_SOURCE_LABELS: Record<NonNullable<WorldWreckageKnowledge['source']>, string> = {
  battle: 'bataille',
  spy: 'espionnage',
  exploration: 'exploration',
  collect: 'récupération',
}

const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/** « 27 500 » with the French narrow no-break space. */
export const formatAmount = (value: number): string => integer.format(value)

/** « ▣ 27 500 ◍ 18 750 ✦ 0 »: every resource, zeros included. */
export const formatWreckageAmounts = (wreckage: Wreckage): string =>
  `▣ ${formatAmount(wreckage.plastic)} ◍ ${formatAmount(wreckage.mushroom)} ✦ ${formatAmount(wreckage.plasma)}`

/** « ▣ 10 000 ✦ 600 »: non-zero resources only. */
export const formatWreckageNonZero = (wreckage: Wreckage): string => [
  wreckage.plastic > 0 ? `▣ ${formatAmount(wreckage.plastic)}` : null,
  wreckage.mushroom > 0 ? `◍ ${formatAmount(wreckage.mushroom)}` : null,
  wreckage.plasma > 0 ? `✦ ${formatAmount(wreckage.plasma)}` : null,
].filter(Boolean).join(' ')

export const wreckageTotal = (wreckage: Wreckage): number => wreckage.plastic + wreckage.mushroom + wreckage.plasma

export const isWreckageEmpty = (wreckage: Wreckage | undefined): boolean => !wreckage || wreckageTotal(wreckage) <= 0

/** Drawer line: « vues il y a 3 h · par espionnage », or « en ce moment » for visible event wreckage. */
export const wreckageSeenLine = (entry: WorldWreckageKnowledge, now: number): string => {
  if (entry.visible || entry.seen_at === null || entry.source === null) return 'en ce moment'
  return `vues il y a ${formatReportAge(entry.seen_at, now)} · par ${WRECKAGE_SOURCE_LABELS[entry.source]}`
}

/** Hover card line: « Épaves connues (vues il y a 3 h) » or « Épaves visibles ». */
export const wreckageHoverLine = (entry: WorldWreckageKnowledge, now: number): string => {
  if (entry.visible || entry.seen_at === null) return 'Épaves visibles'
  return `Épaves connues (vues il y a ${formatReportAge(entry.seen_at, now)})`
}
