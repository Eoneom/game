import React from 'react'
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DockEntryCode, OnboardingDataResponse } from '@eoneom/api-client'

const state = vi.hoisted(() => ({
  burstOnDock: vi.fn(),
  mutate: vi.fn(),
  onboarding: { data: undefined as OnboardingDataResponse | undefined },
}))

vi.mock('#ui/shell/completion', () => ({ burstOnDock: state.burstOnDock }))
vi.mock('#onboarding/hooks', () => ({
  useOnboarding: () => state.onboarding,
  useMarkDockSeen: () => ({ mutate: state.mutate }),
}))

import { dockEntryPath, dockVisibility, resetDockAppearance, useDockAppearance, useMarkSeenOnScreen } from '#onboarding/dock-reveal'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const answer = (entries: DockEntryCode[], unseen: DockEntryCode[] = [], player = 'me'): OnboardingDataResponse => ({
  player: { id: player, name: 'Rivet' },
  tutorial: { state: 'completed', closed_at: 1, closed_step: 6 },
  dock: entries.map(entry => ({ entry, revealed_at: 1, seen: !unseen.includes(entry) })),
})

const BASE: DockEntryCode[] = [ 'city', 'buildings', 'objectives' ]
const CITY = { cityId: 'c1', outpostId: null }

let messages: ReturnType<typeof useRadioMessages> = []
const Appearance: React.FC<{ data?: OnboardingDataResponse }> = ({ data }) => {
  useDockAppearance(data, CITY)
  messages = useRadioMessages()
  return null
}

const Seen: React.FC<{ entry: DockEntryCode | null }> = ({ entry }) => {
  useMarkSeenOnScreen(entry)
  return null
}

describe('dock reveal (slice 066)', () => {
  beforeEach(() => {
    resetDockAppearance()
    resetRadio()
    state.burstOnDock.mockReset()
    state.mutate = vi.fn()
    state.onboarding = { data: undefined }
    messages = []
  })

  it('shows the revealed entries with their tag; the always-entries while loading; everything untagged on an error', () => {
    const revealed = dockVisibility({ data: answer([ ...BASE, 'technologies' ], [ 'technologies' ]), isError: false })
    expect(revealed.shows('technologies')).toBe(true)
    expect(revealed.isNew('technologies')).toBe(true)
    expect(revealed.isNew('buildings')).toBe(false)
    expect(revealed.shows('defense')).toBe(false)

    const loading = dockVisibility({ isError: false })
    expect([ 'city', 'buildings', 'objectives', 'technologies' ].map(entry => loading.shows(entry as DockEntryCode))).toEqual([ true, true, true, false ])

    const failed = dockVisibility({ isError: true })
    expect(failed.shows('exchange')).toBe(true)
    expect(failed.isNew('exchange')).toBe(false)
  })

  it('maps each entry to its page from a city or an outpost', () => {
    expect(dockEntryPath('defense', CITY)).toBe('/city/c1/base/defense')
    expect(dockEntryPath('exchange', CITY)).toBe('/exchange')
    expect(dockEntryPath('troops', { cityId: null, outpostId: 'o1' })).toBe('/outpost/o1/troop')
    expect(dockEntryPath('buildings', { cityId: null, outpostId: 'o1' })).toBeNull()
  })

  it('stays quiet on the first answer, then bursts and radios « Nouvel accès » with « Ouvrir » once per new entry', () => {
    const { rerender } = render(<Appearance data={answer([ ...BASE, 'technologies' ], [ 'technologies' ])} />)
    expect(state.burstOnDock).not.toHaveBeenCalled()
    expect(messages).toEqual([])

    rerender(<Appearance data={answer([ ...BASE, 'technologies', 'defense' ], [ 'technologies', 'defense' ])} />)
    expect(state.burstOnDock).toHaveBeenCalledTimes(1)
    expect(state.burstOnDock).toHaveBeenCalledWith('defense')
    expect(messages).toEqual([
      expect.objectContaining({
        id: 'dock-revealed-defense',
        channel: 'info',
        text: 'Nouvel accès dans le dock : Défense.',
        action: 'Ouvrir',
        link: { to: '/city/c1/base/defense' },
      }),
    ])

    rerender(<Appearance data={answer([ ...BASE, 'technologies', 'defense' ], [ 'technologies' ])} />)
    expect(state.burstOnDock).toHaveBeenCalledTimes(1)
    expect(messages).toHaveLength(1)
  })

  it('leaves the Journal message to slice 059: a burst, no INFO message', () => {
    const { rerender } = render(<Appearance data={answer(BASE)} />)
    rerender(<Appearance data={answer([ ...BASE, 'journal' ], [ 'journal' ])} />)
    expect(state.burstOnDock).toHaveBeenCalledWith('journal')
    expect(messages).toEqual([])
  })

  it('starts quiet again for another player', () => {
    const { rerender } = render(<Appearance data={answer(BASE)} />)
    rerender(<Appearance data={answer([ ...BASE, 'troops' ], [], 'other')} />)
    expect(state.burstOnDock).not.toHaveBeenCalled()
    expect(messages).toEqual([])
  })

  it('marks an unseen entry seen once when its screen opens, never a seen or unrevealed one', () => {
    state.onboarding = { data: answer([ ...BASE, 'technologies' ], [ 'technologies' ]) }
    const { rerender } = render(<Seen entry="technologies" />)
    rerender(<Seen entry="technologies" />)
    rerender(<Seen entry="buildings" />)
    rerender(<Seen entry="defense" />)
    rerender(<Seen entry={null} />)
    rerender(<Seen entry="technologies" />)
    expect(state.mutate).toHaveBeenCalledTimes(1)
    expect(state.mutate).toHaveBeenCalledWith('technologies')
  })
})
