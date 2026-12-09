import React from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CombatStrategy,
  DefenseCode,
  FactionCode,
  ReportType,
  Terrain,
  TroopCode,
  type ReportBattleMetadata,
} from '@eoneom/api-client'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search }: { children: React.ReactNode, to: string, search?: Record<string, string> }) => (
    <a href={search ? `${to}?${new URLSearchParams(search)}` : to}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
  useRouterState: () => '/',
}))
vi.mock('#location/context', () => ({ useOptionalLocation: () => null }))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [] } }) }))
vi.mock('#outpost/hooks', () => ({ useListOutposts: () => ({ data: { outposts: [] } }) }))
vi.mock('#alliance/hooks', () => ({ useMyAlliance: () => ({ data: undefined }) }))

import { battleView } from '#communication/report/views/battle'
import { encounterLine } from '#communication/report/translations'
import { EMPTY_DIRECTORY, type ReportContext } from '#communication/report/context'
import type { ReportViewModel } from '#communication/report/layout'
import type { Report } from '#types'

afterEach(cleanup)

const NONE = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

/** Text of a node; French number grouping uses no-break spaces. */
const text = (node: React.ReactNode): string => {
  const { container, unmount } = render(<>{node}</>)
  const value = (container.textContent ?? '').replace(/[  ]/g, ' ')
  unmount()
  return value
}

const context = (overrides: Partial<ReportContext> = {}): ReportContext => ({
  directory: EMPTY_DIRECTORY,
  viewerId: 'me',
  origin: { kind: 'city', id: 'c1' },
  now: 0,
  ...overrides,
})

const round = (index: number, extra: Partial<ReportBattleMetadata['round_summaries'][number]> = {}) => ({
  round: index,
  attacker_attack_pool: 100 * index,
  defender_attack_pool: 50 * index,
  attacker_life_pool: 400,
  defender_life_pool: 300,
  attacker_losses: [],
  defender_losses: [],
  ...extra,
})

const battle = (overrides: Partial<ReportBattleMetadata> = {}, outcome: Partial<ReportBattleMetadata['outcome']> = {}): ReportBattleMetadata => ({
  battle_id: 'b1',
  movement_id: 'm1',
  perspective: 'attacker',
  attacker_player_id: 'pa',
  defender_player_id: 'pd',
  attacker_faction_code: FactionCode.THE_CONFEDERATION,
  defender_faction_code: FactionCode.THE_SYMBIOSIS,
  target_kind: 'city',
  target_name: 'Bourg-Sud',
  winner: 'attacker',
  attacker_strategy: CombatStrategy.OPENING_STRIKE,
  defender_strategy: CombatStrategy.HOLD_THE_LINE,
  rounds_played: 2,
  outcome: { occupied: false, destroyed_temp_outpost: false, loot_applied: false, attacker_retreated: false, ...outcome },
  casualties_attacker: [],
  casualties_defender: [],
  round_summaries: [ round(1), round(2) ],
  sheltered: NONE,
  ...overrides,
})

const report = (metadata: ReportBattleMetadata, overrides: Partial<Report> = {}): Report => ({
  id: 'r1',
  type: ReportType.BATTLE,
  recorded_at: 0,
  origin: { x: 1, y: 2 },
  destination: { x: 12, y: 40 },
  was_read: true,
  troops: [],
  resources: NONE,
  remaining_resources: NONE,
  battle_players: { attacker_name: '[RUST] Assaillante', defender_name: 'Gardienne' },
  battle: metadata,
  ...overrides,
} as unknown as Report)

const view = (metadata: ReportBattleMetadata, overrides: Partial<Report> = {}, ctx = context()): ReportViewModel =>
  battleView(report(metadata, overrides), ctx) as ReportViewModel

const headline = (metadata: ReportBattleMetadata, overrides: Partial<Report> = {}, ctx = context()): string =>
  text(view(metadata, overrides, ctx).headline)

