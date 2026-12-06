import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AppEvent } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (payload: unknown) => void>(), burstOnDock: vi.fn() }))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#ui/shell/completion', () => ({ burstOnDock: mocks.burstOnDock }))

import { queryClient } from '#helpers/query-client'
import { registerRelicWsListeners } from '#relic/ws-listener'
import { reportKeys } from '#communication/report/hooks'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

const radio = () => renderHook(() => useRadioMessages()).result.current
const emit = (event: AppEvent, payload: unknown = {}) => mocks.handlers.get(event)?.(payload)
const relicsTab = { to: '/journal', search: { tab: 'relics' } }

describe('relic websocket listeners (slice 050)', () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const invalidated = () => invalidate.mock.calls.map(([ filters ]) => filters?.queryKey)

  beforeAll(() => registerRelicWsListeners())

  afterEach(() => {
    resetRadio()
    invalidate.mockClear()
    mocks.burstOnDock.mockReset()
  })

  it('announces an acquisition, refreshes the relic views and bursts on the Journal icon', () => {
    emit(AppEvent.RelicAcquired, { copy_id: 'copy-1', via: 'excavation' })

    expect(radio()[0]).toMatchObject({ id: 'relic-acquired-copy-1', channel: 'info', text: 'Vos troupes ont exhumé une relique.', link: relicsTab })
    expect(mocks.burstOnDock).toHaveBeenCalledWith('journal')
    expect(invalidated()).toEqual(expect.arrayContaining([ [ 'relic' ], [ 'world', 'sites' ], reportKeys.unreadCount ]))
  })

  it('alerts on a loss', () => {
    emit(AppEvent.RelicLost, { copy_id: 'copy-2', reason: 'stolen' })

    expect(radio()[0]).toMatchObject({ channel: 'alerte', text: 'Une de vos reliques a été volée.', link: relicsTab })
  })

  it.each([ AppEvent.RelicEffectStarted, AppEvent.RelicEffectEnded, AppEvent.RelicAwakened ])('silently refreshes the relic views on %s', event => {
    emit(event)

    expect(radio()).toHaveLength(0)
    expect(invalidated()).toContainEqual([ 'relic' ])
  })

  it('refreshes the reports when a rebuild finishes', () => {
    emit(AppEvent.RelicRebuildFinished, { city_id: 'c1' })

    expect(radio()).toHaveLength(0)
    expect(invalidated()).toEqual(expect.arrayContaining([ [ 'relic' ], reportKeys.unreadCount ]))
  })

  it('announces a finished study on « CHANTIER »', () => {
    emit(AppEvent.RelicStudyFinished, { city_id: 'c1' })

    expect(radio()[0]).toMatchObject({ channel: 'chantier', text: 'Une étude du Reliquaire est terminée.', link: relicsTab })
  })

  it('broadcasts the world effect line on « MONDE »', () => {
    emit(AppEvent.RelicWorldEffect, { relic_code: 'any', message: 'Un grondement sourd traverse les ruines.' })

    expect(radio()[0]).toMatchObject({ channel: 'monde', text: 'Un grondement sourd traverse les ruines.' })
    expect(invalidated()).toEqual([ [ 'world', 'sites' ] ])
  })
})
