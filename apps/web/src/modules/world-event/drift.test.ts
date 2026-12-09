import { describe, expect, it } from 'vitest'

import { worldEventView } from '#world-event/fixtures'
import { driftLine, eventCoverWindow, formatApproxTime, formatWindow, seedableEventAt, settlementWindows, weatherChips } from '#world-event/drift'
import { clearingNoticeText, coverageRadioText } from '#world-event/ws-listener'

const HOUR = 3_600_000
const MINUTE = 60_000
const NOW = new Date(2026, 11, 3, 12, 0).getTime()

/** Eastwards along y = 100 from (90, 100) at 4 cells per hour for 6 h. */
const drifting = (overrides: Parameters<typeof worldEventView>[0] = {}) => worldEventView({
  starts_at: NOW - HOUR,
  ends_at: NOW + 5 * HOUR,
  region: { center: { x: 90, y: 100 }, radius: 6, drift: { heading: 90, cells_per_hour: 4 }, current_center: { x: 94, y: 100 } },
  ...overrides,
})

describe('drifting clouds on the web (slice 071)', () => {
  it('words the heading, the speed and approximate moments', () => {
    expect(driftLine(drifting())).toBe('Se déplace vers l\'est · 4 cases/h')
    expect(driftLine(worldEventView())).toBeNull()
    expect(driftLine(drifting({ region: { center: { x: 1, y: 1 }, radius: 6, drift: { heading: 45, cells_per_hour: 2.5 }, current_center: { x: 1, y: 1 } } })))
      .toBe('Se déplace vers le nord-est · 2,5 cases/h')
    expect(formatApproxTime(new Date(2026, 11, 3, 16, 40).getTime(), NOW)).toBe('vers 16:40')
    expect(formatApproxTime(new Date(2026, 11, 4, 1, 5).getTime(), NOW)).toBe('demain vers 01:05')
    expect(formatWindow({ from: new Date(2026, 11, 3, 14, 20).getTime(), to: new Date(2026, 11, 3, 19, 5).getTime() }, NOW)).toBe('de 14:20 à 19:05')
  })

  it('shows the dashboard chips while covered, when approaching within 2 h, and none otherwise', () => {
    const storm = drifting()
    // (94, 100) is under the storm now: production chip with the time until it leaves.
    const covered = weatherChips([ storm ], { x: 94, y: 100 }, NOW)
    expect(covered).toHaveLength(1)
    expect(covered[0]).toMatchObject({ covered: true, code: 'radioactive_storm' })
    expect(covered[0].text).toMatch(/^Tempête −30 % · encore (\d+ h \d\d|\d+ min)$/)
    // (102, 100) is reached within 2 h: « Tempête dans … »; (116, 100) later: nothing yet.
    const soon = weatherChips([ storm ], { x: 102, y: 100 }, NOW)
    expect(soon).toHaveLength(1)
    expect(soon[0]).toMatchObject({ covered: false })
    expect(soon[0].text).toMatch(/^Tempête dans \d+ (h \d\d|min)$/)
    expect(weatherChips([ storm ], { x: 116, y: 100 }, NOW)).toEqual([])
    expect(weatherChips([ storm ], { x: 94, y: 140 }, NOW)).toEqual([])
    const mist = drifting({ code: 'mist' })
    expect(weatherChips([ mist ], { x: 94, y: 100 }, NOW)[0].text).toMatch(/^Brume · encore /)
    expect(weatherChips([ mist ], { x: 102, y: 100 }, NOW)[0].text).toMatch(/^Brume dans /)
    // A static storm covers until its end.
    expect(weatherChips([ worldEventView({ starts_at: NOW - HOUR, ends_at: NOW + 2 * HOUR + 10 * MINUTE }) ], { x: 42, y: 57 }, NOW)[0].text)
      .toBe('Tempête −30 % · encore 2 h 10')
  })

  it('chips of slice 076: the Coupole\'s multiplier, a Trouée, the Embellies, and when to offer « Ensemencer »', () => {
    const still = { starts_at: NOW - HOUR, ends_at: NOW + 2 * HOUR + 10 * MINUTE }
    const [ storm ] = weatherChips([ worldEventView(still) ], { x: 42, y: 57 }, NOW, { stormMultiplier: 0.78 })
    expect(storm).toMatchObject({ text: 'Tempête −22 % · encore 2 h 10', tone: 'harmful', seedable: true })
    const trouee = weatherChips([ worldEventView({
      ...still,
      clearings: [ { id: 'k', center: { x: 42, y: 56 }, radius: 1, starts_at: NOW - MINUTE, ends_at: new Date(2026, 11, 3, 13, 30).getTime(), player_name: 'Joueur', alliance_tag: null, mine: true } ],
    }) ], { x: 42, y: 57 }, NOW)
    expect(trouee).toEqual([ expect.objectContaining({ text: 'Trouée · jusqu\'à 13:30', tone: 'clearing', seedable: false }) ])
    const rain = weatherChips([ worldEventView({ ...still, code: 'fertile_rain' }) ], { x: 42, y: 57 }, NOW)
    expect(rain).toEqual([ expect.objectContaining({ text: 'Pluie fertile · champignons +40 % · encore 2 h 10', tone: 'favourable', seedable: false }) ])
    expect(weatherChips([ worldEventView({ ...still, code: 'tailwind' }) ], { x: 42, y: 57 }, NOW)[0].text).toBe('Vent porteur · déplacements −20 % · encore 2 h 10')
    expect(weatherChips([ drifting({ code: 'clear_sky' }) ], { x: 102, y: 100 }, NOW)[0].text).toMatch(/^Ciel dégagé dans /)
    // A storm two hours away is announced but not yet seedable (1 h lead).
    const ahead = weatherChips([ drifting() ], { x: 102, y: 100 }, NOW)[0]
    const window_from = Number(ahead.text.match(/dans (\d+) h/)?.[1] ?? 0)
    expect(ahead.seedable).toBe(window_from < 1)
  })

  it('finds the storm or mist the cell menu may seed: covering now or within the hour, outside a Trouée', () => {
    const storm = drifting()
    expect(seedableEventAt([ storm ], { x: 94, y: 100 }, NOW)?.id).toBe(storm.id)
    expect(seedableEventAt([ drifting({ code: 'fertile_rain' }) ], { x: 94, y: 100 }, NOW)).toBeUndefined()
    expect(seedableEventAt([ storm ], { x: 116, y: 100 }, NOW)).toBeUndefined()
    const open = drifting({ clearings: [ { id: 'k', center: { x: 94, y: 100 }, radius: 1, starts_at: NOW - MINUTE, ends_at: NOW + HOUR, player_name: 'Joueur', alliance_tag: null, mine: true } ] })
    expect(seedableEventAt([ open ], { x: 94, y: 100 }, NOW)).toBeUndefined()
    // The front edge reaches (101, 100) within the hour at 4 cells per hour.
    const edge = seedableEventAt([ storm ], { x: 101, y: 100 }, NOW)
    const window = eventCoverWindow(storm, { x: 101, y: 100 })!
    expect(Boolean(edge)).toBe(window.from - NOW <= HOUR)
  })

  it('lists the viewer\'s settlements on the track in order of arrival', () => {
    const windows = settlementWindows(drifting(), [
      { name: 'Levant', coordinates: { x: 110, y: 100 } },
      { name: 'Couchant', coordinates: { x: 96, y: 100 } },
      { name: 'Loin', coordinates: { x: 96, y: 160 } },
    ], NOW)
    expect(windows.map(entry => entry.name)).toEqual([ 'Couchant', 'Levant' ])
    expect(windows[0].window.from).toBeLessThan(windows[1].window.from)
  })

  it('writes the « MONDE » radio lines of a cloud reaching or leaving a settlement', () => {
    const base = { world_event_id: 'e', location: { kind: 'city' as const, id: 'c', name: 'Aube' }, coordinates: { x: 12, y: 40 } }
    expect(coverageRadioText({ ...base, code: 'radioactive_storm', change: 'reached' })).toBe('La tempête radioactive atteint Aube (12, 40) : production −30 %.')
    expect(coverageRadioText({ ...base, code: 'radioactive_storm', change: 'left' })).toBe('La tempête radioactive quitte Aube (12, 40).')
    expect(coverageRadioText({ ...base, code: 'mist', change: 'reached' })).toBe('La brume recouvre Aube (12, 40).')
    expect(coverageRadioText({ ...base, location: { kind: 'outpost', id: 'o', name: null }, code: 'mist', change: 'left' })).toBe('La brume se lève sur Avant-poste (12, 40).')
  })

  it('writes the slice 076 lines: Coupole, Trouée, Embellies and the Ensemencement notices', () => {
    const base = { world_event_id: 'e', location: { kind: 'city' as const, id: 'c', name: 'Aube' }, coordinates: { x: 12, y: 40 } }
    const outpost = { ...base, location: { kind: 'outpost' as const, id: 'o', name: null } }
    const now = new Date(2026, 11, 9, 12, 0).getTime()
    const until = new Date(2026, 11, 9, 16, 40).getTime()
    expect(coverageRadioText({ ...base, code: 'radioactive_storm', change: 'reached', production_multiplier: 0.78 }))
      .toBe('La tempête radioactive atteint Aube (12, 40) : production −22 % (Coupole antiradiations).')
    expect(coverageRadioText({ ...base, code: 'radioactive_storm', change: 'reached', production_multiplier: 0.78, clearing_until: until }, now))
      .toBe('La tempête radioactive atteint Aube (12, 40), mais la trouée tient jusqu\'à 16:40.')
    expect(coverageRadioText({ ...base, code: 'fertile_rain', change: 'reached' })).toBe('La pluie fertile atteint Aube (12, 40) : champignons +40 %, eau pure +20 %.')
    expect(coverageRadioText({ ...outpost, code: 'fertile_rain', change: 'reached' })).toBe('La pluie fertile atteint Avant-poste (12, 40) : champignons +40 %.')
    expect(coverageRadioText({ ...base, code: 'fertile_rain', change: 'left' })).toBe('La pluie fertile quitte Aube (12, 40).')
    expect(coverageRadioText({ ...base, code: 'clear_sky', change: 'reached' })).toBe('Le ciel se dégage au-dessus de Aube (12, 40) : plasma +40 %, énergie solaire +50 %.')
    expect(coverageRadioText({ ...base, code: 'clear_sky', change: 'left' })).toBe('Les nuages se referment sur Aube (12, 40).')
    expect(coverageRadioText({ ...outpost, code: 'clear_sky', change: 'reached' })).toBeNull()
    expect(coverageRadioText({ ...base, code: 'tailwind', change: 'reached' })).toBe('Un vent porteur souffle sur Aube (12, 40) : déplacements −20 %, plastique +25 %.')
    expect(coverageRadioText({ ...base, code: 'tailwind', change: 'left' })).toBe('Le vent porteur retombe sur Aube (12, 40).')

    const notice = { world_event_id: 'e', code: 'radioactive_storm', target: { kind: 'city' as const, id: 'c', name: 'Aube', coordinates: { x: 12, y: 40 } }, ends_at: until }
    expect(clearingNoticeText({ ...notice, change: 'opened', by_player_name: null }, now)).toBe('Ensemencement réussi : trouée au-dessus de Aube (12, 40) jusqu\'à 16:40.')
    expect(clearingNoticeText({ ...notice, change: 'opened', by_player_name: 'Joueur' }, now)).toBe('Joueur a ouvert une trouée au-dessus de Aube (12, 40) jusqu\'à 16:40.')
    expect(clearingNoticeText({ ...notice, change: 'closed', by_player_name: null }, now)).toBe('La trouée se referme : la tempête retombe sur Aube (12, 40).')
    expect(clearingNoticeText({ ...notice, code: 'mist', change: 'closed', by_player_name: null }, now)).toBe('La trouée se referme : la brume retombe sur Aube (12, 40).')
  })
})
