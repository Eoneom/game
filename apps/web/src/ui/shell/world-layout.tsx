import React, { lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'

import { useLocation } from '#location/context'
import { ChatPanel } from '#communication/chat/panel'
import { FxLayer } from '#ui/fx'
import { LazyBoundary } from '#ui/lazy'
import { ResourcePanelProvider } from '#ui/header/resources/context'
import { RadioStack } from '#ui/radio/stack'
import { clearUnseen } from '#ui/shell/completion'
import { readDetail, validateDetail } from '#ui/shell/detail'
import { ShellContext, ShellContextValue } from '#ui/shell/detail-panel'
import { Dock } from '#ui/shell/dock'
import { Hud } from '#ui/shell/hud'
import { MAIN_PANEL_WIDE_WIDTH, MAIN_PANEL_WIDTH, MainPanel, useWidePanels } from '#ui/shell/panel'
import { screenOf } from '#ui/shell/screens'
import { PlayerDetail } from '#ui/shell/player-detail'
import { loadWorld, prefetchGameScreens, whenIdle } from '#ui/shell/preload'
import { useVersionCheck } from '#ui/version/check'
import { useOnboarding } from '#onboarding/hooks'
import { useMarkSeenOnScreen } from '#onboarding/dock-reveal'
import { TutorialController } from '#onboarding/tutorial/tutorial'
import { useTutorialRun } from '#onboarding/tutorial/store'

/** The world and Konva are their own chunk (slice 072 §5): the HUD, the dock and the panels show without waiting. */
const World = lazy(() => loadWorld().then(module => ({ default: module.World })))

/** Below this width the detail panel overlays the main panel (assumption 1). */
const NARROW_QUERY = '(max-width: 1439.98px)'
const DETAIL_PANEL_WIDTH = 420
/** Rail inset and gap between the panels, in px. */
const RAIL_GAP = 8

const useMediaQuery = (query: string): boolean => {
  const read = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [ matches, setMatches ] = useState(read)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const list = window.matchMedia(query)
    const onChange = () => setMatches(list.matches)
    list.addEventListener?.('change', onChange)
    return () => list.removeEventListener?.('change', onChange)
  }, [ query ])
  return matches
}

type ShellNavigate = (options: {
  to: string
  search?: (previous: Record<string, unknown>) => Record<string, unknown>
}) => void

/** Focus the world without touching the router's URL (skip link). */
const focusWorkspace = (event: React.MouseEvent<HTMLAnchorElement>) => {
  event.preventDefault()
  document.getElementById('workspace')?.focus()
}

/** Escape inside these closes them, not the panels. */
const OWN_ESCAPE = '[role="menu"], [role="dialog"], #resource-panel, #hud-locations'

/**
 * Game shell (slice 057 §1): the HUD on top, the dock on the left, the world filling the rest behind a main panel
 * (the screen of the route) and a detail panel (`detail=` param), radio messages above the collapsible chat bar. The
 * tutorial « Premiers pas » (slice 066) starts from here and makes the shell inert while it is open.
 */
