import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import type { PlayerUpkeepReading } from '#app/service/upkeep'
import { ensureTroopUpkeepLetter } from '#app/command/troop/upkeep-letter'
import type { MailEntity } from '#core/communication/mail/entity'
import { AppEvent } from '#core/events'
import { UPKEEP_FREE_PERIOD_MS } from '#core/troop/constant/upkeep'
import { UPKEEP_LETTER_SUBJECT } from '#core/troop/upkeep-letter'

const upkeep = vi.hoisted(() => ({ readings: new Map<string, unknown>() }))

vi.mock('#app/service/upkeep', async importOriginal => ({
  ...await importOriginal<typeof import('#app/service/upkeep')>(),
  readUpkeep: vi.fn(async () => upkeep.readings),
}))

/** Slice 077 §11: the boot data step that sends the rollout Letter once. */
describe('ensureTroopUpkeepLetter', () => {
  const AT = Date.UTC(2026, 11, 9, 17)
  let done_at: number | null
  let mails: MailEntity[]
  let marked: { key: string, at: number }[]
  let emitted: { name: string, payload: unknown }[]

  const reading = (player_id: string, total: number, production_per_hour: number) => ({
    player_id,
    rates: {
      total,
    },
    production_per_hour,
  }) as unknown as PlayerUpkeepReading

  beforeEach(() => {
    done_at = null
    mails = []
    marked = []
    emitted = []
    upkeep.readings = new Map([
      [
        'human',
        reading('human', 12_000, 30_000),
      ],
      [
        'farmer',
        reading('farmer', 0, 0),
      ],
      [
        'ai',
        reading('ai', 5_000, 10_000),
      ],
    ])
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      data_backfill: {
        getForUpdate: vi.fn(async () => done_at === null ? null : { done_at }),
        markDone: vi.fn(async (entry: { key: string, at: number }) => {
          marked.push(entry)
        }),
      },
      player: {
        listByIds: vi.fn(async () => [
          {
            id: 'human',
            system_controlled: false,
          },
          {
            id: 'farmer',
            system_controlled: false,
          },
          {
            id: 'ai',
            system_controlled: true,
          },
        ]),
      },
      player_upkeep: { get: vi.fn(async (player_id: string) => player_id === 'human' ? { charge_from: AT + 1_000 } : null) },
      mail: {
        create: vi.fn(async (mail: MailEntity) => {
          mails.push(mail)
        }),
      },
    } as unknown as Repository)
    vi.spyOn(Factory.getEventBus(), 'emit').mockImplementation(((name: string, payload: unknown) => {
      emitted.push({
        name,
        payload,
      })
      return true
    }) as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('writes to every real Player with their own figures, then marks the step done', async () => {
    const result = await ensureTroopUpkeepLetter({ at: AT })

    assert.deepEqual(result, {
      sent: 2,
      ran: true,
    })
    assert.deepEqual(mails.map(mail => mail.recipient_id), [
      'human',
      'farmer',
    ])
    assert.equal(mails[0].subject, UPKEEP_LETTER_SUBJECT)
    assert.equal(mails[0].sender_id, null)
    assert.match(mails[0].body, /12\s000 champignons par heure, soit 40 %/u)
    // A Player without a row yet gets the 72 h grace from now.
    assert.match(mails[1].body, /aucune troupe/)
    assert.deepEqual(marked, [ {
      key: 'troop_upkeep_letter',
      at: AT,
    } ])
    assert.deepEqual(emitted.filter(entry => entry.name === AppEvent.MailReceived).map(entry => (entry.payload as { player_id: string }).player_id), [
      'human',
      'farmer',
    ])
    assert.ok(UPKEEP_FREE_PERIOD_MS > 0)
  })

  it('does nothing once done', async () => {
    done_at = AT - 1
    const result = await ensureTroopUpkeepLetter({ at: AT })
    assert.deepEqual(result, {
      sent: 0,
      ran: false,
    })
    assert.deepEqual(mails, [])
    assert.deepEqual(marked, [])
  })
})
