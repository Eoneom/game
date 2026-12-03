import React, { useCallback, useEffect, useRef, useState } from 'react'
import classNames from 'classnames'

import { Frame } from '#ui/frame'
import { useDialogFocus } from '#ui/dialog-focus'
import { Screen } from '#ui/shell/screens'

/** Main panel widths (assumption 1): 640 px, « Élargir » 960 px. */
export const MAIN_PANEL_WIDTH = 640
export const MAIN_PANEL_WIDE_WIDTH = 960

const WIDE_STORAGE_KEY = 'eoneom.panel.wide'

const readWide = (): Record<string, boolean> => {
  try {
    const raw = window.localStorage.getItem(WIDE_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed as Record<string, boolean> : {}
  } catch {
    return {}
  }
}

const writeWide = (value: Record<string, boolean>): void => {
  try {
    window.localStorage.setItem(WIDE_STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Storage unavailable: the choice lasts for the session only.
  }
}

/** « Élargir » remembered per screen (`localStorage`, in `try/catch`). */
export const useWidePanels = (): [ (key: string) => boolean, (key: string) => void ] => {
  const [ wide, setWide ] = useState<Record<string, boolean>>(readWide)
  const isWide = useCallback((key: string) => Boolean(wide[key]), [ wide ])
  const toggle = useCallback((key: string) => {
    setWide(previous => {
      const next = { ...previous, [key]: !previous[key] }
      writeWide(next)
      return next
    })
  }, [])
  return [ isWide, toggle ]
}

const headerButtonClass = 'shrink-0 cursor-pointer rounded-sm border border-transparent px-2 py-0.5 font-display text-meta font-semibold normal-case tracking-normal text-label hover:border-rust/60 hover:text-amber'

interface MainPanelProps {
  screen: Screen
  wide: boolean
  onToggleWide: () => void
  onClose: () => void
  children: React.ReactNode
}

/**
 * Main panel (slice 057 §2): one screen at a time, docked to the right of the world, framed with a stencilled title,
 * « Élargir » and « × ». The body scrolls, the frame does not; screen tabs (Rapports / Courrier) sit at the top of the body.
 */
export const MainPanel: React.FC<MainPanelProps> = ({ screen, wide, onToggleWide, onClose, children }) => {
  const titleRef = useRef<HTMLSpanElement>(null)
  // Closing the panel (×, Escape) gives the focus back to the dock entry that opened it.
  useDialogFocus(titleRef)
  // A screen opened from the dock (or on load) takes the focus: the world sits before the panels in the tab order, so
  // keyboard users would otherwise tab through the map first. Focus elsewhere (HUD, a panel link) is left alone.
  useEffect(() => {
    const active = document.activeElement
    if (!active || active === document.body || active.closest('.dock')) titleRef.current?.focus({ preventScroll: true })
  }, [])

  return (
    <Frame
      as="section"
      aria-labelledby="main-panel-title"
      data-screen={screen.key}
      data-tutorial="main-panel"
      className="main-panel panel-enter flex h-full max-w-full shrink-0 flex-col"
      style={{ width: wide ? MAIN_PANEL_WIDE_WIDTH : MAIN_PANEL_WIDTH }}
    >
      <header className="frame-title flex items-center gap-3 py-2 pl-4 pr-2">
        <span ref={titleRef} tabIndex={-1} id="main-panel-title" className="min-w-0 truncate">{screen.title}</span>
        <span className="ml-auto" />
        <button type="button" className={headerButtonClass} aria-pressed={wide} onClick={onToggleWide}>
          {wide ? 'Réduire' : 'Élargir'}
        </button>
        <button
          type="button"
          className={classNames(headerButtonClass, 'text-title leading-none')}
          aria-label="Fermer le panneau"
          onClick={onClose}
        >
          <span aria-hidden>×</span>
        </button>
      </header>
      <div className="workspace @container flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
        {children}
      </div>
    </Frame>
  )
}
