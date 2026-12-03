import { describe, expect, it } from 'vitest'
import { MovementAction, TroopCode } from '@eoneom/api-client'

import {
  BLIND_COLLECT_HINT,
  COLLECTORS_ONLY,
  DestinationKind,
  ESPIONAGE_REQUIRED,
  SEARCH_CELL_HINT,
  actionChoices,
  actionLabel,
  actionsForDestination,
  orderBlockers,
  resolveAction,
  restrictSelection,
  troopRestriction,
} from '#movement/send/actions'

const { EXPLORE, BASE, TRANSPORT, ATTACK, SPY, REINFORCE, EXCHANGE, COLLECT, SUPPORT, AMBUSH } = MovementAction

describe('send wizard destination × action matrix (slice 045)', () => {
  it('offers exactly the actions of the spec table for each destination', () => {
    const expected: Record<DestinationKind, MovementAction[]> = {
      unknown: [ EXPLORE ],
      // Slice 068: an ambush is set on an empty field cell.
      empty: [ BASE, EXPLORE, ATTACK, SPY, AMBUSH ],
      own_city: [ BASE, TRANSPORT ],
      own_outpost: [ BASE, TRANSPORT ],
      // Slice 056: « Soutenir », guild deliveries and pickups, and hired reinforcements reach the faction's cities.
      allied_city: [ REINFORCE, SUPPORT, TRANSPORT ],
      friendly: [ SUPPORT, TRANSPORT, REINFORCE ],
      enemy_city: [ ATTACK, SPY ],
      enemy_outpost: [ ATTACK, SPY ],
    }
    for (const [ kind, actions ] of Object.entries(expected)) {
      expect([ ...actionsForDestination(kind as DestinationKind) ].sort()).toEqual([ ...actions ].sort())
      expect(actionsForDestination(kind as DestinationKind)).not.toContain(EXCHANGE)
    }
  })

  it('uses the contextual « Baser » labels', () => {
    expect(actionLabel(BASE, 'own_city')).toBe('Stationner')
    expect(actionLabel(BASE, 'own_outpost')).toBe('Stationner')
    expect(actionLabel(BASE, 'empty')).toBe('Établir un avant-poste')
    expect(actionLabel(ATTACK, 'enemy_city')).toBe('Attaquer')
  })

  it('disables, not hides, « Espionner » without Espionnage', () => {
    const without = actionChoices({ kind: 'enemy_city', espionage_level: 0 })
    expect(without.find(choice => choice.action === SPY)?.disabled_reason).toBe(ESPIONAGE_REQUIRED)
    expect(actionChoices({ kind: 'enemy_city', espionage_level: 1 }).find(choice => choice.action === SPY)?.disabled_reason)
      .toBeUndefined()
  })

  it('hints that attack and spy on an empty cell need a field stack', () => {
    const choices = actionChoices({ kind: 'empty', espionage_level: 1 })
    expect(choices.find(choice => choice.action === ATTACK)?.hint).toBe('Seulement si des troupes ennemies s\'y trouvent')
    expect(choices.find(choice => choice.action === BASE)?.hint).toBeUndefined()
  })

  it('ignores a prefilled action the destination refuses and preselects a lone choice', () => {
    expect(resolveAction({ requested: ATTACK, kind: 'enemy_city', espionage_level: 0 })).toBe(ATTACK)
    expect(resolveAction({ requested: ATTACK, kind: 'own_city', espionage_level: 0 })).toBeUndefined()
    expect(resolveAction({ requested: undefined, kind: 'unknown', espionage_level: 0 })).toBe(EXPLORE)
    expect(resolveAction({ requested: REINFORCE, kind: 'allied_city', espionage_level: 0 })).toBe(REINFORCE)
    expect(resolveAction({ requested: undefined, kind: 'allied_city', espionage_level: 0 })).toBeUndefined()
    // Spy disabled at Espionnage 0: attack is the only enabled choice.
    expect(resolveAction({ requested: SPY, kind: 'enemy_city', espionage_level: 0 })).toBe(ATTACK)
    expect(resolveAction({ requested: EXPLORE, kind: undefined, espionage_level: 0 })).toBeUndefined()
  })
})

