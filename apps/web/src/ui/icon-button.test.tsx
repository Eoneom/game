import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { IconButton } from '#ui/icon-button'

describe('IconButton (slice 067)', () => {
  it('uses its label as the accessible name and the tooltip', () => {
    const onClick = vi.fn()
    render(<IconButton label="Zoom avant" className="x" onClick={onClick}>+</IconButton>)
    const button = screen.getByRole('button', { name: 'Zoom avant' })
    expect(button).toHaveAttribute('title', 'Zoom avant')
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveClass('x')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalled()
  })
})
