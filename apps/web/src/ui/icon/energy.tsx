import React from 'react'

/** Énergie: a bolt drawn like the water drop (outline over a translucent body, one highlight). */
export const IconEnergy: React.FC = () => {
  return (
    <svg
      className="game-icon game-icon--energy h-5 w-5 shrink-0"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {/* Bolt body */}
      <path
        fill="currentColor"
        opacity="0.35"
        d="M13.4 2.8 5.8 13.4h5.4l-1.6 7.8 8.6-11.3h-5.4l.6-7.1z"
      />
      {/* Bolt outline */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        d="M13.4 2.8 5.8 13.4h5.4l-1.6 7.8 8.6-11.3h-5.4l.6-7.1z"
      />
      {/* Highlight */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.85"
        d="M11.4 7.2 8.8 11"
      />
    </svg>
  )
}
