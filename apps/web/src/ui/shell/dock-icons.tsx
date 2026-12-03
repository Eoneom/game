import React from 'react'

import { DockEntryKey } from '#ui/shell/screens'

/**
 * Dock pictograms (slice 057 §5): 24-unit stroked glyphs drawn at 28 px, in the colour of the entry. Inline SVG until
 * the 047 pipeline draws the icon set (follow-up).
 */
const PATHS: Record<DockEntryKey | 'profile' | 'admin' | 'logout', React.ReactNode> = {
  city: (
    <>
      <path d="M3 21V10l5-3v14M8 21V5l6-2v18M14 21V9l7 3v9" />
      <path d="M2 21h20M10.5 8h1M10.5 12h1M10.5 16h1M17 14h1M17 17h1" />
    </>
  ),
  buildings: (
    <>
      <path d="M4 21V9M4 9h13l-4-5H4M9 9v4" />
      <path d="M2 21h11M9 13l-1.5 2.5h3Z" />
      <rect x="14" y="14" width="7" height="7" />
    </>
  ),
  technologies: (
    <>
      <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
      <path d="M7.5 15h9" />
    </>
  ),
  troops: (
    <>
      <path d="M4 13a8 8 0 0 1 16 0v2H4z" />
      <path d="M2 15h20M12 5v4M8 19l-1 2M16 19l1 2M9 15v4h6v-4" />
    </>
  ),
  defense: (
    <>
      <path d="M4 21V8h3V5h3v3h4V5h3v3h3v13z" />
      <path d="M10 21v-5a2 2 0 0 1 4 0v5" />
    </>
  ),
  movements: (
    <>
      <path d="M4 18c3 0 3-8 7-8s3 6 7 6" strokeDasharray="2.5 2.5" />
      <circle cx="4" cy="18" r="2" />
      <path d="M17 12.5 20.5 16 17 19.5" />
    </>
  ),
  objectives: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  events: (
    <>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 9.5v5M12 17v.5" />
    </>
  ),
  reports: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <path d="m3 7 9 6 9-6" />
    </>
  ),
  journal: (
    <>
      <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
      <path d="M5 17a3 3 0 0 1 3-3h11M9 8h6" />
    </>
  ),
  alliance: (
    <>
      <circle cx="8" cy="8" r="3" />
      <circle cx="16.5" cy="9" r="2.5" />
      <path d="M2.5 20a5.5 5.5 0 0 1 11 0M13 15a4.5 4.5 0 0 1 8.5 3" />
    </>
  ),
  guilds: (
    <>
      <path d="M3 9h12v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" />
      <path d="M15 10h3a2 2 0 0 1 0 4h-2M7 16v3M11 16v3M4 21h10" />
    </>
  ),
  ranking: (
    <>
      <path d="M9 21V9h6v12M3 21v-7h6M15 21v-9h6v9" />
      <path d="M2 21h20M12 3l.9 1.8 2 .3-1.45 1.4.35 2L12 7.6l-1.8.9.35-2L9.1 5.1l2-.3z" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  exchange: (
    <>
      <path d="M4 8h14l-3-3M20 16H6l3 3" />
      <circle cx="12" cy="12" r="1.5" />
    </>
  ),
  admin: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H5v16h5" />
      <path d="M14 8l4 4-4 4M18 12H9" />
    </>
  ),
}

export const DockIcon: React.FC<{ entry: DockEntryKey | 'profile' | 'admin' | 'logout' }> = ({ entry }) => (
  <svg
    viewBox="0 0 24 24"
    width="28"
    height="28"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {PATHS[entry]}
  </svg>
)
