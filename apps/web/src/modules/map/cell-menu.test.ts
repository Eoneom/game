import { describe, expect, it } from 'vitest'
import { MovementAction, Terrain } from '@eoneom/api-client'

import {
  ESPIONAGE_DISABLED,
  MapCellContext,
  OUTPOST_LIMIT_REACHED,
  SAME_FACTION_NOTICE,
  SEARCH_CELL_HINT,
  cityTerrainReason,
  impassableReason,
  mapCellActions,
  movementLimitReason,
} from '#map/cell-menu'

const context = (overrides: Partial<MapCellContext> = {}): MapCellContext => ({
  state: 'in_view',
  city: null,
  outpost: null,
  isOrigin: false,
  espionageLevel: 1,
  movementCapacity: { used: 1, limit: 5 },
  outpostCapacity: { count: 0, limit: 2 },
  ...overrides,
})

const summary = (ctx: MapCellContext) => mapCellActions(ctx).actions.map(action => [
  action.label,
  action.action ?? action.settleOutpostId,
  action.disabledReason ?? null,
])

describe('map cell menu gating (slice 044)', () => {
  it('offers only exploration on an Inconnu cell (slice 064)', () => {
    expect(summary(context({ state: 'unknown' }))).toEqual([ [ 'Explorer', MovementAction.EXPLORE, null ] ])
  })

  it('keeps the actions of a settlement remembered on a Cartographié cell, with the stale hint (slice 064)', () => {
    const hostile = [ [ 'Attaquer', MovementAction.ATTACK, null ], [ 'Espionner', MovementAction.SPY, null ] ]
    const seenAt = Date.now() - 3 * 24 * 3600_000
    const result = mapCellActions(context({ state: 'mapped', espionageLevel: 1, city: { id: 'c', relation: 'enemy' }, seenAt }))
    expect(summary(context({ state: 'mapped', espionageLevel: 1, city: { id: 'c', relation: 'system' }, seenAt }))).toEqual(hostile)
    expect(result.stale).toBe('Vu il y a 3 j : la situation a pu changer')
    // A live settlement has no hint.
    expect(mapCellActions(context({ city: { id: 'c', relation: 'enemy' } })).stale).toBeUndefined()
  })

  it('offers « Avancer vers… » from a reconnaissance on any passable cell, « Explorer le site » on its own cell (slice 064)', () => {
    const fromReconnaissance = { post_id: 'post-1', coordinates: { x: 5, y: 5 } }
    const advance = mapCellActions(context({ state: 'unknown', coordinates: { x: 6, y: 5 }, fromReconnaissance })).actions[0]
    expect(advance).toMatchObject({ key: 'advance', label: 'Avancer vers…', advance: { post_id: 'post-1' }, hint: 'Depuis la reconnaissance (5, 5)' })
    // Neither on its own empty cell nor on an impassable one.
    expect(mapCellActions(context({ coordinates: { x: 5, y: 5 }, fromReconnaissance })).actions.some(action => action.advance)).toBe(false)
    expect(mapCellActions(context({ coordinates: { x: 6, y: 5 }, terrain: Terrain.SEA, fromReconnaissance })).actions.some(action => action.advance)).toBe(false)
    const site = mapCellActions(context({ coordinates: { x: 5, y: 5 }, site: { kind: 'trace', visited_by_me: false }, fromReconnaissance })).actions[0]
    expect(site).toMatchObject({ label: 'Explorer le site', advance: { post_id: 'post-1' } })
    // The post already holds a movement slot: the cap does not disable it.
    expect(mapCellActions(context({ coordinates: { x: 6, y: 5 }, movementCapacity: { used: 5, limit: 5 }, fromReconnaissance })).actions[0].disabledReason).toBeUndefined()
  })

  it('settles an empty explored cell, disabled at the outpost cap; never offers an attack there', () => {
    expect(summary(context())).toEqual([
      [ 'Établir un avant-poste', MovementAction.BASE, null ],
      [ 'Fouiller la case', MovementAction.EXPLORE, null ],
      [ 'Embuscade', MovementAction.AMBUSH, null ],
    ])
    expect(summary(context({ outpostCapacity: { count: 2, limit: 2 } }))[0]).toEqual([ 'Établir un avant-poste', MovementAction.BASE, OUTPOST_LIMIT_REACHED ])
  })

  it('transports to and stations in own locations; an own outpost can found a city', () => {
    expect(summary(context({ city: { id: 'c', relation: 'mine' } }))).toEqual([
      [ 'Transporter', MovementAction.TRANSPORT, null ],
      [ 'Stationner', MovementAction.BASE, null ],
    ])
    expect(summary(context({ outpost: { id: 'o1', relation: 'mine' } }))).toEqual([
      [ 'Transporter', MovementAction.TRANSPORT, null ],
      [ 'Stationner', MovementAction.BASE, null ],
      [ 'Fonder une ville', 'o1', null ],
    ])
  })

  it('reinforces allied cities only', () => {
    expect(summary(context({ city: { id: 'c', relation: 'ally' } }))).toEqual([ [ 'Renforcer', MovementAction.REINFORCE, null ] ])
    expect(mapCellActions(context({ outpost: { id: 'o', relation: 'ally' } }))).toEqual({ actions: [], notice: SAME_FACTION_NOTICE })
  })

  it('offers nothing on a same-faction settlement', () => {
    expect(mapCellActions(context({ city: { id: 'c', relation: 'faction' } }))).toEqual({ actions: [], notice: SAME_FACTION_NOTICE })
  })

  it('attacks and spies enemy and system settlements, spy disabled without Espionnage', () => {
    for (const relation of [ 'enemy', 'system' ] as const) {
      expect(summary(context({ city: { id: 'c', relation } }))).toEqual([
        [ 'Attaquer', MovementAction.ATTACK, null ],
        [ 'Espionner', MovementAction.SPY, null ],
      ])
      expect(summary(context({ outpost: { id: 'o', relation }, espionageLevel: 0 }))).toEqual([
        [ 'Attaquer', MovementAction.ATTACK, null ],
        [ 'Espionner', MovementAction.SPY, ESPIONAGE_DISABLED ],
      ])
    }
  })

  it('disables every movement action when the movement cap is reached', () => {
    const capacity = { used: 5, limit: 5 }
    expect(movementLimitReason(capacity)).toBe('Mouvements 5 / 5 — limite atteinte')
    expect(summary(context({ city: { id: 'c', relation: 'enemy' }, movementCapacity: capacity }))).toEqual([
      [ 'Attaquer', MovementAction.ATTACK, 'Mouvements 5 / 5 — limite atteinte' ],
      [ 'Espionner', MovementAction.SPY, 'Mouvements 5 / 5 — limite atteinte' ],
    ])
    expect(summary(context({ outpost: { id: 'o1', relation: 'mine' }, movementCapacity: capacity })).at(-1)).toEqual([ 'Fonder une ville', 'o1', null ])
  })

  it('searches an explored empty cell for wreckage with « Fouiller la case » (slice 048)', () => {
    const search = mapCellActions(context()).actions.find(action => action.action === MovementAction.EXPLORE)
    expect(search).toMatchObject({ label: 'Fouiller la case', hint: SEARCH_CELL_HINT })
  })

  it('offers « Récupérer » on any explored cell with known wreckage (slice 048)', () => {
    const collect = (overrides: Partial<MapCellContext>) =>
      summary(context({ knownWreckage: true, ...overrides })).filter(([ , action ]) => action === MovementAction.COLLECT)
    const offered = [ [ 'Récupérer', MovementAction.COLLECT, null ] ]
    expect(collect({})).toEqual(offered)
    expect(collect({ city: { id: 'c', relation: 'mine' } })).toEqual(offered)
    expect(collect({ city: { id: 'c', relation: 'ally' } })).toEqual(offered)
    expect(collect({ city: { id: 'c', relation: 'enemy' } })).toEqual(offered)
    expect(collect({ outpost: { id: 'o', relation: 'system' } })).toEqual(offered)
    // Without a record, nothing tells the player there is wreckage: no entry (never a leak).
    expect(summary(context({ city: { id: 'c', relation: 'enemy' } })).some(([ , action ]) => action === MovementAction.COLLECT)).toBe(false)
    // Never on an Inconnu cell.
    expect(summary(context({ state: 'unknown', knownWreckage: true }))).toEqual([ [ 'Explorer', MovementAction.EXPLORE, null ] ])
  })

  it('replaces the same-faction notice with « Récupérer », and is the only action on the own cell', () => {
    expect(mapCellActions(context({ city: { id: 'c', relation: 'faction' }, knownWreckage: true }))).toEqual({
      actions: [ expect.objectContaining({ label: 'Récupérer', action: MovementAction.COLLECT }) ],
      notice: undefined,
    })
    const own = mapCellActions(context({ city: { id: 'c', relation: 'mine' }, isOrigin: true, knownWreckage: true }))
    expect(own.actions.map(action => action.action)).toEqual([ MovementAction.COLLECT ])
    expect(own.notice).toBeUndefined()
  })

  it('disables « Récupérer » at the movement cap', () => {
    expect(summary(context({ knownWreckage: true, movementCapacity: { used: 5, limit: 5 } })).at(-1))
      .toEqual([ 'Récupérer', MovementAction.COLLECT, 'Mouvements 5 / 5 — limite atteinte' ])
  })

  it('sends nothing to the current location itself', () => {
    const result = mapCellActions(context({ outpost: { id: 'o1', relation: 'mine' }, isOrigin: true }))
    expect(result.actions.map(action => action.label)).toEqual([ 'Fonder une ville' ])
    expect(result.notice).toMatch(/Emplacement actuel/)
  })
})

