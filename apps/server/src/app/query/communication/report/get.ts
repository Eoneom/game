import { GenericQuery } from '#query/generic'
import { TERRAIN_DEFENSE_MULTIPLIER } from '#core/world/constant/terrain'
import { isTerrain } from '#core/world/value/terrain'
import { getPlayerDisplayNames } from '#query/alliance/display-names'
import { NEUTRAL_COMBAT_MODIFIERS } from '#core/combat/type/battle-stack'
import { ReportBattleMetadata } from '#core/combat/type/report-battle-metadata'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { ownSurvivors } from '#core/combat/report-survivors'
import { ReportEntity } from '#core/communication/report/entity'
import { CommunicationError } from '#core/communication/error'
import { ReportType } from '#core/communication/value/report-type'
import {
  ReportSpyDetectedMetadata,
  ReportSpyMetadata,
} from '#core/intel/type'
import { ReportTradeMetadata } from '#core/exchange/type'
import type { ReportExpeditionMetadata } from '#core/expedition/report'
import type { ReportRelicMetadata } from '#core/relic/report'
import type { ReportGuildMetadata } from '#core/guild/report'
import type {
  ReportCaravanMetadata,
  ReportWorldEventMetadata,
} from '#core/world-event/type'
import type { ReportTerraformMetadata } from '#core/terraform/type'
import type { ReportMap } from '#core/world/fog/report'
import type { ReportContact } from '#app/port/repository/map-knowledge'
import type {
  RebaseReason,
  ReportTerritoryPassageMetadata,
  ReportTerritoryPostMetadata,
} from '#core/territory/type'
import type { ReportInterceptionMetadata } from '#core/troop/interception/constant'
import type {
  ReportOccupationMetadata,
  ReportOccupationSabotageMetadata,
} from '#core/occupation/report'
import type { ReportUpkeepMetadata } from '#core/troop/view'

interface CommunicationGetReportQueryRequest {
  player_id: string
  report_id: string
}

export interface CommunicationGetReportQueryResponse {
  report: ReportEntity
  battle?: ReportBattleMetadata
  /** `[TAG] Name` of both sides of a battle report (slice 033). */
  battle_players?: { attacker_name: string, defender_name: string }
  /** `reinforcement` arrival notice: who stationed the troops (slice 033). */
  reinforcement?: { owner_player_id: string, owner_name: string }
  spy?: ReportSpyMetadata
  spy_detected?: ReportSpyDetectedMetadata
  /** `trade` report: one faction exchange fill (slice 035). */
  trade?: ReportTradeView
  /** `expedition` report (slice 049). */
  expedition?: ReportExpeditionMetadata
  /** `relic` report (slice 050). */
  relic?: ReportRelicMetadata
  /** `guild` report (slice 056). */
  guild?: ReportGuildMetadata & { job_id: string | null }
  /** `world_event` report (slice 053). */
  world_event?: ReportWorldEventMetadata & { world_event_id: string }
  /** `caravan` report (slice 053). */
  caravan?: ReportCaravanMetadata
  /** `delivery` report: an ally's resource route trip (slice 061). */
  delivery?: { sender_player_id: string, sender_name: string, route_name: string }
  /** `terraform` report (slice 060). */
  terraform?: ReportTerraformMetadata
  /** `exploration` and `expedition` reports: what the arrival mapped and whether the party stayed (slice 064). */
  map?: ReportMap
  /** `contact` report: whom the player saw for the first time (slice 064). */
  contact?: ReportContact & { other_name: string }
  /** `territory_passage` report: the mover and the passages, nothing else (slice 065). */
  territory_passage?: ReportTerritoryPassageMetadata
  /** `territory_post` report: the post owner and the posts on the player's land (slice 068 §4.4). */
  territory_post?: ReportTerritoryPostMetadata
  /** `interception` report: why the interception failed, where, and whose movement it was (slice 068 §10). */
  interception?: ReportInterceptionMetadata & { target_owner_name: string | null }
  /** `occupation` report: a start, an end or a policy change, with both sides' `[TAG] Name` (slice 070). */
  occupation?: ReportOccupationMetadata & { owner_name: string, occupier_name: string }
  /** `occupation_sabotage` report: the losses of the last 6 h and the resistance trend (slice 070). */
  occupation_sabotage?: ReportOccupationSabotageMetadata & { owner_name: string, occupier_name: string }
  /** `upkeep` report: low reserves, shortage, desertions or supply restored (slice 077). */
  upkeep?: ReportUpkeepMetadata
  /** `rebase` report: why the troops came back (slice 065); old reports read as `outpost_limit`. */
  rebase?: { reason: RebaseReason, claimant: { id: string, name: string, alliance_tag: string | null } | null }
}

export type ReportTradeView = ReportTradeMetadata & {
  counterparty_player_id: string
  counterparty_name: string
}

export class CommunicationGetReportQuery extends GenericQuery<CommunicationGetReportQueryRequest, CommunicationGetReportQueryResponse> {
  constructor() {
    super({ name: 'communication:report:get' })
  }

