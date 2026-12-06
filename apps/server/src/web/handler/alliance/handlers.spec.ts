import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import {
  applyToAlliance,
  withdrawAllianceApplication,
} from '#app/command/alliance/apply'
import {
  acceptAllianceApplication,
  refuseAllianceApplication,
} from '#app/command/alliance/answer-application'
import { inviteToAlliance } from '#app/command/alliance/invite'
import {
  acceptAllianceInvitation,
  refuseAllianceInvitation,
} from '#app/command/alliance/answer-invitation'
import {
  setAllianceMemberRole,
  transferAllianceLeadership,
} from '#app/command/alliance/roles'
import {
  dissolveAlliance,
  kickAllianceMember,
  leaveAlliance,
} from '#app/command/alliance/depart'
import { createAlliance } from '#app/command/alliance/create'
import { updateAllianceDescription } from '#app/command/alliance/update-description'
import { AllianceGetQuery } from '#query/alliance/get'
import { AllianceMineQuery } from '#query/alliance/mine'
import { AllianceSearchQuery } from '#query/alliance/search'
import { AllianceRole } from '#core/alliance/constant/role'
import { AllianceEntity } from '#core/alliance/entity'
import type {
  AllianceApplication,
  AllianceInvitation,
  AllianceMember,
} from '#core/alliance/type'
import { FactionCode } from '#core/faction/constant/code'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
} from '#web/test-support/handler'
import {
  allianceAcceptApplicationHandler,
  allianceApplyHandler,
  allianceListApplicationHandler,
  allianceRefuseApplicationHandler,
  allianceWithdrawApplicationHandler,
} from './application'
import {
  allianceAcceptInvitationHandler,
  allianceInviteHandler,
  allianceListInvitationHandler,
  allianceRefuseInvitationHandler,
} from './invitation'
import {
  allianceKickHandler,
  allianceLeaveHandler,
  allianceSetRoleHandler,
  allianceTransferLeadershipHandler,
} from './member'
import {
  allianceGetHandler,
  allianceMineHandler,
  allianceSearchHandler,
} from './get'
import {
  allianceCreateHandler,
  allianceDissolveHandler,
  allianceUpdateDescriptionHandler,
} from './create'

vi.mock('#app/command/alliance/apply')
vi.mock('#app/command/alliance/answer-application')
vi.mock('#app/command/alliance/invite')
vi.mock('#app/command/alliance/answer-invitation')
vi.mock('#app/command/alliance/roles')
vi.mock('#app/command/alliance/depart')
vi.mock('#app/command/alliance/create')
vi.mock('#app/command/alliance/update-description')

const alliance = (id: string, name: string, tag: string) => AllianceEntity.create({
  id,
  name,
  tag,
  description: 'Hello',
  faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
  created_at: 10,
})

const OURS = alliance('alliance-ours', 'Wardens', 'WRD')
const THEIRS = alliance('alliance-theirs', 'Drifters', 'DRF')

/** Alliance and player tables for the real list queries. */
function installStore({
  members = [],
  applications = [],
  invitations = [],
}: {
  members?: AllianceMember[]
  applications?: AllianceApplication[]
  invitations?: AllianceInvitation[]
}) {
  const alliances = [ OURS, THEIRS ]
  const names: Record<string, string> = {
    'player-applicant': 'Applicant',
    'player-inviter': 'Inviter',
  }
  vi.spyOn(Factory, 'getRepository').mockReturnValue({
    alliance: {
      findMembership: async (player_id: string) => members.find(member => member.player_id === player_id) ?? null,
      listApplicationsForPlayer: async (player_id: string) => applications.filter(entry => entry.player_id === player_id),
      listApplicationsForAlliance: async (alliance_id: string) => applications.filter(entry => entry.alliance_id === alliance_id),
      findById: async (id: string) => alliances.find(entry => entry.id === id) ?? null,
      listPendingInvitationsForPlayer: async ({
        player_id,
        now,
      }: { player_id: string, now: number }) => invitations.filter(entry => entry.player_id === player_id && entry.expires_at > now),
    },
    player: {
      listByIds: async (ids: string[]) => ids.filter(id => id in names).map(id => ({
        id,
        name: names[id],
      })),
    },
  } as unknown as Repository)
}

const application = (overrides: Partial<AllianceApplication>): AllianceApplication => ({
  id: 'app-1',
  alliance_id: OURS.id,
  player_id: 'player-applicant',
  message: 'Let me in',
  created_at: 100,
  ...overrides,
})

