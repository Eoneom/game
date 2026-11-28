import React from 'react'
import classNames from 'classnames'

interface FrameProps extends React.HTMLAttributes<HTMLElement> {
  /** Landmark element: panels are `section` / `aside`, the dock buttons sit in a `div`. */
  as?: 'section' | 'aside' | 'div' | 'header' | 'nav'
  /** Brighter edge and brackets (the active dock entry). */
  lit?: boolean
  children: React.ReactNode
}

/**
 * Salvaged metal frame (slice 057 §6): worn plate, thin rust edge, riveted corner brackets. The CSS fallback of the
 * planned 9-slice art; `frame` in `index.css`.
 */
export const Frame: React.FC<FrameProps> = ({ as: Element = 'div', lit = false, className, children, ...rest }) => (
  <Element className={classNames('frame', lit && 'frame--lit', className)} {...rest}>
    {children}
  </Element>
)