describe('send wizard « Récupérer » and « Fouiller la case » (slice 048)', () => {
  const offered = (args: Parameters<typeof actionChoices>[0]) => actionChoices(args).map(choice => choice.action)

  it('offers « Fouiller la case » on an explored empty cell', () => {
    const search = actionChoices({ kind: 'empty', espionage_level: 0 }).find(choice => choice.action === EXPLORE)
    expect(search).toMatchObject({ label: 'Fouiller la case', hint: SEARCH_CELL_HINT })
  })

  it('offers « Récupérer » on every explored destination with known wreckage, never on an unknown one', () => {
    const kinds: DestinationKind[] = [ 'empty', 'own_city', 'own_outpost', 'allied_city', 'friendly', 'enemy_city', 'enemy_outpost' ]
    for (const kind of kinds) {
      expect(offered({ kind, espionage_level: 1, wreckage_known: true })).toContain(COLLECT)
      expect(offered({ kind, espionage_level: 1 })).not.toContain(COLLECT)
    }
    expect(offered({ kind: 'unknown', espionage_level: 1, wreckage_known: true })).toEqual([ EXPLORE ])
  })

  it('keeps a prefilled « Récupérer » without knowledge, hinting a blind pickup', () => {
    const choice = actionChoices({ kind: 'empty', espionage_level: 0, requested: COLLECT }).find(entry => entry.action === COLLECT)
    expect(choice).toMatchObject({ label: 'Récupérer', hint: BLIND_COLLECT_HINT })
    expect(resolveAction({ requested: COLLECT, kind: 'empty', espionage_level: 0 })).toBe(COLLECT)
  })

  it('offers « Récupérer » on a friendly destination and keeps it when asked', () => {
    expect(resolveAction({ requested: COLLECT, kind: 'friendly', espionage_level: 1, wreckage_known: true })).toBe(COLLECT)
    expect(resolveAction({ requested: undefined, kind: 'friendly', espionage_level: 1 })).toBeUndefined()
  })

  it('allows only « Récupérer » on the origin cell (local pickup)', () => {
    expect(offered({ kind: 'own_city', espionage_level: 1, wreckage_known: true, local: true })).toEqual([ COLLECT ])
    expect(resolveAction({ requested: undefined, kind: 'own_city', espionage_level: 1, wreckage_known: true, local: true })).toBe(COLLECT)
  })

  it('takes carriers and salvagers only', () => {
    expect(troopRestriction(COLLECT, TroopCode.LIGHT_TRANSPORTER)).toBeNull()
    expect(troopRestriction(COLLECT, TroopCode.RECYCLER)).toBeNull()
    expect(troopRestriction(COLLECT, TroopCode.LEGIONNAIRE)).toBe(COLLECTORS_ONLY)
    expect(troopRestriction(COLLECT, TroopCode.EXPLORER)).toBe(COLLECTORS_ONLY)
    expect(orderBlockers({ action: COLLECT, selection: { [TroopCode.RECYCLER]: 4 }, cargo_load: 0, transport_capacity: 800 })).toEqual([])
    expect(orderBlockers({ action: COLLECT, selection: { [TroopCode.LEGIONNAIRE]: 1 }, cargo_load: 0, transport_capacity: 0 }))
      .toEqual([ COLLECTORS_ONLY ])
  })
})

