import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CONFIRM_TIMEOUT_MS, ConfirmButton } from '#ui/confirm-button'

describe('ConfirmButton (slice 067)', () => {
  afterEach(() => vi.useRealTimers())

  it('asks « Confirmer ? » in place, with « Non » and the consequence, before acting', () => {
    const onConfirm = vi.fn()
    render(<ConfirmButton onConfirm={onConfirm} consequence="Vous récupérez 50 % du coût.">Annuler</ConfirmButton>)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onConfirm).not.toHaveBeenCalled()
    const confirm = screen.getByRole('button', { name: 'Confirmer ?' })
    expect(confirm).toHaveFocus()
    expect(confirm).toHaveAccessibleDescription('Vous récupérez 50 % du coût.')
    expect(screen.getByRole('button', { name: 'Non' })).toBeInTheDocument()
    fireEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeInTheDocument()
  })

  it('goes back with « Non », Escape or after 5 s, focus on the first button', () => {
    vi.useFakeTimers()
    const onConfirm = vi.fn()
    render(<ConfirmButton onConfirm={onConfirm}>Exclure</ConfirmButton>)
    fireEvent.click(screen.getByRole('button', { name: 'Exclure' }))
    fireEvent.click(screen.getByRole('button', { name: 'Non' }))
    expect(screen.getByRole('button', { name: 'Exclure' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Exclure' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Confirmer ?' }), { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Exclure' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Exclure' }))
    act(() => { vi.advanceTimersByTime(CONFIRM_TIMEOUT_MS) })
    expect(screen.queryByRole('button', { name: 'Confirmer ?' })).toBeNull()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('keeps Escape from reaching the shell', () => {
    const onDocument = vi.fn()
    document.addEventListener('keydown', onDocument)
    render(<ConfirmButton onConfirm={vi.fn()}>Quitter</ConfirmButton>)
    fireEvent.click(screen.getByRole('button', { name: 'Quitter' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Confirmer ?' }), { key: 'Escape' })
    expect(onDocument).not.toHaveBeenCalled()
    document.removeEventListener('keydown', onDocument)
  })
})