  protected async get(request: CommunicationGetReportQueryRequest): Promise<CommunicationGetReportQueryResponse> {
    const result = await this.load(request)
    const { report } = result
    if (report.type === ReportType.EXPLORATION || report.type === ReportType.EXPEDITION) {
      const map = await this.repository.map_knowledge?.getReportMap(report.id)
      return map ? {
        ...result,
        map,
      } : result
    }
    if (report.type === ReportType.TERRITORY_PASSAGE) {
      const passage = await this.repository.territory.getPassageReport(report.id)
      return passage
        ? {
          ...result,
          territory_passage: passage.metadata,
        }
        : result
    }
    if (report.type === ReportType.TERRITORY_POST) {
      const post = await this.repository.territory.getPostReport(report.id)
      return post
        ? {
          ...result,
          territory_post: post.metadata,
        }
        : result
    }
    if (report.type === ReportType.OCCUPATION || report.type === ReportType.OCCUPATION_SABOTAGE) {
      const metadata = report.type === ReportType.OCCUPATION
        ? await this.repository.occupation.getReport(report.id)
        : await this.repository.occupation.getSabotageReport(report.id)
      if (!metadata) {
        return result
      }
      const names = await getPlayerDisplayNames([
        metadata.owner_player_id,
        metadata.occupier_player_id,
      ])
      const named = {
        owner_name: names.get(metadata.owner_player_id) ?? '',
        occupier_name: names.get(metadata.occupier_player_id) ?? '',
      }
      return report.type === ReportType.OCCUPATION
        ? {
          ...result,
          occupation: {
            ...(metadata as ReportOccupationMetadata),
            ...named,
          },
        }
        : {
          ...result,
          occupation_sabotage: {
            ...(metadata as ReportOccupationSabotageMetadata),
            ...named,
          },
        }
    }
    if (report.type === ReportType.UPKEEP) {
      const upkeep = await this.repository.player_upkeep.getReport(report.id)
      return upkeep
        ? {
          ...result,
          upkeep,
        }
        : result
    }
    if (report.type === ReportType.INTERCEPTION) {
      const interception = await this.repository.report.getInterceptionByReportId(report.id)
      if (!interception) {
        return result
      }
      const names = interception.target_owner_player_id
        ? await getPlayerDisplayNames([ interception.target_owner_player_id ])
        : new Map<string, string>()
      return {
        ...result,
        interception: {
          ...interception,
          target_owner_name: interception.target_owner_player_id ? names.get(interception.target_owner_player_id) ?? null : null,
        },
      }
    }
    if (report.type === ReportType.REBASE) {
      return {
        ...result,
        rebase: await this.rebaseReason(report.id),
      }
    }
    if (report.type === ReportType.CONTACT) {
      const contact = await this.repository.map_knowledge.getContactReport(report.id)
      if (!contact) {
        return result
      }
      const names = contact.other_player_id ? await getPlayerDisplayNames([ contact.other_player_id ]) : new Map<string, string>()
      return {
        ...result,
        contact: {
          ...contact,
          other_name: contact.other_player_id ? names.get(contact.other_player_id) ?? '' : '',
        },
      }
    }
    return result
  }

  /** The reason row of a `rebase` report with the claimant as `[TAG] Name` parts (slice 065). */
  private async rebaseReason(report_id: string): Promise<NonNullable<CommunicationGetReportQueryResponse['rebase']>> {
    const row = this.repository.territory ? await this.repository.territory.getRebaseReason(report_id) : null
    if (!row || row.reason !== 'territory_claimed' || !row.claimant_player_id) {
      return {
        reason: row?.reason ?? 'outpost_limit',
        claimant: null,
      }
    }
    const [
      players,
      tags,
    ] = await Promise.all([
      this.repository.player.listByIds([ row.claimant_player_id ]),
      this.repository.alliance.listTagsByPlayerIds([ row.claimant_player_id ]),
    ])
    const player = players[0]
    return {
      reason: row.reason,
      claimant: player
        ? {
          id: player.id,
          name: player.name,
          alliance_tag: tags[0]?.tag ?? null,
        }
        : null,
    }
  }

