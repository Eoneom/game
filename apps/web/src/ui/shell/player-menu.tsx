import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import classNames from 'classnames'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'

import { useLogout } from '#auth/hooks'
import { useObservabilitySession } from '#admin/system-player-observability/hooks'
import { useListCities } from '#city/hooks'
import { useLocation } from '#location/context'
import { useOnboarding } from '#onboarding/hooks'
import { ONBOARDING_COPY } from '#onboarding/translations'
import { startTutorial } from '#onboarding/tutorial/store'
import { useDialogFocus } from '#ui/dialog-focus'
import { DockIcon } from '#ui/shell/dock-icons'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  role?: string
  tabIndex?: number
  className?: string
  'aria-current'?: 'page'
  onClick?: () => void
  children: React.ReactNode
}>

type ShellNavigate = (options: { to: string }) => void

const itemClass = 'flex w-full cursor-pointer items-center gap-2 rounded-sm border-l-2 px-3 py-1.5 text-left font-display text-body no-underline hover:no-underline'

/**
 * Player menu (slice 066 §4) at the right end of the HUD: Profil, Revoir le tutoriel, Console opérateur (admins) and
 * Se déconnecter. A menu button (`aria-haspopup="menu"`): Enter, Space or ArrowDown open on the first item, ArrowUp on
 * the last, arrows cycle, Home / End, Escape or Tab close and give the focus back to the button, a click outside closes.
 */
export const PlayerMenu: React.FC = () => {
  const { data: onboarding } = useOnboarding()
  const { data: session } = useObservabilitySession()
  const { mutate: logout } = useLogout()
  const { cityId } = useLocation()
  const { data: cities } = useListCities()
  const navigate = useNavigate() as unknown as ShellNavigate
  const pathname = useRouterState({ select: state => state.location.pathname })
  const [ open, setOpen ] = useState(false)
  const [ initial, setInitial ] = useState<'first' | 'last'>('first')
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  const player = onboarding?.player ?? null
  const profilePath = player ? `/player/${player.id}` : null
  const onProfile = profilePath !== null && pathname.replace(/\/+$/, '') === profilePath
  const name = player ? ONBOARDING_COPY.playerMenu(player.name) : ONBOARDING_COPY.playerMenuFallback

  const close = useCallback(() => {
    setOpen(false)
    buttonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [ open ])

  const openOn = (item: 'first' | 'last') => {
    setInitial(item)
    setOpen(true)
  }

  /** « Revoir le tutoriel »: the city dashboard (the first city from an outpost), then step 1; nothing sent. */
  const replay = () => {
    setOpen(false)
    const city = cityId ?? cities?.cities[0]?.id ?? null
    if (city) navigate({ to: `/city/${city}/base` })
    startTutorial('replay')
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={name}
        className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-rust/60 bg-plate px-2 text-amber-dim hover:border-amber/60 hover:text-amber"
        onClick={() => (open ? setOpen(false) : openOn('first'))}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openOn('first')
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            openOn('last')
          }
        }}
      >
        <span aria-hidden className="inline-flex h-6 w-6 items-center justify-center min-[1440px]:hidden [&_svg]:h-5 [&_svg]:w-5">
          <DockIcon entry="profile" />
        </span>
        <span aria-hidden className="max-w-[10rem] truncate font-display text-meta max-[1439.98px]:hidden">{player?.name ?? ''}</span>
        <span aria-hidden className="text-label">{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <PlayerMenuList
          id={menuId}
          initial={initial}
          onClose={close}
          returnFocusTo={() => buttonRef.current}
        >
          {profilePath ? (
            <RouterLink
              to={profilePath}
              role="menuitem"
              tabIndex={-1}
              aria-current={onProfile ? 'page' : undefined}
              className={classNames(itemClass, onProfile ? 'border-amber bg-chrome-3 text-amber' : 'border-transparent text-amber-dim hover:bg-chrome-3 hover:text-amber')}
              onClick={() => setOpen(false)}
            >
              {ONBOARDING_COPY.profile}
            </RouterLink>
          ) : null}
          <button type="button" role="menuitem" tabIndex={-1} className={classNames(itemClass, 'border-transparent text-amber-dim hover:bg-chrome-3 hover:text-amber')} onClick={replay}>
            {ONBOARDING_COPY.replay}
          </button>
          {session?.is_admin ? (
            <RouterLink
              to="/admin"
              role="menuitem"
              tabIndex={-1}
              className={classNames(itemClass, 'border-transparent text-amber-dim hover:bg-chrome-3 hover:text-amber')}
              onClick={() => setOpen(false)}
            >
              {ONBOARDING_COPY.admin}
            </RouterLink>
          ) : null}
          <div role="separator" className="my-1 h-px bg-rust/60" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={classNames(itemClass, 'border-transparent text-amber-dim hover:bg-chrome-3 hover:text-danger')}
            onClick={() => {
              setOpen(false)
              logout()
            }}
          >
            {ONBOARDING_COPY.logout}
          </button>
        </PlayerMenuList>
      ) : null}
    </div>
  )
}

interface PlayerMenuListProps {
  id: string
  initial: 'first' | 'last'
  /** Escape and Tab: closes and focuses the button. */
  onClose: () => void
  returnFocusTo: () => HTMLElement | null
  children: React.ReactNode
}

const PlayerMenuList: React.FC<PlayerMenuListProps> = ({ id, initial, onClose, returnFocusTo, children }) => {
  const ref = useRef<HTMLDivElement>(null)
  const onDialogKeyDown = useDialogFocus(ref, { onEscape: onClose, returnFocusTo })
  const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])

  useEffect(() => {
    const list = items()
    ;(initial === 'last' ? list[list.length - 1] : list[0])?.focus()
  }, [ initial ])

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const list = items()
    const index = list.indexOf(document.activeElement as HTMLElement)
    const focusAt = (position: number) => {
      event.preventDefault()
      list[(position + list.length) % list.length]?.focus()
    }
    if (event.key === 'ArrowDown') focusAt(index + 1)
    else if (event.key === 'ArrowUp') focusAt(index - 1)
    else if (event.key === 'Home') focusAt(0)
    else if (event.key === 'End') focusAt(list.length - 1)
    else if (event.key === 'Tab') {
      event.preventDefault()
      onClose()
    } else if (event.key === ' ' && document.activeElement instanceof HTMLAnchorElement) {
      event.preventDefault()
      document.activeElement.click()
    } else onDialogKeyDown(event)
  }

  // Above the HUD's own layer: drops over the dock and the panels, aligned on the right edge.
  return (
    <div
      ref={ref}
      id={id}
      role="menu"
      aria-label="Menu du joueur"
      className="frame absolute right-0 top-full z-40 mt-2 w-60 p-1.5"
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  )
}