describe('send wizard troop rules (slice 045)', () => {
  it('spy takes scouts only', () => {
    expect(troopRestriction(SPY, TroopCode.EXPLORER)).toBeNull()
    expect(troopRestriction(SPY, TroopCode.SEEKER)).toBeNull()
    expect(troopRestriction(SPY, TroopCode.LEGIONNAIRE)).toBe('Seuls les éclaireurs peuvent espionner.')
  })

  it('attack disables scouts and requires one combat unit', () => {
    expect(troopRestriction(ATTACK, TroopCode.EXPLORER)).toBe('Les éclaireurs ne peuvent pas attaquer.')
    expect(troopRestriction(ATTACK, TroopCode.LIGHT_TRANSPORTER)).toBeNull()
    expect(orderBlockers({ action: ATTACK, selection: { [TroopCode.LIGHT_TRANSPORTER]: 2 }, cargo_load: 0, transport_capacity: 0 }))
      .toEqual([ 'Une attaque doit compter au moins une unité de combat.' ])
    expect(orderBlockers({
      action: ATTACK,
      selection: { [TroopCode.LIGHT_TRANSPORTER]: 2, [TroopCode.LEGIONNAIRE]: 1 },
      cargo_load: 0,
      transport_capacity: 0,
    })).toEqual([])
  })

  it('reinforce takes combat units only', () => {
    expect(troopRestriction(REINFORCE, TroopCode.LEGIONNAIRE)).toBeNull()
    expect(troopRestriction(REINFORCE, TroopCode.LIGHT_TRANSPORTER)).toBe('Seules les unités de combat peuvent renforcer.')
    expect(orderBlockers({ action: REINFORCE, selection: { [TroopCode.LEGIONNAIRE]: 3 }, cargo_load: 0, transport_capacity: 0 })).toEqual([])
  })

  it('explore and base take any troop, at least one', () => {
    expect(troopRestriction(EXPLORE, TroopCode.LEGIONNAIRE)).toBeNull()
    expect(troopRestriction(BASE, TroopCode.SETTLER)).toBeNull()
    expect(orderBlockers({ action: BASE, selection: {}, cargo_load: 0, transport_capacity: 0 })).toEqual([ 'Sélectionnez au moins une unité.' ])
    expect(orderBlockers({ action: undefined, selection: { [TroopCode.EXPLORER]: 1 }, cargo_load: 0, transport_capacity: 0 }))
      .toEqual([ 'Choisissez un ordre.' ])
  })

  it('transport needs a cargo within the capacity', () => {
    const selection = { [TroopCode.LIGHT_TRANSPORTER]: 1 }
    expect(orderBlockers({ action: TRANSPORT, selection, cargo_load: 0, transport_capacity: 100 })).toEqual([ 'Choisissez des ressources à transporter.' ])
    expect(orderBlockers({ action: TRANSPORT, selection, cargo_load: 101, transport_capacity: 100 })).toEqual([ 'La cargaison dépasse la capacité de transport.' ])
    expect(orderBlockers({ action: TRANSPORT, selection, cargo_load: 100, transport_capacity: 100 })).toEqual([])
  })

  it('switching action zeroes the rows it forbids and keeps the others', () => {
    const selection = { [TroopCode.EXPLORER]: 2, [TroopCode.LEGIONNAIRE]: 5, [TroopCode.LIGHT_TRANSPORTER]: 1 }
    expect(restrictSelection(selection, ATTACK)).toEqual({
      selection: { [TroopCode.LEGIONNAIRE]: 5, [TroopCode.LIGHT_TRANSPORTER]: 1 },
      removed: true,
    })
    expect(restrictSelection(selection, SPY)).toEqual({ selection: { [TroopCode.EXPLORER]: 2 }, removed: true })
    expect(restrictSelection(selection, TRANSPORT)).toEqual({ selection, removed: false })
  })
})

describe('send wizard: expeditions (slice 049)', () => {
  it('offers « Explorer le site » first on a cell with a site, disabled once searched', () => {
    const choices = actionChoices({ kind: 'empty', espionage_level: 1, site: { kind: 'public', visited_by_me: false } })
    expect(choices.map(choice => [ choice.action, choice.label, choice.disabled_reason ?? null ])).toEqual([
      [ EXPLORE, 'Explorer le site', null ],
      [ BASE, 'Établir un avant-poste', 'Impossible sur un site d\'intérêt' ],
      [ ATTACK, 'Attaquer', null ],
      [ SPY, 'Espionner', null ],
      [ AMBUSH, 'Embuscade', null ],
    ])
    const visited = actionChoices({ kind: 'unknown', espionage_level: 0, site: { kind: 'public', visited_by_me: true } })
    expect(visited).toEqual([ expect.objectContaining({ action: EXPLORE, disabled_reason: 'Vous avez déjà fouillé ce site.' }) ])
    expect(resolveAction({ requested: EXPLORE, kind: 'unknown', espionage_level: 0, site: { kind: 'public', visited_by_me: true } })).toBeUndefined()
  })
})

