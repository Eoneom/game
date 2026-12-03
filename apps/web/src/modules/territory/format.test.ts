import { describe, expect, it } from 'vitest'
import { MovementAction, TerritoryError } from '@eoneom/api-client'

import { translateError } from '#helpers/error-translations'
import {
  PASSAGE_GONE,
  TERRITORY_CROSSING_NOTE,
  passageLine,
  passageRadioText,
  rebaseReasonLine,
  territoryBanReason,
  territoryCrossingNote,
  territoryLine,
} from '#territory/format'

const at = (hours: number, minutes: number) => new Date(2026, 11, 3, hours, minutes).getTime()

describe('territory copy (slice 065)', () => {
  it('names the owner on the hover card and drawer line, never a tag for a system player', () => {
    expect(territoryLine({ name: 'Moi', alliance_tag: 'ME', relation: 'mine' })).toBe('Votre territoire')
    expect(territoryLine({ name: 'Bob', alliance_tag: 'TAG', relation: 'enemy' })).toBe('Territoire de [TAG] Bob')
    expect(territoryLine({ name: 'Alice', alliance_tag: null, relation: 'ally' })).toBe('Territoire de Alice')
    expect(territoryLine({ name: 'Harrow', alliance_tag: 'SYS', relation: 'system' })).toBe('Territoire de Harrow')
    expect(territoryLine(null)).toBeNull()
    expect(territoryLine(undefined)).toBeNull()
  })

  it('bans a camp on any land but the viewer\'s own', () => {
    expect(territoryBanReason({ name: 'Bob', alliance_tag: 'TAG', relation: 'enemy' })).toBe('Territoire de [TAG] Bob')
    expect(territoryBanReason({ name: 'Alice', alliance_tag: 'AMI', relation: 'ally' })).toBe('Territoire de [AMI] Alice')
    expect(territoryBanReason({ name: 'Moi', alliance_tag: null, relation: 'mine' })).toBeUndefined()
    expect(territoryBanReason(null)).toBeUndefined()
  })

  it('writes the radio alert with the mover, the action and the time; grouped passages count instead', () => {
    const mover = { name: 'Bob', alliance_tag: 'TAG' }
    expect(passageRadioText({ mover, action: 'attack', entry_at: at(14, 2), passage_count: 1 }))
      .toBe('Passage hostile sur votre territoire : [TAG] Bob — Attaque, 14:02')
    expect(passageRadioText({ mover: { name: 'Bob', alliance_tag: null }, action: 'spy', entry_at: at(9, 5), passage_count: 1 }))
      .toBe('Passage hostile sur votre territoire : Bob — Espionnage, 09:05')
    expect(passageRadioText({ mover, action: 'spy', entry_at: at(9, 5), passage_count: 3 }))
      .toBe('Passage hostile sur votre territoire : [TAG] Bob — 3 passages')
    expect(passageLine({ action: 'attack', entry_at: at(14, 2) })).toBe('14:02 — Attaque')
  })

  it('adds the neutral crossing note to attacks and spies only', () => {
    expect(territoryCrossingNote(MovementAction.ATTACK, true)).toBe(TERRITORY_CROSSING_NOTE)
    expect(territoryCrossingNote(MovementAction.SPY, true)).toBe('Ce trajet traverse un territoire étranger')
    expect(territoryCrossingNote(MovementAction.ATTACK, false)).toBeNull()
    expect(territoryCrossingNote(MovementAction.TRANSPORT, true)).toBeNull()
    expect(territoryCrossingNote(MovementAction.BASE, true)).toBeNull()
    expect(territoryCrossingNote(undefined, true)).toBeNull()
  })

  it('explains why a base came back, old reports reading as the outpost limit', () => {
    expect(rebaseReasonLine({ reason: 'territory_claimed', claimant: { name: 'Bob', alliance_tag: 'TAG' } }))
      .toBe('Vos troupes n\'ont pas pu s\'établir : la case appartient désormais au territoire de [TAG] Bob.')
    expect(rebaseReasonLine({ reason: 'territory_claimed', claimant: null }))
      .toBe('Vos troupes n\'ont pas pu s\'établir : la case appartient désormais au territoire d\'un autre joueur.')
    expect(rebaseReasonLine({ reason: 'outpost_limit', claimant: null })).toBe('Limite d\'avant-postes atteinte.')
    expect(rebaseReasonLine(undefined)).toBe('Limite d\'avant-postes atteinte.')
  })

  it('translates the territory errors', () => {
    expect(translateError(TerritoryError.CELL_CLAIMED)).toBe('Cette case appartient au territoire d\'un autre joueur : impossible de s\'y établir.')
    expect(translateError(TerritoryError.PASSAGE_NOT_VISIBLE)).toBe(PASSAGE_GONE)
  })
})
