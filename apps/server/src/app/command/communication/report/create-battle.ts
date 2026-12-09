import type { ReportBattleRelic } from '#core/relic/type'
import { Factory } from '#app/factory'
import { BattleOutcomeFlags } from '#app/command/combat/apply-battle-outcomes'
import { BattleWreckageSettlement } from '#app/command/wreckage/battle'
import type {
  ReportBattleEncounter,
  ReportBattleWreckage,
} from '#core/combat/type/report-battle-metadata'
import { NO_WRECKAGE } from '#core/wreckage/service'
import { BattleEntity } from '#core/combat/entity/battle'
import {
  BattleCasualtyLine,
  BattleStack,
  isTroopStack,
  TroopBattleStack,
} from '#core/combat/type/battle-stack'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { DefenseCode } from '#core/defense/constant/code'
import { MovementEntity } from '#core/troop/movement/entity'
import { Resource } from '#shared/resource'
import { id } from '#shared/identification'

const NOTHING: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

type CreatedBattleReports = {
  attacker_report_id: string
  defender_report_id: string
  reinforcement_reports: { player_id: string; report_id: string }[]
  /** Slice 070: attacker-perspective copies for the other insurgents of a liberation (the owner, or a helper). */
  helper_reports?: { player_id: string; report_id: string }[]
}

/** Troop loss lines of one owner; `owner_id` `null` = the side's own player (lines without `player_id`). */
function troopLossesOf(lines: BattleCasualtyLine[], owner_id: string | null): { code: TroopBattleStack['code']; count: number }[] {
  return lines
    .filter(isTroopStack)
    .filter(line => (line.player_id ?? null) === owner_id)
    .map(line => ({
      code: line.code,
      count: line.count,
    }))
}

/** Owners of the defender reinforcement stacks at battle start (slice 033). */
function reinforcementOwners(stacks: BattleStack[], lines: BattleCasualtyLine[]): string[] {
  const owners = new Set<string>()
  for (const stack of [
    ...stacks,
    ...lines
  ]) {
    if (isTroopStack(stack) && stack.player_id) {
      owners.add(stack.player_id)
    }
  }
  return [ ...owners ]
}

/** The wreckage block one perspective reads: only the hauling side sees its haul (slice 048). */
function wreckageFor(
  wreckage: (BattleWreckageSettlement & { return_movement_id?: string | null }) | undefined,
  side: 'attacker' | 'defender' | 'reinforcement'
): ReportBattleWreckage | undefined {
  if (!wreckage) {
    return undefined
  }
  const hauls = wreckage.hauler?.side === side
  return {
    created: wreckage.created,
    hauled: hauls ? wreckage.hauled : { ...NO_WRECKAGE },
    hauled_to: hauls && wreckage.hauler ? wreckage.hauler.delivery.kind : null,
    returned_overflow: hauls ? wreckage.returned_overflow : { ...NO_WRECKAGE },
    left: wreckage.left,
    ...(side === 'attacker' && wreckage.return_movement_id ? { return_movement_id: wreckage.return_movement_id } : {}),
  }
}

function withWreckage(outcome: BattleOutcomeFlags, wreckage: ReportBattleWreckage | undefined) {
  return wreckage ? {
    ...outcome,
    wreckage,
  } : outcome
}

function withRelics<T extends object>(outcome: T, relics: ReportBattleRelic[]): T & { relics?: ReportBattleRelic[] } {
  return relics.length > 0
    ? {
      ...outcome,
      relics: relics.map(line => ({
        code: line.code,
        name: line.name,
        result: line.result,
        p_theft: line.p_theft,
        roll: line.roll,
      })),
    }
    : outcome
}

