import React from 'react'

/** Plastique: a recycled bottle, drawn like the water drop (outline over a translucent body, one highlight). */
export const IconPlastic: React.FC = () => {
  return (
    <svg
      className="game-icon game-icon--plastic h-5 w-5 shrink-0"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {/* Bottle body */}
      <path
        fill="currentColor"
        opacity="0.35"
        d="M10.2 5h3.6v1.6c0 .6.3 1.1.8 1.5l.9.7c.6.5 1 1.2 1 2V19a2.5 2.5 0 0 1-2.5 2.5h-4A2.5 2.5 0 0 1 7.5 19v-8.2c0-.8.4-1.5 1-2l.9-.7c.5-.4.8-.9.8-1.5z"
      />
      {/* Bottle outline */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        d="M10.2 5h3.6v1.6c0 .6.3 1.1.8 1.5l.9.7c.6.5 1 1.2 1 2V19a2.5 2.5 0 0 1-2.5 2.5h-4A2.5 2.5 0 0 1 7.5 19v-8.2c0-.8.4-1.5 1-2l.9-.7c.5-.4.8-.9.8-1.5z"
      />
      {/* Highlight */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.85"
        d="M9.8 11.4v6.2"
      />
      {/* Cap */}
      <path
        fill="currentColor"
        opacity="0.6"
        d="M10 2.4h4c.3 0 .5.2.5.5v1.2c0 .3-.2.5-.5.5h-4a.5.5 0 0 1-.5-.5V2.9c0-.3.2-.5.5-.5z"
      />
    </svg>
  )
}
