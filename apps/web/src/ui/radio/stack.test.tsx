/// <reference types="node" />
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', () => ({
  Link: () => null,
  useNavigate: () => navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) => select({ location: { pathname: '/city/c1/world/map' } }),
}))

import { RadioStack } from '#ui/radio/stack'
import { disableRadioExtra, pushRadio, resetRadio } from '#ui/radio/store'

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

  it('runs the extra action with « Voir sur la carte » centring the map, then shows it disabled (slice 065)', async () => {
    const run = vi.fn(async ({ showOnMap }: { showOnMap: (coordinates: { x: number, y: number }) => void }) => showOnMap({ x: 12, y: 7 }))
    render(<RadioStack />)
    act(() => {
      pushRadio({ id: 'territory-passage-r1', channel: 'alerte', text: 'Passage hostile sur votre territoire : Bob — Attaque, 14:02', action: 'Lire', extra: { label: 'Voir sur la carte', run } })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Voir sur la carte' }))
    await act(async () => {})
    expect(run).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledTimes(1)
    const call = navigate.mock.calls[0][0] as { to: string, search: (previous: Record<string, unknown>) => Record<string, unknown> }
    expect(call.to).toBe('/city/c1/world/map')
    expect(call.search({ detail: 'report:r1' })).toEqual({ detail: 'report:r1', x: 12, y: 7 })
    // The message stays: « Voir sur la carte » is not the row's click.
    expect(screen.getByRole('listitem')).toBeInTheDocument()

    act(() => disableRadioExtra('territory-passage-r1', 'Ce mouvement a quitté votre territoire'))
    expect(screen.getByRole('button', { name: 'Ce mouvement a quitté votre territoire' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Voir sur la carte' })).not.toBeInTheDocument()
  })

  it('replaces every toast: no source imports react-toastify any more', () => {
    const offenders = sources(SRC_DIR).filter(file => fs.readFileSync(file, 'utf8').includes('react-toastify'))
    expect(offenders.map(file => path.relative(SRC_DIR, file))).toEqual([])
  })
})
