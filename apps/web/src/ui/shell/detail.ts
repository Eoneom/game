import { useCallback } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { Coordinates, MovementAction, WORLD_SIZE } from '@eoneom/api-client'

/**
 * Detail panel selection (slice 057): one `detail=<kind>:<id>` search param that combines with any main panel and
 * survives a reload. Map kinds (`cell`, `movement`, `incoming`, `send`, `targets`) are drawn by the world; the others
 * by the screen of the main panel, or by the shell for `player`.
 */
const DETAIL_KINDS = [
  'building',
  'technology',
  'troop',
  'defense',
  'report',
  'mail',
  'movement',
  'incoming',
  'cell',
  'send',
  'targets',
  'player',
  // Slice 061: a resource route (`<id>`), the new-route form (`new`, `new:<kind>:<id>`) or an edit (`edit:<id>`).
  'route',
  // Slice 068: a foreign movement in view on the map (« Intercepter »).
  'sighting',
] as const
type DetailKind = typeof DETAIL_KINDS[number]

interface DetailRef {
  kind: DetailKind
  /** Everything after the first `:` (`120:88` for a cell); empty for `targets`. */
  id: string
}

const ID_PATTERN = /^[\w:.-]{1,80}$/

/** Route `validateSearch`: a well-formed `kind:id` (or `targets`), else `undefined`. */
export const validateDetail = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const ref = readDetail(value)
  return ref ? formatDetail(ref.kind, ref.id) : undefined
}

export const readDetail = (value: string | undefined | null): DetailRef | null => {
  if (!value) return null
  const separator = value.indexOf(':')
  const kind = (separator < 0 ? value : value.slice(0, separator)) as DetailKind
  const id = separator < 0 ? '' : value.slice(separator + 1)
  if (!(DETAIL_KINDS as readonly string[]).includes(kind)) return null
  if (kind === 'targets') return { kind, id: '' }
  if (!ID_PATTERN.test(id)) return null
  if (kind === 'cell' && !parseCellId(id)) return null
  if (kind === 'send' && !parseSendId(id)) return null
  return { kind, id }
}

export const formatDetail = (kind: DetailKind, id = ''): string => (kind === 'targets' || !id ? kind : `${kind}:${id}`)

/** The id of `detail` when it is of `kind`, else `null`. */
export const detailIdOf = (detail: string | undefined | null, kind: DetailKind): string | null => {
  const ref = readDetail(detail)
  return ref?.kind === kind ? ref.id : null
}

const toCoordinate = (value: string | undefined): number | null => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= WORLD_SIZE ? parsed : null
}

export const cellDetailId = ({ x, y }: Coordinates): string => `${x}:${y}`

export const parseCellId = (id: string): Coordinates | null => {
  const [ x, y, ...rest ] = id.split(':')
  const cx = toCoordinate(x)
  const cy = toCoordinate(y)
  return cx !== null && cy !== null && rest.length === 0 ? { x: cx, y: cy } : null
}

/** Send wizard opened from the map: destination and optional action, `120:88:attack`. */
export const sendDetailId = ({ x, y }: Coordinates, action?: MovementAction): string =>
  action ? `${x}:${y}:${action}` : `${x}:${y}`

export const parseSendId = (id: string): { destination: Coordinates, action?: MovementAction } | null => {
  const [ x, y, action, ...rest ] = id.split(':')
  const cx = toCoordinate(x)
  const cy = toCoordinate(y)
  if (cx === null || cy === null || rest.length > 0) return null
  if (action !== undefined && !(Object.values(MovementAction) as string[]).includes(action)) return null
  return { destination: { x: cx, y: cy }, action: action as MovementAction | undefined }
}

type ShellNavigate = (options: {
  to: string
  search: (previous: Record<string, unknown>) => Record<string, unknown>
  replace?: boolean
}) => void

/**
 * Open, replace or close the detail panel on the current path. Opening when none is open adds a history entry, so
 * Back closes the detail first; switching to another item replaces it.
 */
export const useDetail = () => {
  const navigate = useNavigate() as unknown as ShellNavigate
  const pathname = useRouterState({ select: state => state.location.pathname })
  const detail = useRouterState({ select: state => validateDetail((state.location.search as Record<string, unknown>).detail) })

  const open = useCallback((kind: DetailKind, id?: string) => {
    const next = formatDetail(kind, id)
    if (next === detail) return
    navigate({ to: pathname, search: previous => ({ ...previous, detail: next }), replace: Boolean(detail) })
  }, [ navigate, pathname, detail ])

  const close = useCallback(() => {
    if (!detail) return
    navigate({ to: pathname, search: previous => ({ ...previous, detail: undefined }) })
  }, [ navigate, pathname, detail ])

  return { detail: readDetail(detail), open, close }
}
