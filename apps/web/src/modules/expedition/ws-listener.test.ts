import { describe, expect, it } from 'vitest'

import { fragmentToastText, pendingToastText } from '#expedition/ws-listener'

describe('expedition toasts (slice 049)', () => {
  it('names the site and its coordinates, or the fragment', () => {
    expect(pendingToastText({ site_event_id: 'e1', site_name: 'Bunker effondré', coordinates: { x: 42, y: 57 }, expires_at: 0 }))
      .toBe('Vos troupes attendent vos ordres — Bunker effondré (42, 57)')
    expect(fragmentToastText({ fragment_id: 'frag.before.4', arc: 'before', title: 'Inventaire du niveau −2' }))
      .toBe('Nouveau fragment : “Inventaire du niveau −2”')
  })
})
