import React from 'react'

type Props = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'> & {
  /** Accessible name and visible tooltip at once (slice 067 §3.5). */
  label: string
}

/** A button whose face is a glyph or an icon: its `label` is both the `aria-label` and the `title` tooltip. */
export const IconButton: React.FC<Props> = ({ label, type = 'button', children, ...rest }) => (
  <button type={type} aria-label={label} title={label} {...rest}>
    {children}
  </button>
)