describe('alliance handlers (slice 033)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  describe('applications', () => {
    it('applies to an alliance with a message and answers the application id', async () => {
      vi.mocked(applyToAlliance).mockResolvedValue({ application_id: 'app-9' })
      const call = await callHandler(allianceApplyHandler, {
        params: { alliance_id: OURS.id },
        body: { message: 'Hi' },
      })
      expect(applyToAlliance).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        alliance_id: OURS.id,
        message: 'Hi',
      })
      expect(call.body).toEqual({
        status: 'ok',
        data: { application_id: 'app-9' },
      })
    })

    it('lists the received applications to an officer, and the sent ones to everyone', async () => {
      installStore({
        members: [
          {
            alliance_id: OURS.id,
            player_id: HANDLER_PLAYER_ID,
            role: AllianceRole.OFFICIER,
            joined_at: 0,
          },
        ],
        applications: [
          application({}),
          application({
            id: 'app-unknown',
            player_id: 'player-gone',
            message: null,
          }),
          application({
            id: 'app-sent',
            alliance_id: THEIRS.id,
            player_id: HANDLER_PLAYER_ID,
            created_at: 200,
          }),
          application({
            id: 'app-dissolved',
            alliance_id: 'alliance-dissolved',
            player_id: HANDLER_PLAYER_ID,
          }),
        ],
      })
      const call = await callHandler(allianceListApplicationHandler)

      expect(call.body).toEqual({
        status: 'ok',
        data: {
          received: [
            {
              id: 'app-1',
              player: {
                id: 'player-applicant',
                name: 'Applicant',
              },
              message: 'Let me in',
              created_at: 100,
            },
            {
              id: 'app-unknown',
              player: {
                id: 'player-gone',
                name: '',
              },
              message: null,
              created_at: 100,
            },
          ],
          sent: [
            {
              id: 'app-sent',
              alliance: {
                id: THEIRS.id,
                name: 'Drifters',
                tag: 'DRF',
              },
              message: 'Let me in',
              created_at: 200,
            },
          ],
        },
      })
    })

    it('shows no received application to a plain member or a player without alliance', async () => {
      const applications = [ application({}) ]
      installStore({
        members: [
          {
            alliance_id: OURS.id,
            player_id: HANDLER_PLAYER_ID,
            role: AllianceRole.MEMBRE,
            joined_at: 0,
          },
        ],
        applications,
      })
      const member = await callHandler(allianceListApplicationHandler)
      expect(member.body).toEqual({
        status: 'ok',
        data: {
          received: [],
          sent: [],
        },
      })

      vi.restoreAllMocks()
      installStore({ applications })
      expect((await callHandler(allianceListApplicationHandler)).body).toEqual(member.body)
    })

    it('accepts, refuses and withdraws an application by id', async () => {
      const params = { application_id: 'app-1' }
      for (const [ handler, command ] of [
        [ allianceAcceptApplicationHandler, acceptAllianceApplication ],
        [ allianceRefuseApplicationHandler, refuseAllianceApplication ],
        [ allianceWithdrawApplicationHandler, withdrawAllianceApplication ],
      ] as const) {
        expect((await callHandler(handler, { params })).body).toEqual({ status: 'ok' })
        expect(command).toHaveBeenCalledWith({
          player_id: HANDLER_PLAYER_ID,
          application_id: 'app-1',
        })
        await callHandler(handler)
        expect(vi.mocked(command).mock.calls[1][0].application_id).toBe('')
      }
    })

    it('passes a failing command to the error middleware', async () => {
      const error = new Error('alliance:application-not-found')
      vi.mocked(acceptAllianceApplication).mockRejectedValue(error)
      vi.mocked(applyToAlliance).mockRejectedValue(error)
      expect((await callHandler(allianceAcceptApplicationHandler)).error).toBe(error)
      expect((await callHandler(allianceApplyHandler)).error).toBe(error)
      expect((await callHandler(allianceListApplicationHandler, {}, {})).error).toBeInstanceOf(Error)
      expect((await callHandler(allianceRefuseApplicationHandler, {}, {})).error).toBeInstanceOf(Error)
      expect((await callHandler(allianceWithdrawApplicationHandler, {}, {})).error).toBeInstanceOf(Error)
    })
  })

  describe('invitations', () => {
    it('invites a player by name', async () => {
      vi.mocked(inviteToAlliance).mockResolvedValue({ invitation_id: 'inv-1' })
      const call = await callHandler(allianceInviteHandler, { body: { player_name: 'Someone' } })
      expect(inviteToAlliance).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        player_name: 'Someone',
      })
      expect(call.body).toEqual({
        status: 'ok',
        data: { invitation_id: 'inv-1' },
      })
    })

    it('lists the pending invitations of alliances that still exist', async () => {
      installStore({
        invitations: [
          {
            id: 'inv-1',
            alliance_id: OURS.id,
            player_id: HANDLER_PLAYER_ID,
            invited_by: 'player-inviter',
            created_at: 1,
            expires_at: Number.MAX_SAFE_INTEGER,
          },
          {
            id: 'inv-anonymous',
            alliance_id: THEIRS.id,
            player_id: HANDLER_PLAYER_ID,
            invited_by: 'player-gone',
            created_at: 2,
            expires_at: Number.MAX_SAFE_INTEGER,
          },
          {
            id: 'inv-dissolved',
            alliance_id: 'alliance-dissolved',
            player_id: HANDLER_PLAYER_ID,
            invited_by: 'player-inviter',
            created_at: 3,
            expires_at: Number.MAX_SAFE_INTEGER,
          },
          {
            id: 'inv-expired',
            alliance_id: OURS.id,
            player_id: HANDLER_PLAYER_ID,
            invited_by: 'player-inviter',
            created_at: 4,
            expires_at: 5,
          },
        ],
      })
      const call = await callHandler(allianceListInvitationHandler)
      expect(call.body).toEqual({
        status: 'ok',
        data: {
          invitations: [
            {
              id: 'inv-1',
              alliance: {
                id: OURS.id,
                name: 'Wardens',
                tag: 'WRD',
              },
              invited_by: {
                id: 'player-inviter',
                name: 'Inviter',
              },
              created_at: 1,
              expires_at: Number.MAX_SAFE_INTEGER,
            },
            {
              id: 'inv-anonymous',
              alliance: {
                id: THEIRS.id,
                name: 'Drifters',
                tag: 'DRF',
              },
              invited_by: {
                id: 'player-gone',
                name: '',
              },
              created_at: 2,
              expires_at: Number.MAX_SAFE_INTEGER,
            },
          ],
        },
      })
    })

    it('accepts and refuses an invitation by id', async () => {
      const params = { invitation_id: 'inv-1' }
      for (const [ handler, command ] of [
        [ allianceAcceptInvitationHandler, acceptAllianceInvitation ],
        [ allianceRefuseInvitationHandler, refuseAllianceInvitation ],
      ] as const) {
        expect((await callHandler(handler, { params })).body).toEqual({ status: 'ok' })
        expect(command).toHaveBeenCalledWith({
          player_id: HANDLER_PLAYER_ID,
          invitation_id: 'inv-1',
        })
        await callHandler(handler)
        expect(vi.mocked(command).mock.calls[1][0].invitation_id).toBe('')
        expect((await callHandler(handler, {}, {})).error).toBeInstanceOf(Error)
      }
      expect((await callHandler(allianceInviteHandler, {}, {})).error).toBeInstanceOf(Error)
      expect((await callHandler(allianceListInvitationHandler, {}, {})).error).toBeInstanceOf(Error)
    })
  })

  describe('members', () => {
    it('sets a role, transfers the leadership, kicks and leaves', async () => {
      expect((await callHandler(allianceSetRoleHandler, {
        params: { player_id: SOME_ID },
        body: { role: AllianceRole.OFFICIER },
      })).body).toEqual({ status: 'ok' })
      expect(setAllianceMemberRole).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        target_player_id: SOME_ID,
        role: AllianceRole.OFFICIER,
      })
      expect((await callHandler(allianceTransferLeadershipHandler, { body: { player_id: SOME_ID } })).body).toEqual({ status: 'ok' })
      expect(transferAllianceLeadership).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        target_player_id: SOME_ID,
      })
      expect((await callHandler(allianceKickHandler, { params: { player_id: SOME_ID } })).body).toEqual({ status: 'ok' })
      expect(kickAllianceMember).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        target_player_id: SOME_ID,
      })
      expect((await callHandler(allianceLeaveHandler)).body).toEqual({ status: 'ok' })
      expect(leaveAlliance).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
    })

    it('reads missing params as empty and passes errors on', async () => {
      await callHandler(allianceSetRoleHandler)
      await callHandler(allianceKickHandler)
      await callHandler(allianceTransferLeadershipHandler)
      expect(vi.mocked(setAllianceMemberRole).mock.calls[0][0]).toMatchObject({
        target_player_id: '',
        role: undefined,
      })
      expect(vi.mocked(kickAllianceMember).mock.calls[0][0].target_player_id).toBe('')
      expect(vi.mocked(transferAllianceLeadership).mock.calls[0][0].target_player_id).toBeUndefined()
      for (const handler of [
        allianceSetRoleHandler,
        allianceTransferLeadershipHandler,
        allianceKickHandler,
        allianceLeaveHandler,
      ]) {
        expect((await callHandler(handler, {}, {})).error).toBeInstanceOf(Error)
      }
    })
  })

  describe('lifecycle', () => {
    it('creates an alliance, updates its description and dissolves it', async () => {
      vi.mocked(createAlliance).mockResolvedValue({ alliance_id: OURS.id })
      expect((await callHandler(allianceCreateHandler, {
        body: {
          name: 'Wardens',
          tag: 'WRD',
          description: 'Hello',
        },
      })).body).toEqual({
        status: 'ok',
        data: { alliance_id: OURS.id },
      })
      expect(createAlliance).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        name: 'Wardens',
        tag: 'WRD',
        description: 'Hello',
      })
      expect((await callHandler(allianceUpdateDescriptionHandler, { body: { description: 'New' } })).body).toEqual({ status: 'ok' })
      expect(updateAllianceDescription).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        description: 'New',
      })
      expect((await callHandler(allianceDissolveHandler)).body).toEqual({ status: 'ok' })
      expect(dissolveAlliance).toHaveBeenCalledWith({ player_id: HANDLER_PLAYER_ID })
      for (const handler of [
        allianceCreateHandler,
        allianceUpdateDescriptionHandler,
        allianceDissolveHandler,
      ]) {
        expect((await callHandler(handler, {}, {})).error).toBeInstanceOf(Error)
      }
    })
  })

  describe('reads', () => {
    it('answers the player\'s own alliance with the viewer role and members', async () => {
      vi.spyOn(AllianceMineQuery.prototype, 'run').mockResolvedValue({
        alliance: {
          entity: OURS,
          viewer_role: AllianceRole.CHEF,
          members: [],
        },
        cooldown_until: null,
        route_refused_player_ids: [ SOME_ID ],
      } as never)
      expect((await callHandler(allianceMineHandler)).body).toEqual({
        status: 'ok',
        data: {
          alliance: {
            id: OURS.id,
            name: 'Wardens',
            tag: 'WRD',
            description: 'Hello',
            faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
            created_at: 10,
            viewer_role: AllianceRole.CHEF,
            members: [],
          },
          cooldown_until: null,
          viewer_player_id: HANDLER_PLAYER_ID,
          route_refused_player_ids: [ SOME_ID ],
        },
      })
    })

    it('answers no alliance with the leave cooldown', async () => {
      vi.spyOn(AllianceMineQuery.prototype, 'run').mockResolvedValue({
        alliance: null,
        cooldown_until: 500,
        route_refused_player_ids: [],
      } as never)
      expect((await callHandler(allianceMineHandler)).body).toMatchObject({
        data: {
          alliance: null,
          cooldown_until: 500,
        },
      })
    })

    it('searches by the query text, empty when absent', async () => {
      const run = vi.spyOn(AllianceSearchQuery.prototype, 'run').mockResolvedValue([
        {
          alliance: THEIRS,
          member_count: 4,
        },
      ] as never)
      const call = await callHandler(allianceSearchHandler, { query: { q: 'dri' } })
      await callHandler(allianceSearchHandler, { query: { q: [ 'a', 'b' ] } })
      expect(run.mock.calls.map(([ args ]) => args.q)).toEqual([ 'dri', '' ])
      expect(call.body).toEqual({
        status: 'ok',
        data: {
          alliances: [
            {
              id: THEIRS.id,
              name: 'Drifters',
              tag: 'DRF',
              member_count: 4,
            },
          ],
        },
      })
    })

    it('answers one alliance with its chef and members', async () => {
      const run = vi.spyOn(AllianceGetQuery.prototype, 'run').mockResolvedValue({
        alliance: THEIRS,
        member_count: 2,
        chef: {
          id: SOME_ID,
          name: 'Boss',
        },
        members: [],
      } as never)
      const call = await callHandler(allianceGetHandler, { params: { alliance_id: THEIRS.id } })
      expect(run).toHaveBeenCalledWith({ alliance_id: THEIRS.id })
      expect(call.body).toEqual({
        status: 'ok',
        data: {
          id: THEIRS.id,
          name: 'Drifters',
          tag: 'DRF',
          description: 'Hello',
          faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          created_at: 10,
          member_count: 2,
          chef: {
            id: SOME_ID,
            name: 'Boss',
          },
          members: [],
        },
      })
      await callHandler(allianceGetHandler)
      expect(run.mock.calls[1][0].alliance_id).toBe('')
      for (const handler of [
        allianceMineHandler,
        allianceSearchHandler,
        allianceGetHandler,
      ]) {
        expect((await callHandler(handler, {}, {})).error).toBeInstanceOf(Error)
      }
    })
  })
})
