import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const radio = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }))
vi.mock('#ui/radio/store', () => ({ radioInfo: radio.info, radioError: radio.error }))

import { CopyCoordinatesButton } from '#ui/copy-coordinates'

describe('CopyCoordinatesButton (slice 067)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('copies « (x, y) » and says so on the radio', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<CopyCoordinatesButton coordinates={{ x: 12, y: 34 }} />)
    const button = screen.getByRole('button', { name: 'Copier les coordonnées' })
    expect(button).toHaveAttribute('title', 'Copier les coordonnées')
    fireEvent.click(button)
    expect(writeText).toHaveBeenCalledWith('(12, 34)')
    await waitFor(() => expect(radio.info).toHaveBeenCalledWith('Coordonnées copiées.'))
  })
})
