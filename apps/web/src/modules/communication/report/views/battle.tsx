import React from 'react'
import type { ReportBattleMetadata, TroopCode } from '@eoneom/api-client'
import { battleOutcome } from '@server-core/communication/report/outcome'

import { Report } from '#types'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceLabel } from '#ui/resource/resource-label'
import { ResourceList } from '#ui/resource/resource-list'
import { PlayerLink } from '#player/link'
import { FactionTranslations } from '#faction/translations'
import { CombatStrategyLabels } from '#movement/translations'
import { movementListPath, movementSendPath } from '#movement/navigation'
import { isWreckageEmpty } from '#map/wreckage'
import { formatInteger } from '#helpers/number'
import { OCCUPATION_END_LABELS } from '#occupation/format'
import {
  confederationDefenseLines,
  defenseLosses,
  encounterLine,
  formatBattleTerrain,
  formatCombatModifiers,
  formatShieldReduction,
  regrowthLines,
} from '#communication/report/translations'
import { battleOccupationLines, militiaLossLine } from '#communication/report/occupation-details'
import { BattleWreckageSection } from '#communication/report/wreckage'
import { battleRelicLines } from '#communication/report/relic-details'
import {
  hasResources,
  placePhrase,
  plural,
  ReportAction,
  ReportBuilder,
  ReportFact,
  ReportTone,
  ReportTroopList,
  resolvePlace,
  sumCounts,
} from '#communication/report/layout'

type Battle = ReportBattleMetadata
type Perspective = Battle['perspective']
type Outcome = ReturnType<typeof battleOutcome>
type LossLine = Battle['casualties_defender'][number]
type Verdicts = Record<Outcome, string>

const DRAW = 'Combat indécis'

/** Verdicts per context and perspective (§3.2); a horde wave has its own. */
const VERDICTS: Record<NonNullable<Battle['context']>, Partial<Record<Perspective, Verdicts>>> = {
  attack: {
    attacker: { victory: 'Victoire', defeat: 'Défaite', draw: DRAW },
    defender: { victory: 'Attaque repoussée', defeat: 'Défense percée', draw: DRAW },
    reinforcement: { victory: 'Attaque repoussée avec vos renforts', defeat: 'Vos renforts ont été battus', draw: DRAW },
  },
  interception: {
    attacker: { victory: 'Interception réussie', defeat: 'Interception repoussée', draw: DRAW },
    defender: { victory: 'Vos troupes ont forcé le passage', defeat: 'Vos troupes ont été interceptées', draw: DRAW },
  },
  ambush: {
    attacker: { victory: 'Embuscade réussie', defeat: 'Embuscade repoussée', draw: DRAW },
    defender: { victory: 'Vos troupes ont forcé le passage', defeat: 'Vos troupes sont tombées dans une embuscade', draw: DRAW },
  },
  revolt: {
    attacker: { victory: 'Révolte victorieuse', defeat: 'Révolte écrasée', draw: 'Révolte indécise' },
    defender: { victory: 'Révolte écrasée', defeat: 'Votre garnison a été chassée', draw: 'Révolte indécise' },
  },
  liberation: {
    attacker: { victory: 'Libération réussie', defeat: 'Libération repoussée', draw: DRAW },
    defender: { victory: 'Libération repoussée', defeat: 'Votre garnison a été chassée', draw: DRAW },
  },
}

const contextOf = (battle: Battle): NonNullable<Battle['context']> => battle.context ?? 'attack'

const isEncounter = (battle: Battle): boolean => battle.context === 'interception' || battle.context === 'ambush'