describe('map cell menu: sites of interest (slice 049)', () => {
  it('replaces the plain explore by « Explorer le site » and refuses an outpost on a public site', () => {
    expect(summary(context({ site: { kind: 'public', visited_by_me: false } }))).toEqual([
      [ 'Explorer le site', MovementAction.EXPLORE, null ],
      [ 'Établir un avant-poste', MovementAction.BASE, 'Impossible sur un site d\'intérêt' ],
      [ 'Embuscade', MovementAction.AMBUSH, null ],
    ])
    expect(summary(context({ state: 'unknown', site: { kind: 'public', visited_by_me: false } }))).toEqual([
      [ 'Explorer le site', MovementAction.EXPLORE, null ],
    ])
  })

  it('disables the site after the player searched it, never a private site', () => {
    expect(summary(context({ state: 'unknown', site: { kind: 'public', visited_by_me: true } }))).toEqual([
      [ 'Explorer le site', MovementAction.EXPLORE, 'Déjà fouillé' ],
    ])
    expect(summary(context({ site: { kind: 'trace', visited_by_me: false } }))[0]).toEqual([ 'Explorer le site', MovementAction.EXPLORE, null ])
  })

  it('hides it on the route location\'s own cell', () => {
    expect(summary(context({ isOrigin: true, site: { kind: 'public', visited_by_me: false } }))).toEqual([])
  })

  it('offers « Utiliser une relique ici » for each ready cell-target power, even with the movement cap reached (slice 050)', () => {
    const power = { copy_id: 'copy-1', power_id: 'compass.survey', name: 'Relevé', relic_name: 'La Boussole-Mère', cost: '500 eau' }
    const { actions } = mapCellActions(context({ state: 'unknown', movementCapacity: { used: 5, limit: 5 }, relicPowers: [ power ] }))
    const relic = actions.find(action => action.relic)
    expect(relic).toMatchObject({
      label: 'Utiliser une relique ici',
      hint: 'La Boussole-Mère — Relevé · 500 eau',
      relic: power,
    })
    expect(relic?.disabledReason).toBeUndefined()
    expect(mapCellActions(context({ isOrigin: true, relicPowers: [ power ] })).actions.map(action => action.label)).toEqual([ 'Utiliser une relique ici' ])
  })
})