export const WorldLayout: React.FC = () => {
  const pathname = useRouterState({ select: state => state.location.pathname })
  const detailParam = useRouterState({ select: state => validateDetail((state.location.search as Record<string, unknown>).detail) })
  const navigate = useNavigate() as unknown as ShellNavigate
  const { cityId, outpostId } = useLocation()
  const { data: onboarding } = useOnboarding()
  const screen = screenOf(pathname, onboarding?.player.id)
  // « Premiers pas » (slice 066): while a bubble is open the game behind is inert.
  const tutorialOpen = useTutorialRun() !== null
  const [ isWide, toggleWide ] = useWidePanels()
  const wide = screen ? isWide(screen.key) : false
  const narrow = useMediaQuery(NARROW_QUERY)
  const [ detailSlot, setDetailSlot ] = useState<HTMLElement | null>(null)
  const [ detailCount, setDetailCount ] = useState(0)
  const detail = readDetail(detailParam)
  // « Nouvelle version disponible » (slice 062): the HUD shows it once a newer build is deployed.
  useVersionCheck()

  // The other game screens load when the browser is idle (slice 072 §5); development loads modules on demand.
  const router = useRouter()
  useEffect(() => {
    if (!import.meta.env.PROD) return
    return whenIdle(() => prefetchGameScreens(router))
  }, [ router ])

  const registerDetail = useCallback(() => {
    setDetailCount(count => count + 1)
    return () => setDetailCount(count => count - 1)
  }, [])

  const mainWidth = screen ? (wide ? MAIN_PANEL_WIDE_WIDTH : MAIN_PANEL_WIDTH) + RAIL_GAP : 0
  const detailWidth = detailCount > 0 && !(narrow && screen) ? DETAIL_PANEL_WIDTH + RAIL_GAP : 0
  // Panels open from the dock side (left): the map keeps the right part of the world visible.
  const occludedLeft = mainWidth + detailWidth + (mainWidth || detailWidth ? RAIL_GAP : 0)
  const shell = useMemo<ShellContextValue>(() => ({ detailSlot, occludedLeft, registerDetail }), [ detailSlot, occludedLeft, registerDetail ])

  const location = cityId ? `/city/${cityId}` : outpostId ? `/outpost/${outpostId}` : null

  const closeDetail = useCallback(() => {
    navigate({ to: pathname, search: previous => ({ ...previous, detail: undefined }) })
  }, [ navigate, pathname ])

  /** Closing the main panel shows the bare world of the current location, at the same place. */
  const closePanel = useCallback(() => {
    navigate({ to: location ? `${location}/world/map` : '/', search: previous => ({ ...previous, detail: undefined }) })
  }, [ navigate, location ])

  // « Finished, not seen » badges reset when their panel opens (assumption 4).
  const entry = screen?.entry
  // « Nouveau » goes away when the entry's screen opens, however it was reached (slice 066 §3).
  useMarkSeenOnScreen(entry ?? null)
  useEffect(() => {
    if (entry === 'buildings' || entry === 'technologies' || entry === 'troops' || entry === 'defense') clearUnseen(entry)
  }, [ entry ])

  // Escape closes the detail panel first, then the main panel (§2); the send wizard has its own « Annuler ».
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if ((event.target as HTMLElement | null)?.closest?.(OWN_ESCAPE)) return
      if (detail) {
        if (detail.kind === 'send') return
        event.preventDefault()
        closeDetail()
      } else if (screen) {
        event.preventDefault()
        closePanel()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [ detail, screen, closeDetail, closePanel ])

  return (
    <ShellContext.Provider value={shell}>
      <ResourcePanelProvider>
        <a className="skip-link" href="#workspace" onClick={focusWorkspace} inert={tutorialOpen || undefined}>Aller au contenu</a>
        <div className="game-shell relative flex h-full flex-col overflow-hidden bg-chrome animate-boot-sweep motion-reduce:animate-none" inert={tutorialOpen || undefined}>
          <Hud />
          <div className="relative flex min-h-0 flex-1">
            <Dock active={screen?.entry ?? null} />
            <div className="flex min-w-0 flex-1 flex-col">
              <main id="workspace" tabIndex={-1} data-tutorial="world" className="world-area relative min-h-0 flex-1 overflow-hidden">
                <LazyBoundary label="Chargement de la carte…" className="map-root absolute inset-0 flex items-center justify-center">
                  <World />
                </LazyBoundary>
                <div className="panel-rail pointer-events-none absolute inset-y-2 left-2 z-20 flex max-w-[calc(100%-1rem)] items-stretch justify-start gap-2">
                  {screen ? (
                    <div className="pointer-events-auto flex min-h-0">
                      <MainPanel
                        key={screen.key}
                        screen={screen}
                        wide={wide}
                        onToggleWide={() => toggleWide(screen.key)}
                        onClose={closePanel}
                      >
                        <Outlet />
                      </MainPanel>
                    </div>
                  ) : <Outlet />}
                  {/* The detail opens next to the main panel, on its right; below 1440 px it overlays it. */}
                  <div
                    ref={setDetailSlot}
                    className="detail-slot pointer-events-auto flex min-h-0 empty:hidden max-[1439.98px]:absolute max-[1439.98px]:inset-y-0 max-[1439.98px]:left-0 max-[1439.98px]:z-10"
                  />
                </div>
                {detail?.kind === 'player' ? <PlayerDetail playerId={detail.id} onClose={closeDetail} /> : null}
                {/* Radio messages sit just right of the open panels, over the visible world. */}
                <RadioStack className="absolute bottom-3 z-30 w-[30rem]" style={{ left: occludedLeft + 12, maxWidth: `calc(100% - ${occludedLeft + 24}px)` }} />
              </main>
              <ChatPanel />
            </div>
          </div>
          <FxLayer />
        </div>
        {/* Portalled to `body`, outside the inert shell. */}
        <TutorialController />
      </ResourcePanelProvider>
    </ShellContext.Provider>
  )
}
