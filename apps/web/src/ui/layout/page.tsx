import React from 'react'

import { DetailPanel, useShell } from '#ui/shell/detail-panel'
import { useDetail } from '#ui/shell/detail'

interface ShellDetail {
  /** Title of the detail panel (« Bâtiment », « Rapport »…). */
  title: string
  /** A selection is in the `detail=` param; without it the detail panel stays closed (no empty placeholder). */
  open: boolean
  /** « × » of the detail panel; removes `detail=` by default. */
  onClose?: () => void
}

interface Props {
  children: React.ReactNode
  details?: React.ReactNode
  /**
   * In the game shell (slice 057), `details` open in the detail panel next to the main panel when `open`. Without it,
   * `details` stack under the list (the send wizard's recap).
   */
  detail?: ShellDetail
}

const ShellLayoutPage: React.FC<Props> = ({ details, detail, children }) => {
  const { close } = useDetail()
  const showDetails = details !== undefined && details !== null
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <section className="workspace-list min-h-0 flex-1">{children}</section>
      {showDetails && !detail ? <aside className="action-panel surface-panel p-3">{details}</aside> : null}
      {showDetails && detail?.open ? <DetailPanel title={detail.title} onClose={detail.onClose ?? close}>{details}</DetailPanel> : null}
    </div>
  )
}

/**
 * List + details page: on `xl` the details panel is a fixed 28 rem column (slice 043); stacked below. Inside the game
 * shell the list fills the main panel and the details move to the detail panel (slice 057).
 */
export const LayoutPage: React.FC<Props> = ({ details, detail, children }) => {
  const shell = useShell()
  if (shell) return <ShellLayoutPage details={details} detail={detail}>{children}</ShellLayoutPage>

  const showDetails = details !== undefined && details !== null

  return (
    <div
      className={
        showDetails
          ? 'grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 xl:grid-cols-[minmax(0,1fr)_28rem] xl:grid-rows-1'
          : 'flex min-h-0 flex-1 flex-col'
      }
    >
      <section className="workspace-list min-h-0 flex-1 overflow-auto rounded-sm border border-rust/50 bg-chrome/40 p-2">
        {children}
      </section>
      {showDetails && (
        <aside className="action-panel surface-panel min-h-0 overflow-auto border-amber/30 p-3 shadow-[inset_0_0_24px_rgba(62,57,50,0.08)]">
          {details}
        </aside>
      )}
    </div>
  )
}