/** The verdict that opens the Headline. */
const battleVerdict = (battle: Battle): string => {
  const outcome = battleOutcome(battle)
  const horde = battle.outcome.world_event
  if (horde && battle.perspective !== 'attacker') {
    const wave = `Vague ${horde.wave}/${horde.wave_count}`
    return outcome === 'victory' ? `${wave} repoussée` : outcome === 'defeat' ? `${wave} : la horde a percé` : `${wave} contenue`
  }
  const table = VERDICTS[contextOf(battle)]
  // Only an attack has a reinforcement row; elsewhere a reinforcement reads as the defender.
  const verdict = (table[battle.perspective] ?? table.defender as Verdicts)[outcome]
  // The reader's troops were wiped out in a field encounter.
  const wiped = isEncounter(battle) && battle.perspective === 'defender' && outcome === 'defeat' && battle.encounter?.movement_continued === false
  return wiped ? `${verdict} et anéanties` : verdict
}

const isOwnDefenderLine = (line: LossLine): boolean => !('player_id' in line && line.player_id)

/** `E`, `L` and `S` of §3.2; `survivors` is `null` without `own_survivors`. */
const battleNumbers = (report: Report, battle: Battle) => {
  const enemy = battle.perspective === 'attacker' ? battle.casualties_defender : battle.casualties_attacker
  const lost = battle.perspective === 'attacker'
    ? sumCounts(battle.casualties_attacker)
    : battle.perspective === 'defender'
      ? sumCounts(battle.casualties_defender.filter(isOwnDefenderLine))
      : sumCounts(report.troops)
  return {
    enemy_fallen: sumCounts(enemy),
    lost,
    survivors: battle.own_survivors ? sumCounts(battle.own_survivors) : null,
  }
}

const bilan = (battle: Battle, enemy_fallen: number, lost: number): string => {
  if (battle.winner === 'draw') return 'l\'attaquant se replie'
  if (enemy_fallen === 0 && lost === 0) return 'aucun combat'
  return `${plural(enemy_fallen, 'ennemi éliminé', 'ennemis éliminés', 'aucun ennemi éliminé')}, ${plural(lost, 'perte', 'pertes', 'aucune perte')}`
}

const battleTone = (battle: Battle): ReportTone => {
  const outcome = battleOutcome(battle)
  if (outcome === 'victory') return 'success'
  if (outcome === 'draw') return 'neutral'
  return battle.perspective === 'attacker' ? 'failure' : 'alert'
}

/** « Vos troupes »: engaged, lost and survivors when the battle state is known, else the losses only. */
const ownTroopsFact = (battle: Battle, lost: number, survivors: number | null): string => {
  const lost_words = `${formatInteger(lost)} perdue${lost > 1 ? 's' : ''}`
  if (survivors === null) return lost_words
  const engaged = formatInteger(survivors + lost)
  const kept = formatInteger(survivors)
  if (battle.perspective === 'attacker') return `${engaged} engagées · ${lost_words} · ${kept} survivantes`
  if (battle.perspective === 'defender') return `${engaged} en défense · ${lost_words} · ${kept} restantes`
  return `${engaged} en renfort · ${lost_words} · ${kept} restantes`
}

const adversaryFact = (report: Report, battle: Battle): React.ReactNode | null => {
  const horde = battle.outcome.world_event
  if (horde) return <>La horde — {horde.label}</>
  const players = report.battle_players
  if (!players) return null
  const attacker = <PlayerLink id={battle.attacker_player_id} name={players.attacker_name} />
  const defender = <PlayerLink id={battle.defender_player_id} name={players.defender_name} />
  if (battle.perspective === 'reinforcement') return <>{attacker} contre {defender}</>
  const other = battle.perspective === 'attacker'
    ? { link: defender, faction: battle.defender_faction_code }
    : { link: attacker, faction: battle.attacker_faction_code }
  return <>{other.link} · {FactionTranslations[other.faction]?.name}</>
}

const lootFact = (report: Report, battle: Battle): ReportFact | null => {
  if (battle.perspective === 'attacker') {
    return hasResources(report.resources) ? { label: 'Butin', value: <ResourceList amounts={report.resources} /> } : null
  }
  if (battle.perspective !== 'defender') return null
  const looted = hasResources(report.resources)
    ? <ResourceList amounts={report.resources} />
    // A defender report written before slice 075 never recorded the amount.
    : battle.outcome.loot_applied ? 'montant non enregistré' : null
  const sheltered = hasResources(battle.sheltered) ? <>Protégé par l&apos;abri : <ResourceList amounts={battle.sheltered} /></> : null
  if (!looted && !sheltered) return null
  return {
    label: 'Ressources pillées',
    value: <>{looted ?? 'aucune'}{sheltered ? <> · {sheltered}</> : null}</>,
  }
}

