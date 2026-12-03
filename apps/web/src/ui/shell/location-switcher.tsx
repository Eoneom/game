import React, { useEffect, useMemo, useRef, useState } from 'react'
import classNames from 'classnames'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { Coordinates, OutpostType } from '@eoneom/api-client'

import { useLocation } from '#location/context'
import { useListCities } from '#city/hooks'
import { useListOutposts } from '#outpost/hooks'
import { useListIncomingMovements } from '#troop/hooks'
import { compareCoordinates, formatCoordinates } from '#helpers/coordinates'
import { usePosts } from '#movement/post/hooks'
import { useStartAdvance } from '#movement/post/navigation'
import { useOccupations } from '#occupation/hooks'
import { placeLabel } from '#occupation/format'

interface SwitchTarget {
  kind: 'city' | 'outpost'
  id: string
}

/**
 * Path of the same screen for another location (slice 057 §4): Bâtiments stays Bâtiments from city to city; outposts
 * only have the dashboard, Troupes and Déplacements. `null` on empire screens, which keep their path.
 */
export const switchLocationPath = (pathname: string, target: SwitchTarget): string | null => {
  const [ root, , ...rest ] = pathname.split('/').filter(Boolean)
  if (root !== 'city' && root !== 'outpost') return null
  const tail = rest.join('/')
  const base = `/${target.kind}/${target.id}`
  if (tail.startsWith('world/movement')) return `${base}/world/movement`
  if (tail.startsWith('world/map')) return `${base}/world/map`
  const troops = tail === 'troop' || tail === 'base/troop'
  if (target.kind === 'outpost') return troops ? `${base}/troop` : base
  if (troops) return `${base}/base/troop`
  if (root === 'city' && tail.startsWith('base/')) return `${base}/${tail.split('/').slice(0, 2).join('/')}`
  return base
}

type ShellNavigate = (options: {
  to: string
  search: (previous: Record<string, unknown>) => Record<string, unknown>
}) => void

interface Option extends SwitchTarget {
  label: string
  detail: string
  coordinates: Coordinates
  threatened: boolean
}

/**
 * HUD location switcher (slice 057 §4): the current city or outpost in the stencil face with its coordinates; the list
 * of every city and outpost replaces 041's « Emplacements » column. Choosing one switches location, keeps the screen
 * when it exists there, and recentres the map on it.
 */