describe('caravan cell (slice 053)', () => {
  it('offers « Vendre à la caravane » first on the active caravan cell', () => {
    const { actions } = mapCellActions(context({ caravan: true }))
    expect(actions[0]).toMatchObject({ action: MovementAction.CARAVAN, label: 'Vendre à la caravane' })
    expect(mapCellActions(context()).actions.some(action => action.action === MovementAction.CARAVAN)).toBe(false)
  })
})

describe('map cell menu terrain rules (slice 055)', () => {
  it('disables every movement towards sea, lakes and peaks', () => {
    for (const terrain of [ Terrain.SEA, Terrain.LAKE, Terrain.PEAK ]) {
      expect(summary(context({ state: 'unknown', terrain }))).toEqual([ [ 'Explorer', MovementAction.EXPLORE, impassableReason(terrain) ] ])
      expect(summary(context({ terrain })).every(([ , , reason ]) => reason === impassableReason(terrain))).toBe(true)
    }
    expect(impassableReason(Terrain.LAKE)).toBe('Infranchissable (Lac)')
  })

  it('allows a camp on mountains and drowned cities, a city only on livable ground', () => {
    expect(summary(context({ terrain: Terrain.MOUNTAIN }))[0]).toEqual([ 'Établir un avant-poste', MovementAction.BASE, null ])
    const settle = (terrain: Terrain) => summary(context({ terrain, outpost: { id: 'o1', relation: 'mine' } }))
      .find(([ label ]) => label === 'Fonder une ville')
    expect(settle(Terrain.MOUNTAIN)).toEqual([ 'Fonder une ville', 'o1', cityTerrainReason(Terrain.MOUNTAIN) ])
    expect(settle(Terrain.DROWNED_CITY)).toEqual([ 'Fonder une ville', 'o1', 'Pas de ville ici (Ville engloutie)' ])
    expect(settle(Terrain.MARSH)).toEqual([ 'Fonder une ville', 'o1', null ])
  })
})