describe('« Vendre à la caravane » (slice 053)', () => {
  const caravan = { remaining_lots: 50, player_remaining_lots: 10 }

  it('is offered first on the caravan cell, and preselected when asked', () => {
    const choices = actionChoices({ kind: 'empty', espionage_level: 0, caravan })
    expect(choices[0]).toMatchObject({ action: MovementAction.CARAVAN, label: 'Vendre à la caravane', hint: 'Premier arrivé, premier servi' })
    expect(resolveAction({ requested: MovementAction.CARAVAN, kind: 'empty', espionage_level: 0, caravan })).toBe(MovementAction.CARAVAN)
    expect(actionChoices({ kind: 'empty', espionage_level: 0 }).some(choice => choice.action === MovementAction.CARAVAN)).toBe(false)
  })

  it('is disabled once the player share or the demand is spent', () => {
    const [ choice ] = actionChoices({ kind: 'empty', espionage_level: 0, caravan: { remaining_lots: 50, player_remaining_lots: 0 } })
    expect(choice.disabled_reason).toBeTruthy()
  })

  it('takes carriers only and needs lots within capacity', () => {
    expect(troopRestriction(MovementAction.CARAVAN, TroopCode.LIGHT_TRANSPORTER)).toBeNull()
    expect(troopRestriction(MovementAction.CARAVAN, TroopCode.LEGIONNAIRE)).toBeTruthy()
    const carriers = { [TroopCode.LIGHT_TRANSPORTER]: 2 }
    expect(orderBlockers({ action: MovementAction.CARAVAN, selection: carriers, cargo_load: 0, transport_capacity: 100 })).toEqual([ 'Choisissez des lots à vendre.' ])
    expect(orderBlockers({ action: MovementAction.CARAVAN, selection: carriers, cargo_load: 200, transport_capacity: 100 })).toEqual([ 'La cargaison dépasse la capacité de transport.' ])
    expect(orderBlockers({ action: MovementAction.CARAVAN, selection: carriers, cargo_load: 100, transport_capacity: 100 })).toEqual([])
  })
})

describe('send wizard: territory (slice 065)', () => {
  const bob = { name: 'Bob', alliance_tag: 'TAG', relation: 'enemy' as const }
  const reasonOf = (args: Parameters<typeof actionChoices>[0], action: MovementAction) =>
    actionChoices(args).find(choice => choice.action === action)?.disabled_reason

  it('disables « Baser » on an empty cell of another player, allies and system players included', () => {
    expect(reasonOf({ kind: 'empty', espionage_level: 1, territory: bob }, BASE)).toBe('Territoire de [TAG] Bob')
    expect(reasonOf({ kind: 'empty', espionage_level: 1, territory: { name: 'Alice', alliance_tag: null, relation: 'ally' } }, BASE)).toBe('Territoire de Alice')
    expect(reasonOf({ kind: 'empty', espionage_level: 1, territory: { name: 'Harrow', alliance_tag: 'SYS', relation: 'system' } }, BASE)).toBe('Territoire de Harrow')
    expect(reasonOf({ kind: 'empty', espionage_level: 1, territory: { name: 'Moi', alliance_tag: null, relation: 'mine' } }, BASE)).toBeUndefined()
    expect(reasonOf({ kind: 'empty', espionage_level: 1 }, BASE)).toBeUndefined()
    // « Fouiller la case » still goes there.
    expect(reasonOf({ kind: 'empty', espionage_level: 1, territory: bob }, EXPLORE)).toBeUndefined()
  })

  it('gives the territory reason before the public site refusal', () => {
    expect(reasonOf({ kind: 'empty', espionage_level: 1, territory: bob, site: { kind: 'public', visited_by_me: false } }, BASE)).toBe('Territoire de [TAG] Bob')
  })

  it('never preselects a refused « Baser »', () => {
    expect(resolveAction({ requested: BASE, kind: 'empty', espionage_level: 1, territory: bob })).toBeUndefined()
    expect(resolveAction({ requested: BASE, kind: 'empty', espionage_level: 1, territory: null })).toBe(BASE)
  })
})