export const LocationSwitcher: React.FC = () => {
  const { cityId, outpostId, setCity, setOutpost } = useLocation()
  const { data: citiesData } = useListCities()
  const { data: outpostsData } = useListOutposts()
  const { data: incoming = [] } = useListIncomingMovements()
  // Slice 064: reconnaissances are listed too; choosing one puts the world in « Avancer vers… » mode around it.
  const { data: posts = [] } = usePosts()
  const reconnaissances = posts.filter(post => post.kind === 'reconnaissance')
  const startAdvance = useStartAdvance()
  // Slice 070: the places the player occupies, under their own section; choosing one opens the « Occupations » tab.
  const { data: occupationList = [] } = useOccupations()
  const occupations = occupationList.filter(occupation => occupation.role === 'occupier')
  const navigate = useNavigate() as unknown as ShellNavigate
  const pathname = useRouterState({ select: state => state.location.pathname })
  const [ open, setOpen ] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)

  const options = useMemo<Option[]>(() => {
    const threatened = new Set(incoming.flatMap(movement => movement.target.id ? [ movement.target.id ] : []))
    const outposts = [ ...(outpostsData?.outposts ?? []) ]
      .sort((a, b) => compareCoordinates(a.coordinates, b.coordinates))
    return [
      ...(citiesData?.cities ?? []).map(city => ({
        kind: 'city' as const,
        id: city.id,
        label: city.name,
        detail: formatCoordinates(city.coordinates),
        coordinates: city.coordinates,
        threatened: threatened.has(city.id),
      })),
      ...outposts.map(outpost => ({
        kind: 'outpost' as const,
        id: outpost.id,
        label: `Avant-poste ${formatCoordinates(outpost.coordinates)}`,
        detail: outpost.type === OutpostType.TEMPORARY ? 'Temporaire' : 'Permanent',
        coordinates: outpost.coordinates,
        threatened: threatened.has(outpost.id),
      })),
    ]
  }, [ citiesData, outpostsData, incoming ])

  const current = options.find(option => option.id === (cityId ?? outpostId))

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [ open ])

  const choose = (option: Option) => {
    setOpen(false)
    if (option.kind === 'city') setCity(option.id)
    else setOutpost(option.id)
    const recentre = (previous: Record<string, unknown>) => ({ ...previous, x: option.coordinates.x, y: option.coordinates.y, detail: undefined })
    navigate({ to: switchLocationPath(pathname, option) ?? pathname, search: recentre })
  }

  const cityCount = citiesData ? `${citiesData.cities.length}/${citiesData.count_limit}` : ''
  const outpostCount = outpostsData ? `${outpostsData.outposts.length}/${outpostsData.count_limit}` : ''

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          setOpen(false)
          buttonRef.current?.focus()
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="hud-locations"
        aria-label={`Emplacement : ${current ? `${current.label} ${current.detail}` : 'aucun'} — changer d'emplacement`}
        className="flex min-w-[13rem] max-w-[18rem] cursor-pointer items-center gap-2 rounded-sm border border-rust/60 bg-plate px-3 py-1 text-left hover:border-amber/60"
        onClick={() => setOpen(value => !value)}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-stencil text-title uppercase leading-6 tracking-[0.08em] text-amber">{current?.label ?? '…'}</span>
          <span className="block font-mono text-caption text-label">{current ? current.detail : ''}</span>
        </span>
        <span aria-hidden className="text-label">{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <div id="hud-locations" className="frame absolute left-0 top-full z-40 mt-2 w-80 p-2">
          <p className="m-0 px-2 py-1 text-caption uppercase tracking-wider text-label">Villes {cityCount}{outpostCount ? ` · Avant-postes ${outpostCount}` : ''}</p>
          <ul className="m-0 max-h-[60vh] list-none overflow-y-auto p-0">
            {options.map(option => {
              const isCurrent = option.id === current?.id
              return (
                <li key={`${option.kind}-${option.id}`}>
                  <button
                    type="button"
                    aria-current={isCurrent ? 'true' : undefined}
                    className={classNames(
                      'flex w-full cursor-pointer items-center gap-2 rounded-sm border-l-2 px-2 py-1.5 text-left text-body',
                      isCurrent ? 'border-amber bg-chrome-3 text-amber' : 'border-transparent text-amber-dim hover:bg-chrome-3/60 hover:text-amber'
                    )}
                    onClick={() => choose(option)}
                  >
                    <span className={classNames('min-w-0 flex-1 truncate', option.kind === 'outpost' && 'font-mono')}>{option.label}</span>
                    <span className="shrink-0 font-mono text-caption text-label">{option.detail}</span>
                    {option.threatened ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-danger" title="Attaque entrante">
                        <span className="sr-only">attaque entrante</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
          {occupations.length > 0 ? (
            <>
              <p className="m-0 mt-1 px-2 py-1 text-caption uppercase tracking-wider text-label">Occupations {occupations.length}</p>
              <ul className="m-0 list-none p-0">
                {occupations.map(occupation => (
                  <li key={occupation.id}>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center gap-2 rounded-sm border-l-2 border-transparent px-2 py-1.5 text-left text-body text-amber-dim hover:bg-chrome-3/60 hover:text-amber"
                      onClick={() => {
                        setOpen(false)
                        const base = cityId ? `/city/${cityId}` : outpostId ? `/outpost/${outpostId}` : null
                        if (!base) return
                        navigate({
                          to: `${base}/world/movement`,
                          search: previous => ({ ...previous, tab: 'occupations', x: occupation.coordinates.x, y: occupation.coordinates.y, detail: undefined }),
                        })
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">{placeLabel(occupation)}</span>
                      <span className={classNames('shrink-0 font-mono text-caption', occupation.resistance >= 75 ? 'text-danger' : 'text-label')}>
                        résistance {Math.round(occupation.resistance)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {reconnaissances.length > 0 ? (
            <>
              <p className="m-0 mt-1 px-2 py-1 text-caption uppercase tracking-wider text-label">Reconnaissances {reconnaissances.length}</p>
              <ul className="m-0 list-none p-0">
                {reconnaissances.map(post => (
                  <li key={post.id}>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center gap-2 rounded-sm border-l-2 border-transparent px-2 py-1.5 text-left text-body text-amber-dim hover:bg-chrome-3/60 hover:text-amber"
                      onClick={() => {
                        setOpen(false)
                        startAdvance(post)
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">Éclaireurs {formatCoordinates(post.coordinates)}</span>
                      <span className="shrink-0 text-caption text-label">Avancer vers…</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
