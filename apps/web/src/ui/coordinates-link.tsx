import React, { useCallback } from 'react'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import classNames from 'classnames'
import type { Coordinates } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { useShell } from '#ui/shell/detail-panel'
import { cellDetailId, formatDetail, readDetail } from '#ui/shell/detail'

type Search = Record<string, unknown>

interface ShowOnMapOptions {
  /** Centre and select the cell, keep the open detail. */
  centreOnly?: boolean
}

/** Detail panels that are forms: their state would be lost, so a coordinates link only centres the map there. */
const isFormDetail = (detail: unknown): boolean => {
  const ref = readDetail(typeof detail === 'string' ? detail : undefined)
  if (!ref) return false
  if (ref.kind === 'send') return true
  return ref.kind === 'route' && (ref.id === 'new' || ref.id.startsWith('new:') || ref.id.startsWith('edit:'))
}

/**
 * Search update of a coordinates link (slice 067 §1.2): the world's `x`, `y` (the map centres, selects and pulses the
 * cell, 044 « External focus ») and `detail=cell:x:y`, unless `centreOnly` or the open detail is a form.
 */
export const coordinatesSearch = (coordinates: Coordinates, options: ShowOnMapOptions = {}) => (previous: Search): Search => {
  const keep = options.centreOnly || isFormDetail(previous.detail)
  return {
    ...previous,
    x: coordinates.x,
    y: coordinates.y,
    ...(keep ? {} : { detail: formatDetail('cell', cellDetailId(coordinates)) }),
  }
}

type ShellNavigate = (options: { to: string, search: (previous: Search) => Search }) => void

/** For buttons that are not links: same rule as `CoordinatesLink`, pushes a history entry (Back returns). */
export const useShowOnMap = () => {
  const navigate = useNavigate() as unknown as ShellNavigate
  const pathname = useRouterState({ select: state => state.location.pathname })
  return useCallback((coordinates: Coordinates, options?: ShowOnMapOptions) => {
    navigate({ to: pathname, search: coordinatesSearch(coordinates, options) })
  }, [ navigate, pathname ])
}

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  search: (previous: Search) => Search
  className?: string
  title?: string
  'aria-label'?: string
  onClick?: React.MouseEventHandler<HTMLAnchorElement>
  onKeyDown?: React.KeyboardEventHandler<HTMLAnchorElement>
  children: React.ReactNode
}>

interface Props extends ShowOnMapOptions {
  coordinates: Coordinates
  /** Custom text (« Voir sur la carte »); « (x, y) » by default. */
  children?: React.ReactNode
  className?: string
}

/** The link must not also trigger a clickable row around it (report list, movement table…). */
const stop = (event: React.SyntheticEvent) => event.stopPropagation()
const stopEnter = (event: React.KeyboardEvent) => {
  if (event.key === 'Enter') event.stopPropagation()
}

const ShellCoordinatesLink: React.FC<Props> = ({ coordinates, centreOnly, children, className }) => {
  const pathname = useRouterState({ select: state => state.location.pathname })
  const text = formatCoordinates(coordinates)
  const name = `Voir ${text} sur la carte`
  return (
    <RouterLink
      to={pathname}
      search={coordinatesSearch(coordinates, { centreOnly })}
      title={name}
      // With custom text the visible words are the name (voice control); the coordinates stay in the tooltip.
      aria-label={children === undefined ? name : undefined}
      onClick={stop}
      onKeyDown={stopEnter}
      className={classNames(
        'coordinates-link rounded-sm text-amber hover:underline focus-visible:underline',
        children === undefined && 'font-mono tabular-nums whitespace-nowrap',
        className
      )}
    >
      {children ?? text}
    </RouterLink>
  )
}

/**
 * « (x, y) » that centres the world on the cell and opens its cell detail (slice 067), on the current path. Outside the
 * game shell (operator console, isolated tests) it is plain text.
 */
export const CoordinatesLink: React.FC<Props> = (props) => {
  const shell = useShell()
  if (shell) return <ShellCoordinatesLink {...props} />
  return (
    <span className={classNames(props.children === undefined && 'font-mono tabular-nums whitespace-nowrap', props.className)}>
      {props.children ?? formatCoordinates(props.coordinates)}
    </span>
  )
}
