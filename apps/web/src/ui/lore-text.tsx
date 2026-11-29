import React from 'react'

/**
 * Flavour text of a building, technology, troop or defense in the detail panel (slice 057 « Lore text »): the
 * meta size like other secondary text (several sentences read better small), italic, set off by a rust rule. It tells the world, not the rules.
 */
export const LoreText: React.FC<{ children?: React.ReactNode }> = ({ children }) => children ? (
  <p className="lore-text m-0 border-l-2 border-rust/70 pl-3 text-meta italic text-label">{children}</p>
) : null