describe('map cell menu: territory (slice 065)', () => {
  const bob = { name: 'Bob', alliance_tag: 'TAG', relation: 'enemy' as const }
  const ally = { name: 'Alice', alliance_tag: 'AMI', relation: 'ally' as const }
  const harrow = { name: 'Harrow', alliance_tag: 'SYS', relation: 'system' as const }
  const mine = { name: 'Moi', alliance_tag: null, relation: 'mine' as const }

  it('refuses a camp on another player\'s land, allies and system players included; never on free or own land', () => {
    expect(summary(context({ territory: bob }))[0]).toEqual([ 'Établir un avant-poste', MovementAction.BASE, 'Territoire de [TAG] Bob' ])
    expect(summary(context({ territory: ally }))[0][2]).toBe('Territoire de [AMI] Alice')
    expect(summary(context({ territory: harrow }))[0][2]).toBe('Territoire de Harrow')
    expect(summary(context({ territory: mine }))[0][2]).toBeNull()
    expect(summary(context({ territory: null }))[0][2]).toBeNull()
    // « Fouiller la case » still goes there.
    expect(summary(context({ territory: bob }))[1]).toEqual([ 'Fouiller la case', MovementAction.EXPLORE, null ])
  })

  it('gives the territory reason before the outpost cap, the movement cap, a public site and the terrain', () => {
    const reason = 'Territoire de [TAG] Bob'
    expect(summary(context({ territory: bob, outpostCapacity: { count: 2, limit: 2 } }))[0][2]).toBe(reason)
    expect(summary(context({ territory: bob, movementCapacity: { used: 5, limit: 5 } }))[0][2]).toBe(reason)
    const onSite = summary(context({ territory: bob, site: { kind: 'public', visited_by_me: false } }))
    expect(onSite.find(([ label ]) => label === 'Établir un avant-poste')?.[2]).toBe(reason)
    expect(summary(context({ territory: bob, terrain: Terrain.SEA }))[0][2]).toBe(reason)
  })

  it('refuses « Fonder une ville » from an own camp lying on foreign land', () => {
    const settle = (territory: typeof bob | typeof mine | null) => summary(context({ territory, outpost: { id: 'o1', relation: 'mine' } }))
      .find(([ label ]) => label === 'Fonder une ville')
    expect(settle(bob)).toEqual([ 'Fonder une ville', 'o1', 'Territoire de [TAG] Bob' ])
    expect(settle(mine)).toEqual([ 'Fonder une ville', 'o1', null ])
    expect(settle(null)).toEqual([ 'Fonder une ville', 'o1', null ])
  })
})

describe('« Ensemencer » (slice 076)', () => {
  const seed = (ctx: MapCellContext) => mapCellActions(ctx).actions.find(action => action.key === 'seed')

  it('is offered on an own or allied settlement under a seedable cloud, nowhere else', () => {
    expect(seed(context({ city: { id: 'c1', relation: 'mine' }, seedableEventId: 'storm' }))).toEqual({
      key: 'seed',
      label: 'Ensemencer',
      seed: { world_event_id: 'storm', target: { kind: 'city', id: 'c1' } },
    })
    expect(seed(context({ outpost: { id: 'o1', relation: 'ally' }, seedableEventId: 'storm' }))?.seed?.target).toEqual({ kind: 'outpost', id: 'o1' })
    expect(seed(context({ city: { id: 'c1', relation: 'enemy' }, seedableEventId: 'storm' }))).toBeUndefined()
    expect(seed(context({ city: { id: 'c1', relation: 'mine' }, seedableEventId: null }))).toBeUndefined()
    expect(seed(context({ seedableEventId: 'storm' }))).toBeUndefined()
  })
})
