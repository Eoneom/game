/// <reference types="node" />
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))

import { RadioStack } from '#ui/radio/stack'
import { pushRadio, resetRadio } from '#ui/radio/store'

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

const sources = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name)
  if (entry.isDirectory()) return sources(full)
  return /\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name) ? [ full ] : []
})

describe('radio stack (slice 057)', () => {
  afterEach(() => {
    act(() => resetRadio())
    navigate.mockReset()
  })

  it('shows the channel label and the text, and opens the related item on click', () => {
    render(<RadioStack />)
    act(() => {
      pushRadio({ channel: 'rapport', text: 'Nouveau rapport de bataille — Victoire', action: 'Voir le rapport', link: { to: '/inbox/report', search: { detail: 'report:r1' } } })
    })
    const item = screen.getByRole('listitem')
    expect(item).toHaveAttribute('data-channel', 'rapport')
    expect(within(item).getByText('RAPPORT')).toBeInTheDocument()

    fireEvent.click(within(item).getByRole('button', { name: /Nouveau rapport de bataille/ }))
    expect(navigate).toHaveBeenCalledWith({ to: '/inbox/report', search: { detail: 'report:r1' } })
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('dismisses a message with its « × »', () => {
    render(<RadioStack />)
    act(() => {
      pushRadio({ channel: 'alerte', text: 'Attaque entrante !' })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le message ALERTE' }))
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('replaces every toast: no source imports react-toastify any more', () => {
    const offenders = sources(SRC_DIR).filter(file => fs.readFileSync(file, 'utf8').includes('react-toastify'))
    expect(offenders.map(file => path.relative(SRC_DIR, file))).toEqual([])
  })
})
