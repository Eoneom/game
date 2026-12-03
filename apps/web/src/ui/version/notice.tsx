import React from 'react'

import { dismissNewVersion, useNewVersion } from '#ui/version/check'
import { IconButton } from '#ui/icon-button'

/** Reloads the page (a seam for tests). */
const reloadPage = (): void => window.location.reload()

/**
 * « Nouvelle version disponible » in the HUD (slice 062 « Deploys »): stays until the player reloads or dismisses it;
 * it blocks nothing. A later deploy shows it again.
 */
export const VersionNotice: React.FC<{ onReload?: () => void }> = ({ onReload = reloadPage }) => {
  const available = useNewVersion()
  if (!available) return null
  return (
    <div
      role="status"
      className="version-notice inline-flex shrink-0 items-center gap-2 rounded-sm border border-amber/70 bg-plate px-2 py-1 text-caption text-amber"
    >
      <span>Nouvelle version disponible</span>
      <button
        type="button"
        onClick={onReload}
        className="cursor-pointer rounded-sm border border-amber bg-amber/15 px-2 py-0.5 text-caption font-semibold uppercase tracking-wide text-amber hover:bg-amber/30"
      >
        Recharger
      </button>
      <IconButton
        label="Ignorer la nouvelle version"
        onClick={dismissNewVersion}
        className="cursor-pointer border-0 bg-transparent px-1 text-meta leading-none text-label hover:text-amber"
      >
        ×
      </IconButton>
    </div>
  )
}
