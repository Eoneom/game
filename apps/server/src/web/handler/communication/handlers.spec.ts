import { RequestError } from '@eoneom/api-client'
import { markCommunicationMail } from '#app/command/communication/mail/mark'
import { deleteCommunicationMail } from '#app/command/communication/mail/delete'
import { sendCommunicationMail } from '#app/command/communication/mail/send'
import { blockCommunicationPlayer } from '#app/command/communication/block/block'
import { unblockCommunicationPlayer } from '#app/command/communication/block/unblock'
import { postCommunicationChatMessage } from '#app/command/communication/chat/post'
import { CommunicationGetMailQuery } from '#query/communication/mail/get'
import { CommunicationCountUnreadMailQuery } from '#query/communication/mail/count-unread'
import { CommunicationListBlockQuery } from '#query/communication/block/list'
import { CommunicationChatHistoryQuery } from '#query/communication/chat/history'
import { MailEntity } from '#core/communication/mail/entity'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { PlayerError } from '#core/player/error'
import {
  HANDLER_PLAYER_ID,
  SOME_ID,
  callHandler,
  errorMessage,
} from '#web/test-support/handler'
import { communicationMarkMailHandler } from './mail/mark'
import { communicationDeleteMailHandler } from './mail/delete'
import { communicationGetMailHandler } from './mail/get'
import { communicationSendMailHandler } from './mail/send'
import { communicationCountUnreadMailHandler } from './mail/count-unread'
import { communicationBlockPlayerHandler } from './block/create'
import { communicationUnblockPlayerHandler } from './block/delete'
import { communicationListBlockHandler } from './block/list'
import { communicationChatHistoryHandler } from './chat/history'
import { communicationPostChatMessageHandler } from './chat/post'

vi.mock('#app/command/communication/mail/mark')
vi.mock('#app/command/communication/mail/delete')
vi.mock('#app/command/communication/mail/send')
vi.mock('#app/command/communication/block/block')
vi.mock('#app/command/communication/block/unblock')
vi.mock('#app/command/communication/chat/post')

const nok = (error_code: string) => ({
  status: 'nok',
  error_code,
})

const player = (id: string, name: string) => PlayerEntity.create({
  id,
  name,
  faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
  system_controlled: false,
})

const mail = (overrides: Partial<Parameters<typeof MailEntity.create>[0]> = {}) => MailEntity.create({
  id: 'mail-1',
  sender_id: SOME_ID,
  recipient_id: HANDLER_PLAYER_ID,
  subject: 'Hello',
  body: 'Body text',
  in_reply_to: null,
  delivered: true,
  sent_at: 50,
  read_at: null,
  deleted_by_sender: false,
  deleted_by_recipient: false,
  ...overrides,
})

