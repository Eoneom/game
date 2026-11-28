import React, { createContext, useContext, useEffect, useId } from 'react'
import { createPortal } from 'react-dom'

import { Frame } from '#ui/frame'

export interface ShellContextValue {
  /** Element the detail panel is portalled into, left of the main panel. */
  detailSlot: HTMLElement | null
  /** World pixels covered by the panels on the right: the map centres targets in the part left visible. */
  /** Width covered by the panels on the left of the world (dock side), in px. */
  occludedLeft: number
  /** A detail panel is on screen (layout and occlusion). */
  registerDetail: () => () => void
}

export const ShellContext = createContext<ShellContextValue | null>(null)

/** The game shell around the current component, `null` outside it (admin pages, tests rendering a page alone). */
export const useShell = (): ShellContextValue | null => useContext(ShellContext)

interface DetailPanelProps {
  title: string
  onClose: () => void
  children: React.ReactNode
}

/**
 * Detail panel (slice 057 §2): 420 px, framed, left of the main panel (over it below 1440 px). Rendered by the screen
 * or the world that owns the selection, portalled into the shell; inline when there is no shell.
 */
export const DetailPanel: React.FC<DetailPanelProps> = ({ title, onClose, children }) => {
  const shell = useShell()
  const titleId = useId()
  const register = shell?.registerDetail

  useEffect(() => register?.(), [ register ])

  const panel = (
    <Frame
      as="aside"
      aria-labelledby={titleId}
      className="detail-panel panel-enter flex h-full w-[26.25rem] max-w-full shrink-0 flex-col"
    >
      <header className="frame-title flex items-center justify-between gap-2 py-2 pl-4 pr-2">
        <span id={titleId} className="min-w-0 truncate">{title}</span>
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded-sm px-2 font-display text-title leading-none text-label hover:text-amber"
          aria-label="Fermer le panneau"
          onClick={onClose}
        >
          <span aria-hidden>×</span>
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
    </Frame>
  )

  if (!shell) return panel
  return shell.detailSlot ? createPortal(panel, shell.detailSlot) : null
}
