import React, { useState } from 'react'

import { BugReportForm } from '#communication/bug-report/form'

const BugIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    <path d="M9 7.5a3 3 0 0 1 6 0" strokeLinecap="round" />
    <rect x="7" y="8" width="10" height="11" rx="5" />
    <path d="M12 11v8M7 12H3.5M20.5 12H17M7.5 16.5 4 18.5M16.5 16.5l3.5 2M7.5 9 4.5 6.5M16.5 9l3-2.5" strokeLinecap="round" />
  </svg>
)

/** HUD button « Signaler un bug » (slice 063 §1): always visible while logged in; opens the report form. */
export const BugReportButton: React.FC = () => {
  const [ open, setOpen ] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Signaler un bug"
        title="Signaler un bug"
        aria-haspopup="dialog"
        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-rust/60 bg-plate text-amber-dim transition hover:border-amber/60 hover:text-amber"
      >
        <BugIcon />
      </button>
      {open && <BugReportForm onClose={() => setOpen(false)} />}
    </>
  )
}