  private async load({
    player_id,
    report_id
  }: CommunicationGetReportQueryRequest): Promise<CommunicationGetReportQueryResponse> {
    const report = await this.repository.report.getById(report_id)
    if (!report.isOwnedBy(player_id)) {
      throw new Error(CommunicationError.REPORT_NOT_OWNER)
    }

    if (report.type === ReportType.SPY || report.type === ReportType.SPY_DETECTED) {
      const metadata = await this.repository.report.getSpyMetadataByReportId(report_id)
      if (!metadata) {
        return { report }
      }
      return report.type === ReportType.SPY
        ? {
          report,
          spy: metadata as ReportSpyMetadata 
        }
        : {
          report,
          spy_detected: metadata as ReportSpyDetectedMetadata 
        }
    }

    if (report.type === ReportType.TRADE) {
      const trade = await this.repository.report.getTradeByReportId(report_id)
      if (!trade) {
        return { report }
      }
      const names = await getPlayerDisplayNames([ trade.counterparty_player_id ])
      return {
        report,
        trade: {
          ...trade.metadata,
          counterparty_player_id: trade.counterparty_player_id,
          counterparty_name: names.get(trade.counterparty_player_id) ?? '',
        },
      }
    }

    if (report.type === ReportType.EXPEDITION) {
      const expedition = await this.repository.report.getExpeditionByReportId(report_id)
      return expedition
        ? {
          report,
          expedition: expedition.metadata,
        }
        : { report }
    }

    if (report.type === ReportType.WORLD_EVENT) {
      const world_event = await this.repository.report.getWorldEventByReportId(report_id)
      return world_event
        ? {
          report,
          world_event: {
            ...world_event.metadata,
            world_event_id: world_event.world_event_id,
          },
        }
        : { report }
    }

    if (report.type === ReportType.GUILD) {
      const guild = await this.repository.report.getGuildByReportId(report_id)
      return guild
        ? {
          report,
          guild: {
            ...guild.metadata,
            job_id: guild.job_id,
          },
        }
        : { report }
    }

    if (report.type === ReportType.CARAVAN) {
      const caravan = await this.repository.report.getCaravanByReportId(report_id)
      return caravan
        ? {
          report,
          caravan,
        }
        : { report }
    }

    if (report.type === ReportType.RELIC) {
      const relic = await this.repository.report.getRelicByReportId(report_id)
      return relic
        ? {
          report,
          relic: relic.metadata,
        }
        : { report }
    }

    if (report.type === ReportType.DELIVERY) {
      const delivery = await this.repository.resource_route.getDeliveryMetadata(report_id)
      if (!delivery) {
        return { report }
      }
      const names = await getPlayerDisplayNames([ delivery.sender_player_id ])
      return {
        report,
        delivery: {
          ...delivery,
          sender_name: names.get(delivery.sender_player_id) ?? '',
        },
      }
    }

    if (report.type === ReportType.TERRAFORM) {
      const terraform = await this.repository.terraform.getReportMetadata(report_id)
      return terraform
        ? {
          report,
          terraform,
        }
        : { report }
    }

    if (report.type === ReportType.REINFORCEMENT) {
      const owner_player_id = await this.repository.report.getReinforcementOwnerByReportId(report_id)
      if (!owner_player_id) {
        return { report }
      }
      const names = await getPlayerDisplayNames([ owner_player_id ])
      return {
        report,
        reinforcement: {
          owner_player_id,
          owner_name: names.get(owner_player_id) ?? '',
        },
      }
    }

    const battle = report.type === ReportType.BATTLE
      ? await this.repository.report.getBattleMetadataByReportId(report_id)
      : null

    if (!battle) {
      return { report }
    }

    const [
      names,
      target_name,
    ] = await Promise.all([
      getPlayerDisplayNames([
        battle.attacker_player_id,
        battle.defender_player_id
      ]),
      this.targetName(battle),
    ])

    return {
      report,
      battle: {
        ...await this.withCombatModifiers({
          battle,
          viewer_id: player_id
        }),
        target_name,
      },
      battle_players: {
        attacker_name: names.get(battle.attacker_player_id) ?? '',
        defender_name: names.get(battle.defender_player_id) ?? '',
      },
    }
  }

  /** Slice 075: the target city's current name; `null` for any other target and for a city that is gone. */
  private async targetName(battle: ReportBattleMetadata): Promise<string | null> {
    if (battle.target_kind !== BattleTargetKind.CITY || !battle.target_id) {
      return null
    }
    const city = await this.repository.city.findById(battle.target_id)
    return city?.name ?? null
  }

  /**
   * A `reinforcement` perspective shows its owner's Arsenal with the host's Fortification (slice 033). Slice 075: the
   * reader's own survivors come from the same state.
   */
  private async withCombatModifiers({
    battle,
    viewer_id
  }: {
    battle: ReportBattleMetadata
    viewer_id: string
  }): Promise<ReportBattleMetadata> {
    const { state_json } = await this.repository.battle.getById(battle.battle_id)
    const defender_modifiers = state_json.defender_modifiers ?? NEUTRAL_COMBAT_MODIFIERS
    const owner_modifiers = battle.perspective === ReportPerspective.REINFORCEMENT
      ? state_json.defender_owner_modifiers?.[viewer_id]
      : undefined
    const terrain = state_json.terrain && isTerrain(state_json.terrain) ? state_json.terrain : null
    return {
      ...battle,
      own_survivors: ownSurvivors({
        state: state_json,
        perspective: battle.perspective,
        attacker_player_id: battle.attacker_player_id,
        defender_player_id: battle.defender_player_id,
        viewer_id,
      }),
      ...(terrain
        ? {
          terrain: {
            id: terrain,
            defense_multiplier: TERRAIN_DEFENSE_MULTIPLIER[terrain],
          },
        }
        : {}),
      attacker_modifiers: state_json.attacker_modifiers ?? NEUTRAL_COMBAT_MODIFIERS,
      defender_modifiers: owner_modifiers
        ? {
          ...owner_modifiers,
          ...(defender_modifiers.fortification !== undefined ? { fortification: defender_modifiers.fortification } : {}),
        }
        : defender_modifiers,
    }
  }
}
