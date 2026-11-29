import React from 'react'

/** Champignon: cap and stem drawn like the water drop (outline over a translucent body, one highlight, a ground line). */
export const IconMushroom: React.FC = () => {
  return (
    <svg
      className="game-icon game-icon--mushroom h-5 w-5 shrink-0"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {/* Stem body */}
      <path
        fill="currentColor"
        opacity="0.35"
        d="M10 11.5h4l.5 6.6a1.4 1.4 0 0 1-1.4 1.5h-2.2a1.4 1.4 0 0 1-1.4-1.5z"
      />
      {/* Stem outline */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        d="M10 11.5h4l.5 6.6a1.4 1.4 0 0 1-1.4 1.5h-2.2a1.4 1.4 0 0 1-1.4-1.5z"
      />
      {/* Cap body */}
      <path
        fill="currentColor"
        opacity="0.35"
        d="M12 3.5c-4.6 0-8.3 3-8.3 6.6 0 .9.7 1.4 1.5 1.4h13.6c.8 0 1.5-.5 1.5-1.4 0-3.6-3.7-6.6-8.3-6.6z"
      />
      {/* Cap outline */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        d="M12 3.5c-4.6 0-8.3 3-8.3 6.6 0 .9.7 1.4 1.5 1.4h13.6c.8 0 1.5-.5 1.5-1.4 0-3.6-3.7-6.6-8.3-6.6z"
      />
      {/* Highlight */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.85"
        d="M6.8 8.8a5.6 4.4 0 0 1 3.6-3"
      />
      {/* Spots */}
      <circle fill="currentColor" opacity="0.6" cx="14.6" cy="7" r="0.9" />
      <circle fill="currentColor" opacity="0.6" cx="17" cy="9.2" r="0.6" />
      {/* Ground */}
      <path
        fill="currentColor"
        opacity="0.6"
        d="M7 21h10c.3 0 .5.2.5.5s-.2.5-.5.5H7a.5.5 0 0 1 0-1z"
      />
    </svg>
  )
}
