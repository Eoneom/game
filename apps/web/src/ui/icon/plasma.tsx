import React from 'react'

/** Plasma: a containment ring on its pedestal, drawn like the water drop (outline over a translucent body, one highlight, a base). */
export const IconPlasma: React.FC = () => {
  return (
    <svg
      className="game-icon game-icon--plasma h-5 w-5 shrink-0"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {/* Ring body */}
      <ellipse fill="currentColor" opacity="0.35" cx="12" cy="10" rx="7.6" ry="5.6" />
      {/* Ring outline */}
      <ellipse fill="none" stroke="currentColor" strokeWidth="1.6" cx="12" cy="10" rx="7.6" ry="5.6" />
      {/* Plasma core */}
      <circle fill="currentColor" opacity="0.9" cx="12" cy="10" r="2.3" />
      {/* Highlight */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.85"
        d="M6.9 8.6a5.9 3.9 0 0 1 3.5-2.4"
      />
      {/* Neck */}
      <path fill="none" stroke="currentColor" strokeWidth="1.6" d="M12 15.6v3.2" />
      {/* Base */}
      <path
        fill="currentColor"
        opacity="0.6"
        d="M8 19h8c.6 0 1 .4 1 1v.5c0 .6-.4 1-1 1H8c-.6 0-1-.4-1-1V20c0-.6.4-1 1-1z"
      />
    </svg>
  )
}
