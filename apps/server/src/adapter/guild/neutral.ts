import type {
  GuildPort,
  GuildTransportOutcome,
} from '#app/port/guild'
import { NEUTRAL_GUILD_BONUSES } from '#core/guild/service'
import type { GuildBonuses } from '#core/guild/type'

/** No guild anywhere (specs that do not test guilds). */
export class NeutralGuildPort implements GuildPort {
  async bonuses(): Promise<GuildBonuses> {
    return NEUTRAL_GUILD_BONUSES
  }

  async bonusesOf({ players }: { players: { player_id: string }[] }): Promise<Map<string, GuildBonuses>> {
    return new Map(players.map(({ player_id }) => [
      player_id,
      NEUTRAL_GUILD_BONUSES,
    ]))
  }

  async membershipOf(): Promise<null> {
    return null
  }

  async profile(): Promise<null> {
    return null
  }

  async assertUsable(): Promise<void> {
    return
  }

  async buildingLevel(): Promise<number> {
    return 0
  }

  async relayLevel(): Promise<number> {
    return 0
  }

  async engineerSpeed(): Promise<number> {
    return 1
  }

  async raisedCodes(): Promise<string[]> {
    return []
  }

  async allowsEmptyTransport(): Promise<boolean> {
    return false
  }

  async allowsReinforce(): Promise<boolean> {
    return false
  }

  async onTransportArrived(): Promise<GuildTransportOutcome | null> {
    return null
  }

  async onCollected(): Promise<boolean> {
    return false
  }

  async onStationed(): Promise<void> {
    return
  }

  async isDelivery(): Promise<boolean> {
    return false
  }

  async onDeliveryLost(): Promise<void> {
    return
  }

  async onAttackFinished(): Promise<void> {
    return
  }

  async onSpySucceeded(): Promise<void> {
    return
  }

  async onExpeditionResolved(): Promise<void> {
    return
  }

  async onExploreArrived(): Promise<void> {
    return
  }

  async onDefensesLost(): Promise<Record<string, never>> {
    return {}
  }
}