/** The first occupation line that applies; the others stay in the details. */
const occupationFact = (occupation: Battle['outcome']['occupation']): string | null => {
  if (!occupation) return null
  if (occupation.started) return 'Occupation commencée : la garnison tient le lieu'
  if (occupation.ended) return `Fin de l'occupation : ${OCCUPATION_END_LABELS[occupation.ended].toLowerCase()}`
  if (occupation.raid_reason === 'immune') return 'Lieu en répit : l\'attaque s\'est faite en pillage'
  if (occupation.resistance_after !== undefined) return `Résistance après la bataille : ${Math.round(occupation.resistance_after)}`
  return null
}

const RELIC_RESULT = { stolen: 'volée', evacuated: 'évacuée', dispersed: 'perdue dans les ruines' } as const

const wreckageFact = (battle: Battle): React.ReactNode | null => {
  const wreckage = battle.outcome.wreckage
  if (!wreckage) return null
  if (!isWreckageEmpty(wreckage.hauled)) return <>Récupéré : <ResourceList amounts={wreckage.hauled} /></>
  if (!isWreckageEmpty(wreckage.left)) return <>Restent sur la case : <ResourceList amounts={wreckage.left} /></>
  return null
}

/** Troop lines of several owners, merged by code (the list keys rows by unit). */
const mergeTroopLines = (lines: LossLine[]): { code: TroopCode, count: number }[] => {
  const merged = new Map<TroopCode, number>()
  for (const line of lines) {
    if (line.kind === 'defense' || line.kind === 'militia') continue
    merged.set(line.code, (merged.get(line.code) ?? 0) + line.count)
  }
  return [ ...merged ].map(([ code, count ]) => ({ code, count }))
}