export async function createBattleReports({
  battle,
  movement,
  outcome,
  loot,
  sheltered = NOTHING,
  regrown_defenses = [],
  wreckage,
  relics = [],
  horde,
  encounter,
  attacker_helpers = [],
  finished_at,
}: {
  battle: BattleEntity
  movement: MovementEntity
  outcome: BattleOutcomeFlags
  loot: Resource
  /** Resources the defender's shelter kept out of loot (slice 028). */
  sheltered?: Resource
  /** Mycelium walls that grew back (slice 036): shown in the defender's report only. */
  regrown_defenses?: { code: DefenseCode; count: number }[]
  /** Battle wreckage (slice 048), split per perspective. */
  wreckage?: BattleWreckageSettlement & { return_movement_id?: string | null }
  /** Relics of a captured city (slice 050): the attacker sees stolen / dispersed lines, the defender all of them. */
  relics?: ReportBattleRelic[]
  /** Horde battle (slice 053): no Harrow report, a « Nuit des cendres — vague k/n » tag, the loot shown to the host. */
  horde?: { id: string, wave: number, wave_count: number, label: string }
  /** Slice 068 §10: the encounter block of a field battle (`battle.context` ≠ `attack`). */
  encounter?: ReportBattleEncounter
  /** Slice 070: other players on the attacker side (a liberation's owner or helper): an attacker-perspective copy each. */
  attacker_helpers?: string[]
  finished_at: number
}): Promise<CreatedBattleReports> {
  const repository = Factory.getRepository()

  const attacker = await repository.player.get(battle.attacker_player_id)
  const defender = await repository.player.get(battle.defender_player_id)

  const rounds_played = battle.round_summaries.length

  const shared = {
    battle_id: battle.id,
    movement_id: battle.movement_id,
    attacker_player_id: battle.attacker_player_id,
    defender_player_id: battle.defender_player_id,
    attacker_faction_code: attacker.faction_code,
    defender_faction_code: defender.faction_code,
    target_kind: battle.target_kind,
    target_id: battle.target_id,
    winner: battle.winner!,
    attacker_strategy: battle.attacker_strategy,
    defender_strategy: battle.defender_strategy,
    rounds_played,
    outcome,
    casualties_attacker: battle.state_json.cumulative_attacker_losses,
    casualties_defender: battle.state_json.cumulative_defender_losses,
    round_summaries: battle.round_summaries,
    ...(battle.context !== 'attack'
      ? {
        context: battle.context,
        ...(encounter ? { encounter } : {}),
      }
      : {}),
  }

  const attacker_report = ReportEntity.create({
    id: id(),
    type: ReportType.BATTLE,
    was_read: false,
    player_id: battle.attacker_player_id,
    troops: battle.state_json.cumulative_attacker_losses.filter(isTroopStack),
    recorded_at: finished_at,
    origin: movement.origin,
    destination: movement.destination,
    resources: outcome.loot_applied ? loot : NOTHING,
    remaining_resources: NOTHING,
  })

  const defender_report = ReportEntity.create({
    id: id(),
    type: ReportType.BATTLE,
    was_read: false,
    player_id: battle.defender_player_id,
    // Defense losses live in the battle metadata (`casualties_defender` lines with `kind: 'defense'`);
    // reinforcement losses (lines with `player_id`) go to their owners' reports.
    troops: troopLossesOf(battle.state_json.cumulative_defender_losses, null),
    recorded_at: finished_at,
    origin: movement.origin,
    destination: movement.destination,
    // What was taken from the defender: a player's loot (slice 075) or what a horde carried away (slice 053).
    resources: outcome.loot_applied ? loot : NOTHING,
    remaining_resources: NOTHING,
  })

  const tagged = <T extends object>(value: T): T => horde ? {
    ...value,
    world_event: horde,
  } : value

  const owner_ids = reinforcementOwners(
    battle.state_json.defender_stacks,
    battle.state_json.cumulative_defender_losses
  )
  const reinforcement_entries = owner_ids.map(owner_id => ({
    report: ReportEntity.create({
      id: id(),
      type: ReportType.BATTLE,
      was_read: false,
      player_id: owner_id,
      troops: troopLossesOf(battle.state_json.cumulative_defender_losses, owner_id),
      recorded_at: finished_at,
      origin: movement.origin,
      destination: movement.destination,
      resources: NOTHING,
      remaining_resources: NOTHING,
    }),
    metadata: {
      ...shared,
      outcome: tagged(withWreckage(outcome, wreckageFor(wreckage, 'reinforcement'))),
      perspective: ReportPerspective.REINFORCEMENT,
      sheltered: NOTHING,
    },
  }))

  const attacker_metadata = {
    ...shared,
    outcome: tagged(withRelics(withWreckage(outcome, wreckageFor(wreckage, 'attacker')), relics.filter(line => line.result !== 'evacuated'))),
    perspective: ReportPerspective.ATTACKER,
    sheltered: NOTHING,
  }
  const helper_entries = attacker_helpers
    .filter(helper_id => helper_id !== battle.attacker_player_id)
    .map(helper_id => ({
      report: ReportEntity.create({
        id: id(),
        type: ReportType.BATTLE,
        was_read: false,
        player_id: helper_id,
        troops: troopLossesOf(battle.state_json.cumulative_attacker_losses, helper_id),
        recorded_at: finished_at,
        origin: movement.origin,
        destination: movement.destination,
        resources: NOTHING,
        remaining_resources: NOTHING,
      }),
      metadata: attacker_metadata,
    }))

  await repository.report.createBattleReports({
    attacker_report: horde ? null : attacker_report,
    defender_report,
    attacker_metadata,
    defender_metadata: {
      ...shared,
      outcome: {
        ...tagged(withRelics(withWreckage(outcome, wreckageFor(wreckage, 'defender')), relics)),
        ...(regrown_defenses.length > 0 ? { regrown_defenses } : {}),
      },
      perspective: ReportPerspective.DEFENDER,
      sheltered,
    },
    ...(reinforcement_entries.length + helper_entries.length > 0
      ? {
        reinforcement_reports: [
          ...reinforcement_entries,
          ...helper_entries,
        ],
      }
      : {}),
  })

  return {
    attacker_report_id: attacker_report.id,
    defender_report_id: defender_report.id,
    reinforcement_reports: reinforcement_entries.map(entry => ({
      player_id: entry.report.player_id,
      report_id: entry.report.id,
    })),
    ...(helper_entries.length > 0
      ? {
        helper_reports: helper_entries.map(entry => ({
          player_id: entry.report.player_id,
          report_id: entry.report.id,
        })),
      }
      : {}),
  }
}