describe('communication handlers (slice 032)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  describe('letters', () => {
    it('marks a letter read or unread, after checking the id and the flag', async () => {
      expect((await callHandler(communicationMarkMailHandler, { body: {} })).body).toEqual(nok(RequestError.MAIL_ID_NOT_FOUND))
      expect((await callHandler(communicationMarkMailHandler, { body: { mail_id: 'm1' } })).body).toEqual(nok(RequestError.WAS_READ_NOT_FOUND))
      expect((await callHandler(communicationMarkMailHandler, {
        body: {
          mail_id: 'm1',
          was_read: null,
        },
      })).status).toBe(400)
      expect(markCommunicationMail).not.toHaveBeenCalled()

      const call = await callHandler(communicationMarkMailHandler, {
        body: {
          mail_id: 'm1',
          was_read: 0,
        },
      })
      expect(markCommunicationMail).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        mail_id: 'm1',
        was_read: false,
      })
      expect(call.body).toEqual({ status: 'ok' })
      expect((await callHandler(communicationMarkMailHandler, {
        body: {
          mail_id: 'm1',
          was_read: true,
        },
      }, {})).error).toBeInstanceOf(Error)
    })

    it('deletes a letter by id', async () => {
      expect((await callHandler(communicationDeleteMailHandler)).body).toEqual(nok(RequestError.MAIL_ID_NOT_FOUND))
      expect((await callHandler(communicationDeleteMailHandler, { params: { mail_id: 'm1' } })).body).toEqual({ status: 'ok' })
      expect(deleteCommunicationMail).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        mail_id: 'm1',
      })
      expect((await callHandler(communicationDeleteMailHandler, { params: { mail_id: 'm1' } }, {})).error).toBeInstanceOf(Error)
    })

    it('reads a received letter with its body, participants and read state', async () => {
      expect((await callHandler(communicationGetMailHandler)).body).toEqual(nok(RequestError.MAIL_ID_NOT_FOUND))
      const players = new Map([
        [ SOME_ID, player(SOME_ID, 'Sender') ],
        [ HANDLER_PLAYER_ID, player(HANDLER_PLAYER_ID, 'Reader') ],
      ])
      const run = vi.spyOn(CommunicationGetMailQuery.prototype, 'run').mockResolvedValue({
        mail: mail({ read_at: 60 }),
        players,
      } as never)
      const call = await callHandler(communicationGetMailHandler, { params: { mail_id: 'mail-1' } })
      expect(run).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        mail_id: 'mail-1',
      })
      expect(call.body).toEqual({
        status: 'ok',
        data: {
          id: 'mail-1',
          subject: 'Hello',
          sender: {
            id: SOME_ID,
            name: 'Sender',
            faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          },
          from_game: false,
          recipient: {
            id: HANDLER_PLAYER_ID,
            name: 'Reader',
            faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
          },
          sent_at: 50,
          was_read: true,
          in_reply_to: null,
          body: 'Body text',
        },
      })
    })

    it('shows a game letter without sender, and fails on an unknown participant', async () => {
      const players = new Map([ [ HANDLER_PLAYER_ID, player(HANDLER_PLAYER_ID, 'Reader') ] ])
      const run = vi.spyOn(CommunicationGetMailQuery.prototype, 'run').mockResolvedValue({
        mail: mail({ sender_id: null }),
        players,
      } as never)
      const call = await callHandler(communicationGetMailHandler, { params: { mail_id: 'mail-1' } })
      expect(call.body).toMatchObject({
        data: {
          sender: null,
          from_game: true,
          was_read: false,
        },
      })

      run.mockResolvedValue({
        mail: mail(),
        players,
      } as never)
      expect(errorMessage(await callHandler(communicationGetMailHandler, { params: { mail_id: 'mail-1' } }))).toBe(PlayerError.NOT_FOUND)
    })

    it('sends a letter, keeping a reply reference only when it is a non-empty string', async () => {
      vi.mocked(sendCommunicationMail).mockResolvedValue({ mail_id: 'm2' } as never)
      const body = {
        recipient_name: 'Someone',
        subject: 'Hi',
        body: 'Text',
      }
      const call = await callHandler(communicationSendMailHandler, {
        body: {
          ...body,
          in_reply_to: 'mail-1',
        },
      })
      await callHandler(communicationSendMailHandler, {
        body: {
          ...body,
          in_reply_to: '',
        },
      })
      expect(vi.mocked(sendCommunicationMail).mock.calls.map(([ args ]) => args)).toEqual([
        {
          sender_id: HANDLER_PLAYER_ID,
          ...body,
          in_reply_to: 'mail-1',
        },
        {
          sender_id: HANDLER_PLAYER_ID,
          ...body,
          in_reply_to: null,
        },
      ])
      expect(call.body).toEqual({
        status: 'ok',
        data: { mail_id: 'm2' },
      })
      expect((await callHandler(communicationSendMailHandler, {}, {})).error).toBeInstanceOf(Error)
    })

    it('counts the unread letters', async () => {
      vi.spyOn(CommunicationCountUnreadMailQuery.prototype, 'run').mockResolvedValue(4)
      expect((await callHandler(communicationCountUnreadMailHandler)).body).toEqual({
        status: 'ok',
        data: { count: 4 },
      })
      expect((await callHandler(communicationCountUnreadMailHandler, {}, {})).error).toBeInstanceOf(Error)
    })
  })

  describe('blocks', () => {
    it('blocks a player by name', async () => {
      expect((await callHandler(communicationBlockPlayerHandler, { body: { player_name: 7 } })).body).toEqual(nok(RequestError.PLAYER_NAME_NOT_FOUND))
      vi.mocked(blockCommunicationPlayer).mockResolvedValue({ blocked_id: SOME_ID } as never)
      const call = await callHandler(communicationBlockPlayerHandler, { body: { player_name: 'Someone' } })
      expect(blockCommunicationPlayer).toHaveBeenCalledWith({
        blocker_id: HANDLER_PLAYER_ID,
        player_name: 'Someone',
      })
      expect(call.body).toEqual({
        status: 'ok',
        data: { blocked_id: SOME_ID },
      })
      expect((await callHandler(communicationBlockPlayerHandler, { body: { player_name: 'Someone' } }, {})).error).toBeInstanceOf(Error)
    })

    it('unblocks a player by id', async () => {
      expect((await callHandler(communicationUnblockPlayerHandler)).body).toEqual(nok(RequestError.PLAYER_ID_NOT_FOUND))
      expect((await callHandler(communicationUnblockPlayerHandler, { params: { player_id: SOME_ID } })).body).toEqual({ status: 'ok' })
      expect(unblockCommunicationPlayer).toHaveBeenCalledWith({
        blocker_id: HANDLER_PLAYER_ID,
        blocked_id: SOME_ID,
      })
      expect((await callHandler(communicationUnblockPlayerHandler, { params: { player_id: SOME_ID } }, {})).error).toBeInstanceOf(Error)
    })

    it('lists the blocked players', async () => {
      vi.spyOn(CommunicationListBlockQuery.prototype, 'run').mockResolvedValue([
        {
          id: SOME_ID,
          name: 'Someone',
        },
      ] as never)
      expect((await callHandler(communicationListBlockHandler)).body).toEqual({
        status: 'ok',
        data: {
          players: [
            {
              id: SOME_ID,
              name: 'Someone',
            },
          ],
        },
      })
      expect((await callHandler(communicationListBlockHandler, {}, {})).error).toBeInstanceOf(Error)
    })
  })

  describe('chat', () => {
    it('reads the history of a channel with an optional cursor and limit', async () => {
      const run = vi.spyOn(CommunicationChatHistoryQuery.prototype, 'run').mockResolvedValue({
        messages: [],
        has_more: true,
      } as never)
      const call = await callHandler(communicationChatHistoryHandler, {
        params: { channel: 'faction' },
        query: {
          before: 'msg-9',
          limit: '20',
        },
      })
      await callHandler(communicationChatHistoryHandler, {
        query: {
          before: '',
          limit: 'many',
        },
      })
      expect(run.mock.calls.map(([ args ]) => args)).toEqual([
        {
          player_id: HANDLER_PLAYER_ID,
          channel: 'faction',
          before: 'msg-9',
          limit: 20,
        },
        {
          player_id: HANDLER_PLAYER_ID,
          channel: '',
          before: undefined,
          limit: undefined,
        },
      ])
      expect(call.body).toEqual({
        status: 'ok',
        data: {
          messages: [],
          has_more: true,
          viewer_player_id: HANDLER_PLAYER_ID,
        },
      })
      expect((await callHandler(communicationChatHistoryHandler, {}, {})).error).toBeInstanceOf(Error)
    })

    it('posts a message on a channel', async () => {
      vi.mocked(postCommunicationChatMessage).mockResolvedValue({ id: 'msg-1' } as never)
      const call = await callHandler(communicationPostChatMessageHandler, {
        params: { channel: 'alliance' },
        body: { body: 'Hello' },
      })
      expect(postCommunicationChatMessage).toHaveBeenCalledWith({
        player_id: HANDLER_PLAYER_ID,
        channel: 'alliance',
        body: 'Hello',
      })
      expect(call.body).toEqual({
        status: 'ok',
        data: { id: 'msg-1' },
      })
      await callHandler(communicationPostChatMessageHandler)
      expect(vi.mocked(postCommunicationChatMessage).mock.calls[1][0]).toMatchObject({
        channel: '',
        body: undefined,
      })
    })
  })
})
