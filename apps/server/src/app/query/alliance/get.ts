import { GenericQuery } from '#query/generic'
import { AllianceRole } from '#core/alliance/constant/role'
import { AllianceEntity } from '#core/alliance/entity'
import { AllianceError } from '#core/alliance/error'

interface AllianceGetQueryRequest {
  alliance_id: string
}

type AlliancePublicMember = {
  player_id: string
  name: string
  role: AllianceRole
}

interface AllianceGetQueryResponse {
  alliance: AllianceEntity
  member_count: number
  chef: { id: string, name: string } | null
  /** Sorted by role (chef, officers, members), then name (slice 054). */
  members: AlliancePublicMember[]
}

const ROLE_ORDER = Object.values(AllianceRole)

/** Public view of an alliance: name, tag, description, member count, chef and member list. */
export class AllianceGetQuery extends GenericQuery<AllianceGetQueryRequest, AllianceGetQueryResponse> {
  constructor() {
    super({ name: 'alliance:get' })
  }

  protected async get({ alliance_id }: AllianceGetQueryRequest): Promise<AllianceGetQueryResponse> {
    const alliance = await this.repository.alliance.findById(alliance_id)
    if (!alliance) {
      throw new Error(AllianceError.NOT_FOUND)
    }
    const members = await this.repository.alliance.listMembers(alliance.id)
    const players = await this.repository.player.listByIds(members.map(member => member.player_id))
    const name_by_id = new Map(players.map(player => [
      player.id,
      player.name
    ]))
    const listed = members
      .map(member => ({
        player_id: member.player_id,
        name: name_by_id.get(member.player_id) ?? '',
        role: member.role,
      }))
      .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name, 'fr'))
    const chef = listed.find(member => member.role === AllianceRole.CHEF)
    return {
      alliance,
      member_count: members.length,
      chef: chef
        ? {
          id: chef.player_id,
          name: chef.name
        }
        : null,
      members: listed,
    }
  }
}
