import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppEvent } from '@eoneom/api-client'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  journal: undefined as { visible: boolean } | undefined,
  pushRadio: vi.fn(),
  announceJournal: vi.fn(),
}))

vi.mock('#helpers/websocket', () => ({ wsClient: { on: (event: string, handler: (payload: unknown) => void) => mocks.handlers.set(event, handler) } }))
vi.mock('#helpers/query-client', () => ({ queryClient: { invalidateQueries: vi.fn(), getQueryData: () => mocks.journal } }))
vi.mock('#ui/radio/store', () => ({ pushRadio: mocks.pushRadio }))
vi.mock('#ui/shell/completion', () => ({ burstOnDock: vi.fn() }))
vi.mock('#journal/appearance', () => ({ announceJournal: mocks.announceJournal }))
vi.mock('#expedition/hooks', () => ({ expeditionKeys: { journal: [ 'journal' ], sites: [ 'world', 'sites' ], pending: [ 'expedition', 'pending' ] } }))
vi.mock('#troop/hooks', () => ({ troopKeys: { movements: [ 'movements' ] } }))
vi.mock('#communication/report/hooks', () => ({ reportKeys: { unreadCount: [ 'reports' ] } }))
vi.mock('#map/hooks', () => ({ mapKeys: { exploration: [ 'exploration' ] } }))

import { fragmentToastText, isFirstFragment, pendingToastText, registerExpeditionWsListeners } from '#expedition/ws-listener'

describe('expedition toasts (slice 049)', () => {
  beforeEach(() => {
    mocks.handlers.clear()
    mocks.pushRadio.mockReset()
    mocks.announceJournal.mockReset()
    registerExpeditionWsListeners()
  })

  it('names the site and its coordinates, or the fragment', () => {
    expect(pendingToastText({ site_event_id: 'e1', site_name: 'Bunker effondré', coordinates: { x: 42, y: 57 }, expires_at: 0 }))
      .toBe('Vos troupes attendent vos ordres — Bunker effondré (42, 57)')
    expect(fragmentToastText({ fragment_id: 'frag.before.4', arc: 'before', title: 'Inventaire du niveau −2' }))
      .toBe('Nouveau fragment : “Inventaire du niveau −2”')
  })

  it('treats a fragment as the first only while the cached Journal is hidden (slice 059)', () => {
    expect(isFirstFragment({ visible: false })).toBe(true)
    expect(isFirstFragment({ visible: true })).toBe(false)
    // Not loaded yet: the usual « Nouveau fragment » message.
    expect(isFirstFragment(undefined)).toBe(false)
  })

  it('announces the Journal on the first fragment, then « Nouveau fragment » for the next ones (slice 059)', () => {
    const added = mocks.handlers.get(AppEvent.JournalFragmentAdded)
    mocks.journal = { visible: false }
    added?.({ fragment_id: 'frag.before.4', arc: 'before', title: 'Inventaire du niveau −2' })
    expect(mocks.announceJournal).toHaveBeenCalledTimes(1)
    expect(mocks.pushRadio).not.toHaveBeenCalled()

    mocks.journal = { visible: true }
    added?.({ fragment_id: 'frag.before.5', arc: 'before', title: 'Lettre à Mila' })
    expect(mocks.announceJournal).toHaveBeenCalledTimes(1)
    expect(mocks.pushRadio).toHaveBeenCalledWith(expect.objectContaining({
      channel: 'monde',
      text: 'Nouveau fragment : “Lettre à Mila”',
      link: { to: '/journal', search: { fragment: 'frag.before.5' } },
    }))
  })
})
