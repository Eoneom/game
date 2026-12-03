import { Factory } from '#adapter/factory'
import type {
  FogPort,
  RevealResult,
  ViewerKnowledge,
} from '#app/port/fog'
import { revealWreckage } from '#app/command/wreckage/reveal'
import type { FieldPost } from '#core/troop/post/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WreckageSource } from '#core/wreckage/type'

/**
 * No fog (specs that do not test slice 064): everything known and in view, no field post, troops always go home.
 * Reveals still write the wreckage knowledge they carried before the fog.
 */
export class NeutralFogPort implements FogPort {
  async viewer(player_id: string): Promise<ViewerKnowledge> {
    return {
      player_id,
      member_ids: [ player_id ],
      knowledge: null,
      vision: null,
      vision_sources: [],
      revision_key: '0',
      mapped_count: 0,
      detection_level: 0,
      sightings: async () => [],
    }
  }

  async knowledgeKey(): Promise<string> {
    return 'all'
  }

  async knownCells(): Promise<null> {
    return null
  }

  async reveal({
    player_id,
    cells,
    at,
    wreckage,
    cell_ids: known_ids,
  }: { player_id: string, cells: Coordinates[], at: number, wreckage?: WreckageSource | null, cell_ids?: string[] }): Promise<RevealResult> {
    if (wreckage) {
      const repository = Factory.getRepository()
      const cell_ids: string[] = known_ids ? [ ...known_ids ] : []
      for (const coordinates of known_ids ? [] : cells) {
        cell_ids.push((await repository.cell.getCell({ coordinates })).id)
      }
      await revealWreckage({
        player_ids: [ player_id ],
        cell_ids,
        seen_at: at,
        source: wreckage,
      })
    }
    return {
      newly: new Set(cells.map(cell => `${cell.x}:${cell.y}`)).size,
      sites_found: [],
      contacts: [],
    }
  }

  async onSignup(): Promise<void> {
    return undefined
  }

  async onSettlementChanged(): Promise<void> {
    return undefined
  }

  async onDetectionResearched(): Promise<void> {
    return undefined
  }

  async onIncomingAttack(): Promise<void> {
    return undefined
  }

  async onBattleFinished(): Promise<void> {
    return undefined
  }

  onAllianceJoined(): void {
    return undefined
  }

  async onAllianceDeparture(): Promise<void> {
    return undefined
  }

  async knows(): Promise<boolean> {
    return true
  }

  async postAt(): Promise<FieldPost | null> {
    return null
  }

  async countPosts(): Promise<number> {
    return 0
  }

  async stay(): Promise<FieldPost | null> {
    return null
  }

  async returnHome({ movement }: { movement: { origin: Coordinates } }): Promise<Coordinates | null> {
    return movement.origin
  }

  async onOutpostCreated(): Promise<void> {
    return undefined
  }

  async hidesStack(): Promise<boolean> {
    return false
  }

  async saveReportMap(): Promise<void> {
    return undefined
  }
}
