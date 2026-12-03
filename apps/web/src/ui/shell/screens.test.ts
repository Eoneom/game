import { describe, expect, it } from 'vitest'

import { screenOf } from '#ui/shell/screens'

describe('main panel screens (slice 057)', () => {
  it.each([
    [ '/city/c1/base/', 'city', 'Tableau de bord' ],
    [ '/city/c1/base', 'city', 'Tableau de bord' ],
    [ '/city/c1/base/building', 'buildings', 'Bâtiments' ],
    [ '/city/c1/base/technology', 'technologies', 'Technologies' ],
    [ '/city/c1/base/troop', 'troops', 'Troupes' ],
    [ '/city/c1/base/defense', 'defense', 'Défense' ],
    [ '/city/c1/world/movement', 'movements', 'Déplacements' ],
    [ '/city/c1/world/movement/send', 'movements', 'Envoyer des troupes' ],
    [ '/outpost/o1', 'city', 'Avant-poste' ],
    [ '/outpost/o1/troop', 'troops', 'Troupes' ],
    [ '/outpost/o1/world/movement', 'movements', 'Déplacements' ],
    [ '/objectives', 'objectives', 'Objectifs' ],
    [ '/events', 'events', 'Événements' ],
    [ '/inbox/report', 'reports', 'Rapports' ],
    [ '/inbox/mail', 'reports', 'Courrier' ],
    [ '/journal', 'journal', 'Journal' ],
    [ '/alliance', 'alliance', 'Alliance' ],
    [ '/alliance/a1', 'alliance', 'Alliance' ],
    [ '/guilds', 'guilds', 'Guildes' ],
    [ '/ranking', 'ranking', 'Classements' ],
    [ '/exchange', 'exchange', 'Bourse' ],
  ])('%s opens the %s panel', (path, entry, title) => {
    expect(screenOf(path)).toMatchObject({ entry, title })
  })

  it('shows the bare world on the map routes and the landing', () => {
    expect(screenOf('/city/c1/world/map')).toBeNull()
    expect(screenOf('/outpost/o1/world/map')).toBeNull()
    expect(screenOf('/')).toBeNull()
  })

  it('titles the own profile « Profil » without lighting a dock entry (slice 066: Profil is in the player menu)', () => {
    expect(screenOf('/player/me', 'me')).toMatchObject({ key: 'profile', entry: null, title: 'Profil' })
    expect(screenOf('/player/other', 'me')).toMatchObject({ entry: null, title: 'Profil du joueur' })
  })

  it('keeps one « Élargir » choice for Rapports and Courrier', () => {
    expect(screenOf('/inbox/report')?.key).toBe(screenOf('/inbox/mail')?.key)
    expect(screenOf('/city/c1/base/building')?.key).not.toBe(screenOf('/exchange')?.key)
  })
})
