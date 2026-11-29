import assert from 'assert'
import { FactionCode } from '#core/faction/constant/code'
import {
  HARROW_SYSTEM_PLAYER_NAME,
  SYSTEM_PLAYER_NAME,
} from '#core/player/constant/system'
import {
  resolveSystemAiProfile,
  SystemAiProfileId,
} from '#core/player/system/ai-profile'
import { AiGoalCode } from '#core/player/system/goal/type'

const order = (codes: AiGoalCode[], priorities: Record<AiGoalCode, number>) => [ ...codes ].sort((left, right) => priorities[right] - priorities[left])

describe('AI personalities (slice 058 §8)', () => {
  it('makes Alpha a rival empire: economy, cities, outposts, army; may capture; 50 % defenses', () => {
    const profile = resolveSystemAiProfile({
      player_name: SYSTEM_PLAYER_NAME,
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
    })

    assert.strictEqual(profile.id, SystemAiProfileId.SINGULARITY_DEFAULT)
    assert.deepStrictEqual(order([
      AiGoalCode.ARMY,
      AiGoalCode.EXPAND_OUTPOSTS,
      AiGoalCode.FOUND_CITY,
      AiGoalCode.CORE_ECONOMY,
    ], profile.priorities), [
      AiGoalCode.CORE_ECONOMY,
      AiGoalCode.FOUND_CITY,
      AiGoalCode.EXPAND_OUTPOSTS,
      AiGoalCode.ARMY,
    ])
    assert.strictEqual(profile.city_target_offset, 0)
    assert.strictEqual(profile.may_capture, true)
    assert.strictEqual(profile.joins_ash_night, false)
    assert.strictEqual(profile.defense_base_ratio, 0.5)
  })

  it('makes Harrow a raider: army, raids, outposts, economy; one city fewer; joins the hordes; 25 % defenses', () => {
    const profile = resolveSystemAiProfile({
      player_name: HARROW_SYSTEM_PLAYER_NAME,
      faction_code: FactionCode.THE_ASH_LITURGY,
    })

    assert.strictEqual(profile.id, SystemAiProfileId.ASH_LITURGY_AGGRESSIVE)
    assert.deepStrictEqual(order([
      AiGoalCode.CORE_ECONOMY,
      AiGoalCode.EXPAND_OUTPOSTS,
      AiGoalCode.RAID,
      AiGoalCode.ARMY,
    ], profile.priorities), [
      AiGoalCode.ARMY,
      AiGoalCode.RAID,
      AiGoalCode.EXPAND_OUTPOSTS,
      AiGoalCode.CORE_ECONOMY,
    ])
    assert.strictEqual(profile.city_target_offset, -1)
    assert.strictEqual(profile.may_capture, false)
    assert.strictEqual(profile.joins_ash_night, true)
    assert.strictEqual(profile.defense_base_ratio, 0.25)
    assert.strictEqual(profile.human_target_score_bonus, 500)
  })

  it('always puts defend first', () => {
    for (const faction_code of [
      FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      FactionCode.THE_ASH_LITURGY,
    ]) {
      const { priorities } = resolveSystemAiProfile({
        player_name: '',
        faction_code,
      })
      assert.ok(Object.values(AiGoalCode).every(code => code === AiGoalCode.DEFEND || priorities[code] < priorities[AiGoalCode.DEFEND]))
    }
  })
})