const RoundTable: React.FC<{ battle: Battle }> = ({ battle }) => {
  const rows = battle.round_summaries
  const has_plasma = rows.some(row => (row.defender_plasma_spent ?? 0) > 0)
  const has_shield = rows.some(row => (row.shield_reduction ?? 0) > 0)
  const has_spores = rows.some(row => (row.spore_reduction ?? 0) > 0)
  const has_barbed_wire = rows.some(row => (row.barbed_wire_reduction ?? 0) > 0)
  return (
    <details>
      <summary className="cursor-pointer text-amber">Déroulé du combat ({plural(battle.rounds_played, 'tour', 'tours')})</summary>
      <table className="mt-2 w-full text-body">
        <thead>
          <tr>
            <th scope="col">Tour</th>
            <th scope="col">Att. (attaque / vie)</th>
            <th scope="col">Déf. (attaque / vie)</th>
            {has_plasma && <th scope="col"><ResourceLabel resource="plasma">dépensé</ResourceLabel></th>}
            {has_shield && <th scope="col">Bouclier</th>}
            {has_spores && <th scope="col">Spores</th>}
            {has_barbed_wire && <th scope="col">Barbelés</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.round}>
              <td>{row.round}</td>
              <td>{formatInteger(row.attacker_attack_pool)} / {formatInteger(row.attacker_life_pool)}</td>
              <td>{formatInteger(row.defender_attack_pool)} / {formatInteger(row.defender_life_pool)}</td>
              {has_plasma && <td>{formatInteger(row.defender_plasma_spent ?? 0)}</td>}
              {has_shield && <td>{formatShieldReduction(row.shield_reduction) ?? '—'}</td>}
              {has_spores && <td>{formatShieldReduction(row.spore_reduction) ?? '—'}</td>}
              {has_barbed_wire && <td>{formatShieldReduction(row.barbed_wire_reduction) ?? '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

const BattleDetails: React.FC<{ report: Report, battle: Battle, now: number }> = ({ report, battle, now }) => {
  const defender_side = battle.perspective !== 'attacker'
  const own_defenses = battle.perspective === 'defender' ? defenseLosses(battle.casualties_defender) : []
  const own_militia = battle.perspective === 'defender' ? militiaLossLine(battle.casualties_defender) : null
  const enemy_lines = battle.perspective === 'attacker' ? battle.casualties_defender : battle.casualties_attacker
  const enemy_troops = mergeTroopLines(enemy_lines)
  const enemy_militia = militiaLossLine(enemy_lines)
  // Destroyed defenses are the defender's: the enemy's for the attacker, the host's for a reinforcement.
  const destroyed_defenses = battle.perspective === 'defender' ? [] : defenseLosses(battle.casualties_defender)
  const attacker_modifiers = formatCombatModifiers(battle.attacker_modifiers)
  const defender_modifiers = formatCombatModifiers(battle.defender_modifiers)
  const regrowth = battle.perspective === 'defender' ? regrowthLines(battle.outcome.regrown_defenses) : []
  const issue = [
    battle.outcome.occupied ? 'Occupation réussie' : null,
    ...battleOccupationLines(battle.outcome.occupation, now),
    battle.outcome.loot_applied ? (battle.outcome.world_event ? 'Butin emporté par la horde' : 'Butin prélevé') : null,
    battle.outcome.destroyed_temp_outpost ? 'Avant-poste temporaire détruit' : null,
    battle.outcome.attacker_retreated ? 'Retraite de l\'attaquant' : null,
  ].filter((line): line is string => line !== null)
  const relic_lines = battleRelicLines(battle.outcome.relics)
  return (
    <>
      <h2 className="details-section">Vos pertes</h2>
      {report.troops.length > 0 && <ReportTroopList lines={report.troops} own label="Vos pertes" />}
      {own_defenses.length > 0 && <ReportTroopList lines={own_defenses.map(line => ({ kind: 'defense' as const, ...line }))} own label="Vos défenses détruites" />}
      {own_militia && <p>{own_militia}</p>}
      {report.troops.length === 0 && own_defenses.length === 0 && !own_militia && <p>Aucune perte.</p>}
      <h2 className="details-section">Pertes ennemies</h2>
      {enemy_troops.length > 0 && <ReportTroopList lines={enemy_troops} own={false} label="Pertes ennemies" />}
      {enemy_militia && <p>{enemy_militia}</p>}
      {enemy_troops.length === 0 && !enemy_militia && <p>Aucune perte ennemie.</p>}
      {destroyed_defenses.length > 0 && (
        <>
          <h2 className="details-section">{defender_side ? 'Défenses alliées détruites' : 'Défenses ennemies détruites'}</h2>
          <ReportTroopList lines={destroyed_defenses.map(line => ({ kind: 'defense' as const, ...line }))} own={false} />
        </>
      )}
      <h2 className="details-section">Conditions</h2>
      <p>
        Stratégies — attaquant : {CombatStrategyLabels[battle.attacker_strategy]} ;
        défenseur : {CombatStrategyLabels[battle.defender_strategy]}
      </p>
      {battle.terrain && <p>{formatBattleTerrain(battle.terrain)}</p>}
      {(attacker_modifiers || defender_modifiers) && (
        <p>
          Modificateurs — attaquant : {attacker_modifiers ?? 'aucun'} ;
          {battle.perspective === 'reinforcement' ? ' vos renforts' : ' défenseur'} : {defender_modifiers ?? 'aucun'}
        </p>
      )}
      {regrowth.map(line => <p key={line}>{line}</p>)}
      {confederationDefenseLines(battle.round_summaries).map(line => <p key={line}>{line}</p>)}
      <RoundTable battle={battle} />
      {issue.length > 0 && (
        <>
          <h2 className="details-section">Issue</h2>
          <ul>{issue.map(line => <li key={line}>{line}</li>)}</ul>
        </>
      )}
      {battle.outcome.wreckage && <BattleWreckageSection wreckage={battle.outcome.wreckage} report={report} />}
      {relic_lines.length > 0 && (
        <>
          <h2 className="details-section">Reliques</h2>
          <ul>{relic_lines.map(line => <li key={line}>{line}</li>)}</ul>
        </>
      )}
    </>
  )
}

/** `battle` (024, 033, 048, 050, 053, 068, 070): slice 075 §3.2. */
export const battleView: ReportBuilder = (report, context) => {
  const battle = report.battle
  if (!battle) return null
  const { enemy_fallen, lost, survivors } = battleNumbers(report, battle)
  const outcome = battleOutcome(battle)
  const encounter = isEncounter(battle)
  const place = resolvePlace(report.destination, context.directory, {
    name: battle.target_name,
    outpost: battle.target_kind === 'outpost',
  })
  const where = encounter ? <>en <CoordinatesLink coordinates={report.destination} /></> : placePhrase(place)

  const relics = (battle.outcome.relics ?? []).map(line => `${line.name} : ${RELIC_RESULT[line.result]}`)
  const occupation = occupationFact(battle.outcome.occupation)
  const adversary = adversaryFact(report, battle)
  const loot = lootFact(report, battle)
  const wreckage = wreckageFact(battle)
  const facts: (ReportFact | null)[] = [
    adversary ? { label: 'Adversaire', value: adversary } : null,
    { label: 'Vos troupes', value: ownTroopsFact(battle, lost, survivors) },
    enemy_fallen > 0 ? { label: 'Pertes ennemies', value: plural(enemy_fallen, 'unité', 'unités') } : null,
    loot,
    occupation ? { label: 'Occupation', value: occupation } : null,
    relics.length > 0 ? { label: 'Relique', value: relics.join(' · ') } : null,
    battle.encounter ? { label: 'Mouvement', value: encounterLine(battle.perspective, battle.encounter) } : null,
    wreckage ? { label: 'Épaves', value: wreckage } : null,
  ]

  const { origin } = context
  const target = { x: report.destination.x, y: report.destination.y }
  const own_city = context.directory.cities.find(city => city.coordinates.x === target.x && city.coordinates.y === target.y)
  const actions: (ReportAction | null)[] = [
    origin && battle.perspective === 'attacker' && contextOf(battle) === 'attack' && (battle.target_kind === 'city' || battle.target_kind === 'outpost')
      ? { label: 'Espionner', to: movementSendPath(origin), search: { action: 'spy', ...target } }
      : null,
    origin && battle.perspective === 'attacker' && contextOf(battle) === 'attack' && (battle.target_kind === 'city' || battle.target_kind === 'outpost')
      ? { label: 'Attaquer à nouveau', to: movementSendPath(origin), search: { action: 'attack', ...target } }
      : null,
    battle.perspective === 'defender' && outcome === 'defeat' && own_city
      ? { label: 'Renforcer la défense', to: `/city/${own_city.id}/base/defense` }
      : null,
    origin && battle.outcome.wreckage && !isWreckageEmpty(battle.outcome.wreckage.left)
      ? { label: 'Récupérer les épaves', to: movementSendPath(origin), search: { action: 'collect', ...target } }
      : null,
    origin && battle.perspective === 'attacker' && battle.outcome.wreckage?.return_movement_id
      ? { label: 'Suivre le retour', to: `${movementListPath(origin)}/${battle.outcome.wreckage.return_movement_id}` }
      : null,
  ]

  return {
    headline: <>{battleVerdict(battle)} {where} : {bilan(battle, enemy_fallen, lost)}</>,
    tone: battleTone(battle),
    facts: facts.filter((fact): fact is ReportFact => fact !== null),
    actions: actions.filter((action): action is ReportAction => action !== null),
    details: <BattleDetails report={report} battle={battle} now={context.now} />,
  }
}
