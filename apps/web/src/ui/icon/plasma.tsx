import React from 'react'

/** Plasma: an atom, drawn like the water drop (a translucent glow, outlined orbits, one highlight). */
export const IconPlasma: React.FC = () => {
  return (
    <svg
      className="game-icon game-icon--plasma h-5 w-5 shrink-0"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {/* Glow */}
      <circle fill="currentColor" opacity="0.35" cx="12" cy="12" r="5.2" />
      {/* Orbits */}
      <g fill="none" stroke="currentColor" strokeWidth="1.4">
        <ellipse cx="12" cy="12" rx="9.8" ry="4" transform="rotate(35 12 12)" />
        <ellipse cx="12" cy="12" rx="9.8" ry="4" transform="rotate(-35 12 12)" />
      </g>
      {/* Nucleus */}
      <circle fill="currentColor" opacity="0.9" cx="12" cy="12" r="2.6" />
      {/* Highlight */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.85"
        d="M8.3 10.6a4 4 0 0 1 2.1-2.4"
      />
      {/* Electrons */}
      <circle fill="currentColor" cx="17.8" cy="18.5" r="1.3" />
      <circle fill="currentColor" cx="6.2" cy="5.5" r="1.3" />
    </svg>
  )
}
