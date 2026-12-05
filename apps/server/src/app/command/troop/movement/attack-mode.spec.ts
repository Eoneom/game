import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { NeutralOccupationPort } from '#app/test-support/neutral/occupation'
import type { ResolvedAttackTarget } from '#app/command/troop/movement/attack-target'
import { resolveAttackMode } from '#app/command/troop/movement/validate'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { FactionCode } from '#core/faction/constant/code'
import { OccupationError } from '#core/occupation/error'

const target = (overrides: Partial<ResolvedAttackTarget> = {}): ResolvedAttackTarget => ({
  defender_player_id: 'owner',
  defender_faction_code: FactionCode.THE_SYMBIOSIS,
  target_kind: BattleTargetKind.CITY,
  target_id: 'city-1',
  destination_cell_id: 'cell-1',
  settlement: true,
  occupation: null,
  ...overrides,
})

describe('attack mode at send (slice 070 §2.1)', () => {
  afterEach(() => {
    Factory.setOccupationPort(new NeutralOccupationPort())
  })

  const immune = (value: boolean) => {
    const port = new NeutralOccupationPort()
    port.isImmune = async () => value
    Factory.setOccupationPort(port)
  }

  it('defaults to « Piller » for a settlement and carries no mode elsewhere', async () => {
    assert.equal(await resolveAttackMode({
      target: target(),
      requested: null,
      at: 0,
    }), 'raid')
    assert.equal(await resolveAttackMode({
      target: target({
        settlement: false,
        target_kind: BattleTargetKind.FIELD,
      }),
      requested: 'occupy',
      at: 0,
    }), null)
  })

  it('refuses « Occuper » during the répit, allows « Piller »', async () => {
    immune(true)
    await assert.rejects(resolveAttackMode({
      target: target(),
      requested: 'occupy',
      at: 0,
    }), new Error(OccupationError.IMMUNE))
    assert.equal(await resolveAttackMode({
      target: target(),
      requested: 'raid',
      at: 0,
    }), 'raid')
  })

  it('keeps « Occuper » outside the répit', async () => {
    immune(false)
    assert.equal(await resolveAttackMode({
      target: target(),
      requested: 'occupy',
      at: 0,
    }), 'occupy')
  })

  it('carries no mode for a liberation', async () => {
    assert.equal(await resolveAttackMode({
      target: target({
        occupation: {
          id: 'occupation-1',
          role: 'liberation',
          owner_player_id: 'owner',
        },
      }),
      requested: 'occupy',
      at: 0,
    }), null)
  })
})
