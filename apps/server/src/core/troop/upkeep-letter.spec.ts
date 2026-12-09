import assert from 'node:assert/strict'
import {
  formatUpkeepDate,
  upkeepLetterBody,
} from '#core/troop/upkeep-letter'

/** Slice 077 §11: the rollout Letter. */
describe('upkeep letter', () => {
  const charge_from = Date.UTC(2026, 11, 12, 17, 0)

  it('dates the start in Paris time', () => {
    assert.equal(formatUpkeepDate(charge_from), '12/12 à 18:00')
  })

  it('gives the Player\'s own upkeep and share, and the levers', () => {
    const body = upkeepLetterBody({
      charge_from,
      rate_per_hour: 12_400,
      share: 0.44,
    })
    assert.match(body, /^À partir du 12\/12 à 18:00, vos troupes mangeront/)
    assert.match(body, /votre armée consommerait 12\s400 champignons par heure, soit 44 % de la production/u)
    assert.match(body, /Réfectoire/)
    assert.match(body, /Rationnement et Vivres de campagne/)
    assert.match(body, /« Démobiliser »/)
  })

  it('words a Player without troops or without production', () => {
    assert.match(upkeepLetterBody({
      charge_from,
      rate_per_hour: 0,
      share: 0,
    }), /vous n'avez aucune troupe à nourrir/)
    const no_production = upkeepLetterBody({
      charge_from,
      rate_per_hour: 500,
      share: null,
    })
    assert.match(no_production, /consommerait 500 champignons par heure\./)
  })
})