const fact = (model: ReportViewModel, label: string): string | null => {
  const found = model.facts.find(entry => entry.label === label)
  return found ? text(found.value) : null
}

const ATTACKER_LOSSES = (count: number) => [ { code: TroopCode.LEGIONNAIRE, count } ]
const DEFENDER_LOSSES = (count: number) => [ { code: TroopCode.WAR_MACHINE, count } ]

describe('battle report view (slice 075 §3.2)', () => {
  it('is null without battle metadata', () => {
    expect(battleView(report(battle(), { battle: undefined }), context())).toBeNull()
  })

  describe('headline', () => {
    it('says the attacker won at a named city, with the enemies fallen and its losses', () => {
      expect(headline(battle({ casualties_attacker: ATTACKER_LOSSES(14), casualties_defender: DEFENDER_LOSSES(120) })))
        .toBe('Victoire à Bourg-Sud : 120 ennemis éliminés, 14 pertes')
    })

    it('uses singulars, zeros and « aucun combat »', () => {
      expect(headline(battle({ casualties_attacker: ATTACKER_LOSSES(1), casualties_defender: DEFENDER_LOSSES(1) })))
        .toBe('Victoire à Bourg-Sud : 1 ennemi éliminé, 1 perte')
      expect(headline(battle({ casualties_defender: DEFENDER_LOSSES(80) })))
        .toBe('Victoire à Bourg-Sud : 80 ennemis éliminés, aucune perte')
      expect(headline(battle({ casualties_attacker: ATTACKER_LOSSES(3) })))
        .toBe('Victoire à Bourg-Sud : aucun ennemi éliminé, 3 pertes')
      expect(headline(battle())).toBe('Victoire à Bourg-Sud : aucun combat')
    })

    it('reads a draw the same from both sides', () => {
      const draw = battle({ winner: 'draw', casualties_attacker: ATTACKER_LOSSES(5) })
      expect(headline(draw)).toBe('Combat indécis à Bourg-Sud : l\'attaquant se replie')
      expect(headline({ ...draw, perspective: 'defender' })).toBe('Combat indécis à Bourg-Sud : l\'attaquant se replie')
    })

    it('counts the defender\'s own troops, defenses and militia, never the reinforcements', () => {
      expect(headline(battle({
        perspective: 'defender',
        target_kind: 'outpost',
        target_name: null,
        casualties_attacker: ATTACKER_LOSSES(3),
        casualties_defender: [
          { code: TroopCode.WAR_MACHINE, count: 40 },
          { kind: 'defense', code: DefenseCode.TURRET, count: 4 },
          { kind: 'militia', count: 2 },
          { code: TroopCode.LEGIONNAIRE, count: 9, player_id: 'ally' },
        ],
      }))).toBe('Défense percée à l\'avant-poste (12, 40) : 3 ennemis éliminés, 46 pertes')
    })

    it('counts a reinforcement\'s losses from its own report troops', () => {
      expect(headline(
        battle({ perspective: 'reinforcement', winner: 'defender', casualties_attacker: ATTACKER_LOSSES(7) }),
        { troops: [ { code: TroopCode.LEGIONNAIRE, count: 2 } ] }
      )).toBe('Attaque repoussée avec vos renforts à Bourg-Sud : 7 ennemis éliminés, 2 pertes')
    })

    it('names a place from the directory, an allied city, or the bare cell', () => {
      const unnamed = battle({ target_name: null, casualties_defender: DEFENDER_LOSSES(2) })
      const directory = { cities: [], outposts: [], allied_cities: [ { tag: 'ABC', name: 'Rive', coordinates: { x: 12, y: 40 } } ] }
      expect(headline(unnamed, {}, context({ directory }))).toBe('Victoire à [ABC] Rive : 2 ennemis éliminés, aucune perte')
      expect(headline(unnamed)).toBe('Victoire en (12, 40) : 2 ennemis éliminés, aucune perte')
    })

    it.each([
      [ 'attack', 'attacker', 'attacker', 'Victoire' ],
      [ 'attack', 'attacker', 'defender', 'Défaite' ],
      [ 'attack', 'defender', 'defender', 'Attaque repoussée' ],
      [ 'attack', 'defender', 'attacker', 'Défense percée' ],
      [ 'attack', 'reinforcement', 'attacker', 'Vos renforts ont été battus' ],
      [ 'revolt', 'attacker', 'attacker', 'Révolte victorieuse' ],
      [ 'revolt', 'attacker', 'defender', 'Révolte écrasée' ],
      [ 'revolt', 'defender', 'defender', 'Révolte écrasée' ],
      [ 'revolt', 'defender', 'attacker', 'Votre garnison a été chassée' ],
      [ 'liberation', 'attacker', 'attacker', 'Libération réussie' ],
      [ 'liberation', 'attacker', 'defender', 'Libération repoussée' ],
      [ 'liberation', 'defender', 'defender', 'Libération repoussée' ],
      [ 'liberation', 'defender', 'attacker', 'Votre garnison a été chassée' ],
    ] as const)('%s, %s, %s wins: « %s »', (battleContext, perspective, winner, verdict) => {
      expect(headline(battle({ context: battleContext, perspective, winner, casualties_defender: DEFENDER_LOSSES(2) })))
        .toMatch(new RegExp(`^${verdict} à Bourg-Sud : `))
    })

    it('words a revolt draw', () => {
      expect(headline(battle({ context: 'revolt', winner: 'draw' }))).toBe('Révolte indécise à Bourg-Sud : l\'attaquant se replie')
    })

    it.each([
      [ 'interception', 'attacker', 'attacker', 'Interception réussie' ],
      [ 'interception', 'attacker', 'defender', 'Interception repoussée' ],
      [ 'interception', 'defender', 'defender', 'Vos troupes ont forcé le passage' ],
      [ 'interception', 'defender', 'attacker', 'Vos troupes ont été interceptées' ],
      [ 'ambush', 'attacker', 'attacker', 'Embuscade réussie' ],
      [ 'ambush', 'attacker', 'defender', 'Embuscade repoussée' ],
      [ 'ambush', 'defender', 'defender', 'Vos troupes ont forcé le passage' ],
      [ 'ambush', 'defender', 'attacker', 'Vos troupes sont tombées dans une embuscade' ],
    ] as const)('field encounter %s, %s, %s wins: « %s » on the cell', (battleContext, perspective, winner, verdict) => {
      expect(headline(battle({ context: battleContext, perspective, winner, target_kind: 'movement', target_name: null, casualties_defender: DEFENDER_LOSSES(2) })))
        .toMatch(new RegExp(`^${verdict} en \\(12, 40\\) : `))
    })

    it('adds « et anéanties » when the reader\'s troops were wiped out in an encounter', () => {
      const encounter = { movement_action: 'attack', movement_continued: false, delay_ms: 0, cargo_looted: NONE, cargo_wrecked: NONE }
      expect(headline(battle({
        context: 'interception',
        perspective: 'defender',
        winner: 'attacker',
        target_kind: 'movement',
        encounter,
        casualties_attacker: ATTACKER_LOSSES(2),
        casualties_defender: DEFENDER_LOSSES(25),
      }), { destination: { x: 30, y: 8 } })).toBe('Vos troupes ont été interceptées et anéanties en (30, 8) : 2 ennemis éliminés, 25 pertes')
      expect(headline(battle({ context: 'ambush', perspective: 'defender', winner: 'attacker', encounter })))
        .toMatch(/^Vos troupes sont tombées dans une embuscade et anéanties en/)
    })

    it('words a horde wave for the defender and its reinforcements', () => {
      const horde = { id: 'e1', wave: 2, wave_count: 5, label: 'Nuit des cendres — vague 2/5' }
      expect(headline(battle({ perspective: 'defender', winner: 'defender', casualties_attacker: ATTACKER_LOSSES(80) }, { world_event: horde })))
        .toBe('Vague 2/5 repoussée à Bourg-Sud : 80 ennemis éliminés, aucune perte')
      expect(headline(battle({ perspective: 'reinforcement', winner: 'attacker' }, { world_event: horde }))).toMatch(/^Vague 2\/5 : la horde a percé/)
      expect(headline(battle({ perspective: 'defender', winner: 'draw' }, { world_event: horde }))).toMatch(/^Vague 2\/5 contenue/)
    })

    it('colours by outcome; a defender\'s defeat is an alert', () => {
      expect(view(battle()).tone).toBe('success')
      expect(view(battle({ winner: 'defender' })).tone).toBe('failure')
      expect(view(battle({ winner: 'draw' })).tone).toBe('neutral')
      expect(view(battle({ perspective: 'defender', winner: 'attacker' })).tone).toBe('alert')
    })
  })

  describe('key facts', () => {
    it('names the adversary, the own troops with survivors, the enemy losses and the loot', () => {
      const model = view(battle({
        casualties_attacker: ATTACKER_LOSSES(14),
        casualties_defender: DEFENDER_LOSSES(120),
        own_survivors: [ { code: TroopCode.LEGIONNAIRE, count: 86 } ],
      }, { loot_applied: true }), { resources: { ...NONE, plastic: 480 } })
      expect(model.facts.map(entry => entry.label)).toEqual([ 'Adversaire', 'Vos troupes', 'Pertes ennemies', 'Butin' ])
      expect(fact(model, 'Adversaire')).toBe('Gardienne · La Symbiose')
      expect(fact(model, 'Vos troupes')).toBe('100 engagées · 14 perdues · 86 survivantes')
      expect(fact(model, 'Pertes ennemies')).toBe('120 unités')
      expect(fact(model, 'Butin')).toMatch(/480/)
    })

    it('shows only the losses without own survivors, and no empty facts', () => {
      const model = view(battle({ casualties_attacker: ATTACKER_LOSSES(1) }), { battle_players: undefined })
      expect(model.facts.map(entry => entry.label)).toEqual([ 'Vos troupes' ])
      expect(fact(model, 'Vos troupes')).toBe('1 perdue')
    })

    it('words the defender and reinforcement troops', () => {
      expect(fact(view(battle({ perspective: 'defender', winner: 'defender', casualties_defender: DEFENDER_LOSSES(4), own_survivors: [ { kind: 'defense', code: DefenseCode.TURRET, count: 6 } ] })), 'Vos troupes'))
        .toBe('10 en défense · 4 perdues · 6 restantes')
      expect(fact(view(battle({ perspective: 'reinforcement', own_survivors: [] }), { troops: [ { code: TroopCode.LEGIONNAIRE, count: 3 } ] }), 'Vos troupes'))
        .toBe('3 en renfort · 3 perdues · 0 restantes')
      expect(fact(view(battle({ perspective: 'reinforcement' })), 'Adversaire')).toBe('[RUST] Assaillante contre Gardienne')
      expect(fact(view(battle({ perspective: 'defender' })), 'Adversaire')).toBe('[RUST] Assaillante · La confédération')
    })

    it('names the horde as the adversary', () => {
      const horde = { id: 'e1', wave: 1, wave_count: 3, label: 'Nuit des cendres — vague 1/3' }
      expect(fact(view(battle({ perspective: 'defender' }, { world_event: horde })), 'Adversaire')).toBe('La horde — Nuit des cendres — vague 1/3')
    })

    it('shows the defender what was looted, sheltered, or « montant non enregistré » on an older report', () => {
      const looted = view(battle({ perspective: 'defender', sheltered: { ...NONE, plastic: 200 } }, { loot_applied: true }), { resources: { ...NONE, mushroom: 90 } })
      expect(fact(looted, 'Ressources pillées')).toMatch(/^90 .* · Protégé par l'abri : 200 /)
      const older = view(battle({ perspective: 'defender' }, { loot_applied: true }))
      expect(fact(older, 'Ressources pillées')).toBe('montant non enregistré')
      const sheltered_only = view(battle({ perspective: 'defender', sheltered: { ...NONE, plastic: 200 } }))
      expect(fact(sheltered_only, 'Ressources pillées')).toMatch(/^aucune · Protégé par l'abri/)
      expect(fact(view(battle({ perspective: 'defender' })), 'Ressources pillées')).toBeNull()
      expect(fact(view(battle({ perspective: 'reinforcement' }, { loot_applied: true })), 'Ressources pillées')).toBeNull()
    })

    it.each([
      [ { started: true, mode: 'occupy' as const }, 'Occupation commencée : la garnison tient le lieu' ],
      [ { ended: 'revolt' as const, mode: null }, 'Fin de l\'occupation : révolte victorieuse' ],
      [ { raid_reason: 'immune' as const, mode: 'occupy' as const }, 'Lieu en répit : l\'attaque s\'est faite en pillage' ],
      [ { resistance_after: 41.6, mode: null }, 'Résistance après la bataille : 42' ],
    ])('gives the first occupation line %o', (occupation, line) => {
      expect(fact(view(battle({}, { occupation })), 'Occupation')).toBe(line)
    })

    it('has no occupation fact for a mode alone', () => {
      expect(fact(view(battle({}, { occupation: { mode: 'raid' } })), 'Occupation')).toBeNull()
    })

    it('lists the relics, the movement met and the wreckage', () => {
      const encounter = { movement_action: 'attack', movement_continued: true, delay_ms: 5 * 60_000, cargo_looted: NONE, cargo_wrecked: NONE }
      const wreckage = {
        created: { plastic: 300, mushroom: 0, plasma: 0 },
        hauled: { plastic: 100, mushroom: 0, plasma: 0 },
        hauled_to: 'return_trip' as const,
        returned_overflow: { plastic: 0, mushroom: 0, plasma: 0 },
        left: { plastic: 200, mushroom: 0, plasma: 0 },
      }
      const model = view(battle({ context: 'ambush', encounter }, {
        relics: [ { code: 'ostrel_prism', name: 'Le Prisme', result: 'stolen', p_theft: 0.5, roll: 0.2 }, { code: 'mother_compass', name: 'La Boussole', result: 'dispersed', p_theft: 0, roll: 0 } ],
        wreckage,
      }))
      expect(fact(model, 'Relique')).toBe('Le Prisme : volée · La Boussole : perdue dans les ruines')
      expect(fact(model, 'Mouvement')).toBe('Les troupes rencontrées poursuivent leur route (retard 5 min)')
      expect(fact(model, 'Épaves')).toMatch(/^Récupéré : 100/)
      expect(fact(view(battle({}, { wreckage: { ...wreckage, hauled: { plastic: 0, mushroom: 0, plasma: 0 } } })), 'Épaves')).toMatch(/^Restent sur la case : 200/)
      expect(fact(view(battle({}, { wreckage: { ...wreckage, hauled: { plastic: 0, mushroom: 0, plasma: 0 }, left: { plastic: 0, mushroom: 0, plasma: 0 } } })), 'Épaves')).toBeNull()
    })

    it('tells what became of the movement met, from each side', () => {
      const encounter = { movement_action: 'attack', movement_continued: true, delay_ms: 5 * 60_000, cargo_looted: NONE, cargo_wrecked: NONE }
      expect(encounterLine('defender', encounter)).toBe('Elles poursuivent leur route (retard 5 min)')
      expect(encounterLine('defender', { ...encounter, movement_continued: false })).toBe('Elles ont été anéanties')
    })
  })

  describe('next steps', () => {
    const wreckage = {
      created: { plastic: 300, mushroom: 0, plasma: 0 },
      hauled: { plastic: 0, mushroom: 0, plasma: 0 },
      hauled_to: null,
      returned_overflow: { plastic: 0, mushroom: 0, plasma: 0 },
      left: { plastic: 200, mushroom: 0, plasma: 0 },
      return_movement_id: 'm7',
    }

    it('offers the attacker to spy, attack again, collect and follow the return, with action, x and y', () => {
      expect(view(battle({}, { wreckage })).actions).toEqual([
        { label: 'Espionner', to: '/city/c1/world/movement/send', search: { action: 'spy', x: 12, y: 40 } },
        { label: 'Attaquer à nouveau', to: '/city/c1/world/movement/send', search: { action: 'attack', x: 12, y: 40 } },
        { label: 'Récupérer les épaves', to: '/city/c1/world/movement/send', search: { action: 'collect', x: 12, y: 40 } },
        { label: 'Suivre le retour', to: '/city/c1/world/movement/m7' },
      ])
    })

    it('draws no send-wizard link without an acting location', () => {
      expect(view(battle({}, { wreckage }), {}, context({ origin: null })).actions).toEqual([])
    })

    it('offers no new attack on a field target or after an encounter', () => {
      expect(view(battle({ target_kind: 'field' })).actions).toEqual([])
      expect(view(battle({ context: 'interception', target_kind: 'movement' })).actions).toEqual([])
    })

    it('offers « Renforcer la défense » only to the defender of an own city that fell', () => {
      const directory = { cities: [ { id: 'c9', name: 'Bourg-Sud', coordinates: { x: 12, y: 40 } } ], outposts: [], allied_cities: [] }
      const lost = battle({ perspective: 'defender', winner: 'attacker' })
      expect(view(lost, {}, context({ directory })).actions).toEqual([ { label: 'Renforcer la défense', to: '/city/c9/base/defense' } ])
      expect(view(lost).actions).toEqual([])
      expect(view({ ...lost, winner: 'defender' }, {}, context({ directory })).actions).toEqual([])
    })
  })

  describe('details', () => {
    it('lists own losses, enemy losses merged by unit, conditions and a folded round table', () => {
      render(<>{view(battle({
        perspective: 'defender',
        winner: 'defender',
        terrain: { id: Terrain.HILLS, defense_multiplier: 1.15 },
        defender_modifiers: { attack: 1, life: 1, fortification: 1.09 },
        casualties_attacker: [ { code: TroopCode.LEGIONNAIRE, count: 3 }, { code: TroopCode.LEGIONNAIRE, count: 2, player_id: 'helper' }, { kind: 'militia', count: 2 } ],
        casualties_defender: [ { kind: 'defense', code: DefenseCode.TURRET, count: 2 }, { kind: 'militia', count: 3 } ],
        round_summaries: [ round(1, { defender_plasma_spent: 12, shield_reduction: 0.12, spore_reduction: 0.05, barbed_wire_reduction: 0.1, decoy_absorbed: 2 }), round(2) ],
      }, { regrown_defenses: [ { code: DefenseCode.MYCELIUM_WALL, count: 2 } ] }), { troops: [ { code: TroopCode.WAR_MACHINE, count: 4 } ] }).details}</>)

      expect(screen.getByRole('list', { name: 'Vos pertes' })).toHaveTextContent('× 4')
      expect(screen.getByRole('list', { name: 'Vos défenses détruites' })).toHaveTextContent('× 2')
      expect(screen.getByText(/^Milice : 3 défenseurs civils tombés/)).toBeInTheDocument()
      expect(screen.getByRole('list', { name: 'Pertes ennemies' })).toHaveTextContent('× 5')
      expect(screen.getByText(/^Milice : 2 défenseurs/)).toBeInTheDocument()
      expect(screen.getByText(/^Stratégies/)).toHaveTextContent(/attaquant : .+ ;\s*défenseur : .+/)
      expect(screen.getByText(/^Terrain :/)).toHaveTextContent('défense ×1,15')
      expect(screen.getByText(/^Modificateurs/)).toHaveTextContent(/attaquant : aucun ;\s*défenseur : \+9 % fortification/)
      expect(screen.getByText(/repoussé/)).toBeInTheDocument()
      expect(screen.getByText(/^Leurres/)).toBeInTheDocument()
      const fold = screen.getByText('Déroulé du combat (2 tours)').closest('details') as HTMLDetailsElement
      expect(fold.open).toBe(false)
      expect(within(fold).getByRole('columnheader', { name: 'Bouclier' })).toBeInTheDocument()
      const [ , first, second ] = within(fold).getAllByRole('row')
      expect(within(first).getAllByRole('cell').map(cell => cell.textContent).slice(3)).toEqual([ '12', '-12 %', '-5 %', '-10 %' ])
      expect(within(second).getAllByRole('cell').map(cell => cell.textContent).slice(3)).toEqual([ '0', '—', '—', '—' ])
    })

    it('says when nobody was lost, and lists destroyed enemy or allied defenses', () => {
      const { unmount } = render(<>{view(battle({ casualties_defender: [ { kind: 'defense', code: DefenseCode.TURRET, count: 2 } ], round_summaries: [ round(1) ], rounds_played: 1 })).details}</>)
      expect(screen.getByText('Aucune perte.')).toBeInTheDocument()
      expect(screen.getByText('Aucune perte ennemie.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Défenses ennemies détruites' })).toBeInTheDocument()
      expect(screen.getByText('Déroulé du combat (1 tour)')).toBeInTheDocument()
      expect(screen.queryByRole('columnheader', { name: 'Bouclier' })).toBeNull()
      unmount()

      render(<>{view(battle({ perspective: 'reinforcement', attacker_modifiers: { attack: 1.09, life: 1 }, casualties_defender: [ { kind: 'defense', code: DefenseCode.TURRET, count: 1 } ] })).details}</>)
      expect(screen.getByRole('heading', { name: 'Défenses alliées détruites' })).toBeInTheDocument()
      expect(screen.getByText(/^Modificateurs/)).toHaveTextContent(/attaquant : \+9 % attaque ;\s*vos renforts : aucun/)
    })

    it('lists the issue, the wreckage section and the relic odds', () => {
      render(<>{view(battle({}, {
        occupied: true,
        loot_applied: true,
        destroyed_temp_outpost: true,
        attacker_retreated: true,
        occupation: { mode: 'occupy', started: true },
        relics: [ { code: 'ostrel_prism', name: 'Le Prisme', result: 'stolen', p_theft: 0.57, roll: 0.31 } ],
        wreckage: {
          created: { plastic: 300, mushroom: 0, plasma: 0 },
          hauled: { plastic: 0, mushroom: 0, plasma: 0 },
          hauled_to: null,
          returned_overflow: { plastic: 0, mushroom: 0, plasma: 0 },
          left: { plastic: 0, mushroom: 0, plasma: 0 },
        },
      })).details}</>)
      const issue = screen.getByRole('heading', { name: 'Issue' }).nextElementSibling as HTMLElement
      expect(within(issue).getAllByRole('listitem').map(item => item.textContent)).toEqual([
        'Occupation réussie',
        'Ordre : Occuper',
        'Occupation commencée : la garnison tient le lieu.',
        'Butin prélevé',
        'Avant-poste temporaire détruit',
        'Retraite de l\'attaquant',
      ])
      expect(screen.getByRole('region', { name: 'Épaves' })).toBeInTheDocument()
      expect(screen.getByText('Le Prisme : volée (risque 57 %, tirage 31 %)')).toBeInTheDocument()
    })

    it('says the horde carried the loot away', () => {
      render(<>{view(battle({ perspective: 'defender' }, { loot_applied: true, world_event: { id: 'e', wave: 1, wave_count: 2, label: 'Nuit' } })).details}</>)
      expect(screen.getByText('Butin emporté par la horde')).toBeInTheDocument()
    })
  })
})
