import { describe, expect, it } from 'vitest'
import { bannerLine, bannerPriority, effectLines, formatClockCountdown, formatCountdown } from '#world-event/translations'
import { worldEventView } from '#world-event/fixtures'
import { canDismiss, bannerEvents } from '#ui/world-event-banner'
import { caravanCargo, caravanCargoMaximums, caravanRevenue } from '#world-event/caravan'
import { updatedToastText, waveToastText, tierToastText, resetTierToasts } from '#world-event/ws-listener'
import { worldEventHoverLine } from '#world-event/map'

const HOUR = 3_600_000

describe('world events (slice 053) — copy', () => {
  it('formats countdowns', () => {
    expect(formatCountdown(46 * HOUR)).toBe('1 j 22 h')
    expect(formatCountdown(5 * HOUR + 10 * 60_000)).toBe('5 h 10')
    expect(formatCountdown(12 * 60_000)).toBe('12 min')
    expect(formatClockCountdown(HOUR + 12 * 60_000 + 40_000)).toBe('1:12:40')
  })

  it('writes one banner line per kind with its tone', () => {
    expect(bannerLine(worldEventView({ kind: 'horde', code: 'ash_night', status: 'announced', starts_at: 46 * HOUR }), 0))
      .toEqual({ text: 'Nuit des cendres dans 1 j 22 h — préparez vos défenses', tone: 'warning' })
    expect(bannerLine(worldEventView({
      kind: 'horde',
      code: 'ash_night',
      horde: { wave: 2, wave_count: 6, next_wave_at: HOUR + 12 * 60_000 + 40_000, destroyed_ratio: 0.63, tier: 2 },
    }), 0)).toEqual({ text: 'Nuit des cendres — vague 3/6 dans 1:12:40 · Repoussées 63 % (Argent)', tone: 'danger' })
    expect(bannerLine(worldEventView(), 0, true).text).toBe('Tempête radioactive sur (42, 57) — encore 5 h 10 · vos emplacements sont touchés')
    expect(bannerLine(worldEventView({
      kind: 'opportunity',
      code: 'merchant_caravan',
      region: null,
      point: { x: 48, y: 51 },
      ends_at: 7 * HOUR + 2 * 60_000,
      caravan: { resource: 'plastic' as never, price: 15, remaining_lots: 100, total_lots: 100, player_remaining_lots: 10 },
    }), 0).text).toBe('Caravane marchande en (48, 51) : achète le plastique 15 eau/lot — 7 h 02')
    expect(bannerLine(worldEventView({ kind: 'story', code: 'story_gaze', story: { title: 'Ce qui regarde en retour', body: '…' } }), 0).text)
      .toBe('Chroniques : Ce qui regarde en retour')
  })

  it('puts an active horde first, never lets it be hidden, and hides dismissed events', () => {
    const horde = worldEventView({ id: 'h', kind: 'horde', code: 'ash_night' })
    const storm = worldEventView({ id: 's' })
    const story = worldEventView({ id: 't', kind: 'story', code: 'story_gaze' })
    expect(bannerPriority(horde)).toBeLessThan(bannerPriority(story))
    expect(bannerEvents([ storm, story, horde ], []).map(event => event.id)).toEqual([ 'h', 't', 's' ])
    expect(canDismiss(horde)).toBe(false)
    expect(bannerEvents([ storm, horde ], [ 'h:active', 's:active' ]).map(event => event.id)).toEqual([ 'h' ])
  })

  it('lists the effects of a region and its hover line', () => {
    expect(effectLines(worldEventView())).toEqual([
      'Production des villes et avant-postes de la région −30 %',
      'Déplacements depuis ou vers la région +25 % de durée',
    ])
    expect(worldEventHoverLine(worldEventView(), 0)).toBe('Tempête radioactive — Production des villes et avant-postes de la région −30 % — encore 5 h 10')
  })

  it('keeps a caravan cargo to whole lots of the demanded resource within the player share', () => {
    const caravan = { resource: 'plastic' as never, price: 15, remaining_lots: 50, player_remaining_lots: 10 }
    expect(caravanCargo({ cargo: { plastic: 1550, mushroom: 300, plasma: 4, water: 20 }, caravan }))
      .toEqual({ plastic: 1000, mushroom: 0, plasma: 0, water: 0 })
    expect(caravanCargoMaximums({ max: { plastic: 2500, mushroom: 900, plasma: 9, water: 9 }, caravan }))
      .toEqual({ plastic: 1000, mushroom: 0, plasma: 0, water: 0 })
    expect(caravanRevenue({ cargo: { plastic: 700, mushroom: 0, plasma: 0, water: 0 }, caravan })).toBe(105)
  })

  it('writes the toasts', () => {
    resetTierToasts()
    expect(updatedToastText({ world_event_id: 'e', kind: 'opportunity', code: 'merchant_caravan', status: 'announced' })).toBe('Nouvel événement : Caravane marchande')
    expect(updatedToastText({ world_event_id: 'e', kind: 'opportunity', code: 'merchant_caravan', status: 'finished' })).toBeNull()
    expect(waveToastText({ world_event_id: 'e', wave: 3, wave_count: 6, arrive_from: 0, arrive_to: 0 })).toBe('Nuit des cendres : vague 3/6 en approche')
    expect(tierToastText({ world_event_id: 'e', destroyed_ratio: 0.61, tier: 2 })).toBe('Palier Argent atteint : 61 % des hordes repoussées')
    expect(tierToastText({ world_event_id: 'e', destroyed_ratio: 0.62, tier: 2 })).toBeNull()
  })
})
